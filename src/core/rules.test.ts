import { SAVE_VERSION } from './state';
import { describe, expect, it } from 'vitest';
import { Clock, SECONDS_PER_WEEK, WEEKS_PER_MONTH } from './clock';
import { building } from './data';
import {
  MOOD_STOP,
  advance,
  collectField,
  cratePrice,
  crateQuote,
  feed,
  harvest,
  harvestSeconds,
  pet,
  productName,
  productPrice,
  sellToCrate,
} from './rules';
import { clearSave, loadGame, saveGame } from './save';
import { makeAnimal, newGameState } from './state';
import { currentStep, goalText, markLinesShown, pendingLines, storyEvent } from './story';

function farmCow() {
  const state = newGameState();
  const cow = makeAnimal(state, 'cow', '무무', '먹보');
  cow.onFarm = true;
  state.animals.push(cow);
  return { state, cow };
}

describe('가격과 수확 시간 (GAME_SPEC 8번)', () => {
  it('상품 가격 = 기본가 × 간식 배율 × (1 + 맛/100)', () => {
    expect(productPrice('cow', 'hay', 0)).toBe(10);
    expect(productPrice('cow', 'strawberry', 0)).toBe(14);
    expect(productPrice('cow', 'choco', 50)).toBe(27);
  });
  it('납품 상자는 반값', () => {
    expect(cratePrice('cow', 'strawberry', 0)).toBe(7);
  });
  it('수확 시간 = 기본 × 100/(100+양)', () => {
    expect(harvestSeconds('cow', 0)).toBe(20);
    expect(harvestSeconds('cow', 100)).toBe(10);
  });
  it('상품 이름', () => {
    expect(productName('cow.strawberry')).toBe('딸기우유');
    expect(productName('cow.hay')).toBe('흰 우유');
  });
});

describe('먹이기, 쓰다듬기, 수확', () => {
  it('간식은 하나 쓰고 색과 능력치가 바뀜', () => {
    const { state, cow } = farmCow();
    expect(feed(state, cow, 'strawberry')).toBe(false); // 없으면 못 줌
    state.snacks.strawberry = 1;
    expect(feed(state, cow, 'strawberry')).toBe(true);
    expect(state.snacks.strawberry).toBe(0);
    expect(cow.flavor).toBe('strawberry');
    expect(cow.stats.charm).toBe(3);
  });
  it('건초는 공짜', () => {
    const { state, cow } = farmCow();
    expect(feed(state, cow, 'hay')).toBe(true);
  });
  it('시간이 지나면 수확되고 창고에 쌓임', () => {
    const { state, cow } = farmCow();
    advance(state, 19);
    expect(cow.ready).toBe(false);
    advance(state, 1.5);
    expect(cow.ready).toBe(true);
    expect(harvest(state, cow)).toBe('cow.hay');
    expect(state.products['cow.hay']).toBe(1);
  });
  it('기분이 낮으면 수확이 멈추고, 쓰다듬으면 오름', () => {
    const { state, cow } = farmCow();
    cow.stats.mood = MOOD_STOP - 1;
    advance(state, 60);
    expect(cow.ready).toBe(false);
    expect(pet(cow)).toBe(true);
    expect(cow.stats.mood).toBeGreaterThan(MOOD_STOP);
    expect(pet(cow)).toBe(false); // 바로 또는 못 함
  });
  it('따라오는 중인 동물은 수확 안 함', () => {
    const { state, cow } = farmCow();
    cow.onFarm = false;
    advance(state, 60);
    expect(cow.ready).toBe(false);
  });
  it('납품하면 반값으로 코인이 들어옴', () => {
    const { state } = farmCow();
    state.products['cow.strawberry'] = 3;
    const before = state.coins;
    expect(sellToCrate(state, 'cow.strawberry')).toBe(21);
    expect(state.coins).toBe(before + 21);
    expect(state.products['cow.strawberry']).toBeUndefined();
  });
  it('같은 우유를 한 달에 많이 넣으면 납품 값이 하나씩 내려감 (최저까지), 달이 바뀌면 다시 제값', () => {
    const { state } = farmCow();
    const fade = building('crate').fade!;
    const unit = cratePrice('cow', 'strawberry', 0);
    state.products['cow.strawberry'] = fade.free;
    expect(sellToCrate(state, 'cow.strawberry')).toBe(unit * fade.free);
    // 다음 하나는 step만큼 싸짐
    state.products['cow.strawberry'] = 1;
    expect(crateQuote(state, 'cow.strawberry').low).toBeCloseTo(1 - fade.step);
    expect(sellToCrate(state, 'cow.strawberry')).toBe(Math.round(unit * (1 - fade.step)));
    // 아주 많이 넣어도 min 아래로는 안 내려감
    state.products['cow.strawberry'] = 50;
    expect(crateQuote(state, 'cow.strawberry').low).toBeCloseTo(fade.min);
    // 다른 맛은 따로 셈
    state.products['cow.choco'] = 1;
    expect(crateQuote(state, 'cow.choco').low).toBe(1);
    // 달이 바뀌면 장부가 새로 시작돼서 다시 제값
    advance(state, SECONDS_PER_WEEK * WEEKS_PER_MONTH);
    state.products['cow.strawberry'] = 1;
    expect(crateQuote(state, 'cow.strawberry').low).toBe(1);
  });
  it('딸기밭은 1달(2분)마다 딸기 2개', () => {
    const state = newGameState();
    const field = state.placed.find((p) => p.id === 'berryfield')!.uid;
    advance(state, 119);
    expect(collectField(state, field)).toBeNull();
    advance(state, 1);
    expect(collectField(state, field)).toEqual({ snack: 'strawberry', amount: 2 });
    expect(state.snacks.strawberry).toBe(2);
  });
});

describe('시간 멈춤', () => {
  it('창이 열려 있으면 시간이 안 흐름', () => {
    const c = new Clock();
    c.hold();
    expect(c.tick(0.1)).toBe(0);
    c.release();
    expect(c.tick(0.1)).toBeCloseTo(0.1);
  });
});

describe('시작 장면', () => {
  it('조건이 맞을 때만 다음 단계로', () => {
    const state = newGameState();
    expect(currentStep(state).id).toBe('arrive');
    expect(pendingLines(state).length).toBeGreaterThan(0);
    expect(pendingLines(state).length).toBeGreaterThan(0); // 끝까지 보기 전엔 다시 나옴
    markLinesShown(state);
    expect(pendingLines(state)).toEqual([]); // 본 뒤엔 안 나옴
    expect(storyEvent(state, 'enter:shop')).toBe(false);
    expect(storyEvent(state, 'enter:town')).toBe(true);
    expect(currentStep(state).id).toBe('town');
  });
  it('{cow}는 첫 젖소 이름으로 바뀜', () => {
    const { state } = farmCow();
    state.story.step = 4;
    expect(goalText(state)).toContain('무무');
  });
  it('모든 대사는 두 줄까지', async () => {
    const { story } = await import('./data');
    for (const s of story.steps) for (const l of s.lines) expect(l.text.split('\n').length).toBeLessThanOrEqual(2);
  });
});

describe('저장', () => {
  const mem = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
  };
  it('저장하고 다시 읽으면 같음', () => {
    const s = mem();
    const { state } = farmCow();
    state.coins = 123;
    saveGame(s, state);
    expect(loadGame(s)).toEqual(state);
  });
  it('저장이 없거나 깨졌으면 새 게임', () => {
    const s = mem();
    expect(loadGame(s).story.step).toBe(0);
    s.setItem('moomooland.save', '{깨짐');
    expect(loadGame(s).story.step).toBe(0);
    clearSave(s);
  });
  it('새 게임은 주인공을 아직 안 고름', () => {
    expect(loadGame(mem()).hero).toBe('');
  });
  it('버전 1 저장은 남자아이로 이어함', () => {
    const s = mem();
    const { state } = farmCow();
    const old: Record<string, unknown> = { ...state, version: 1, coins: 77 };
    delete old.hero;
    s.setItem('moomooland.save', JSON.stringify(old));
    const got = loadGame(s);
    expect(got.version).toBe(SAVE_VERSION);
    expect(got.hero).toBe('boy');
    expect(got.coins).toBe(77);
  });
});
