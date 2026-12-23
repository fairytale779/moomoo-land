import { SAVE_VERSION } from './state';
import { describe, expect, it } from 'vitest';
import { avgStat, choose, customerPool, satisfaction, serve, stallPrice } from './customers';
import { barnCapacity, canPlace, moveBuilding, placeBuilding, placedAt, removeBuilding, routeTo, waitFactorAt } from './farm';
import { start } from './data';
import { advance } from './rules';
import { loadGame } from './save';
import { makeAnimal, newGameState } from './state';

function farm() {
  const state = newGameState();
  state.coins = 1000;
  const cow = makeAnimal(state, 'cow', '무무', '먹보');
  cow.onFarm = true;
  state.animals.push(cow);
  return { state, cow };
}

describe('배치 (GAME_SPEC 6-1)', () => {
  it('처음엔 축사, 납품 상자, 딸기밭, 입구 길이 깔려 있음', () => {
    const { state } = farm();
    expect(placedAt(state, 0, 0)?.id).toBe('barn');
    expect(placedAt(state, 2, 7)?.id).toBe('path');
    expect(placedAt(state, 3, 7)?.id).toBe('crate'); // 납품 상자는 대문 바로 안쪽
    expect(placedAt(state, 3, 6)).toBeUndefined();
    expect(barnCapacity(state)).toBe(3);
  });
  it('겹치거나 밖으로 나가면 못 지음', () => {
    const { state } = farm();
    expect(canPlace(state, 'stall', 1, 1)).toBe(false); // 축사와 겹침
    expect(canPlace(state, 'stall', 5, 3)).toBe(false); // 오른쪽 밖
    expect(canPlace(state, 'stall', 2, 3)).toBe(true);
  });
  it('지으면 코인이 빠지고 장부에 적힘. 모자라면 못 지음', () => {
    const { state } = farm();
    expect(placeBuilding(state, 'stall', 2, 3)).not.toBeNull();
    expect(state.coins).toBe(700);
    expect(state.ledger.spent).toBe(300);
    state.coins = 10;
    expect(placeBuilding(state, 'bench', 0, 3)).toBeNull();
  });
  it('없애면 반값을 돌려받음. 납품 상자는 못 없앰', () => {
    const { state } = farm();
    const stall = placeBuilding(state, 'stall', 2, 3)!;
    expect(removeBuilding(state, stall.uid)).toEqual({ ok: true, refund: 150 });
    const crate = state.placed.find((p) => p.id === 'crate')!;
    expect(removeBuilding(state, crate.uid)).toEqual({ ok: false, reason: 'fixed' });
  });
  it('동물이 있으면 하나뿐인 축사는 못 없앰', () => {
    const { state } = farm();
    const barn = state.placed.find((p) => p.id === 'barn')!;
    expect(removeBuilding(state, barn.uid)).toEqual({ ok: false, reason: 'animals' });
  });
  it('옮기기', () => {
    const { state } = farm();
    const crate = state.placed.find((p) => p.id === 'crate')!;
    expect(moveBuilding(state, crate.uid, 5, 5)).toBe(true);
    expect(placedAt(state, 5, 5)?.id).toBe('crate');
    expect(moveBuilding(state, crate.uid, 0, 0)).toBe(false);
  });
});

describe('길 찾기: 길로 이어지지 않은 매점엔 손님이 못 감', () => {
  it('입구 길에 붙은 매점은 갈 수 있음', () => {
    const { state } = farm();
    const stall = placeBuilding(state, 'stall', 2, 4)!; // 입구 길(2~3, 5~7) 바로 위
    const route = routeTo(state, stall)!;
    expect(route[0].r).toBe(7);
    expect(route[route.length - 1]).toEqual({ c: 2, r: 5 });
  });
  it('떨어진 매점은 못 가고, 길을 이으면 감', () => {
    const { state } = farm();
    const stall = placeBuilding(state, 'stall', 4, 2)!;
    expect(routeTo(state, stall)).toBeNull();
    placeBuilding(state, 'path', 3, 5);
    placeBuilding(state, 'path', 4, 5);
    placeBuilding(state, 'path', 4, 4);
    placeBuilding(state, 'path', 4, 3);
    expect(routeTo(state, stall)?.at(-1)).toEqual({ c: 4, r: 3 });
  });
  it('벤치가 근처에 있으면 기다림 불만이 절반', () => {
    const { state } = farm();
    const stall = placeBuilding(state, 'stall', 2, 4)!;
    expect(waitFactorAt(state, stall)).toBe(1);
    placeBuilding(state, 'bench', 1, 4);
    expect(waitFactorAt(state, stall)).toBe(0.5);
  });
});

describe('손님 (GAME_SPEC 6-4, 8번)', () => {
  it('만족 = 50 + 취향 30 + 매력/5 - 기다림 10초마다 5', () => {
    expect(satisfaction(true, 0, 0)).toBe(80);
    expect(satisfaction(false, 50, 0)).toBe(60);
    expect(satisfaction(true, 0, 25)).toBe(70);
    expect(satisfaction(true, 0, 25, 0.5)).toBe(75);
  });
  it('좋아하는 맛을 예산 안에서 고름', () => {
    const { state } = farm();
    const kid = customerPool(state).find((c) => c.id === 'kid')!;
    expect(choose(state, kid)).toEqual({ reason: 'none' });
    state.products['cow.hay'] = 1;
    state.products['cow.strawberry'] = 1;
    expect(choose(state, kid)).toMatchObject({ key: 'cow.strawberry', liked: true });
  });
  it('팔면 창고에서 빠지고 코인, 하트, 아이디어가 들어옴', () => {
    const { state } = farm();
    const kid = customerPool(state).find((c) => c.id === 'kid')!;
    state.products['cow.strawberry'] = 1;
    const before = state.coins;
    const r = serve(state, kid, 0);
    expect(r).toMatchObject({ bought: true, heart: true });
    // 꼬마는 딸기를 좋아해서 팁을 더 냄 (data/start.json likedTip)
    const price = stallPrice(state, 'cow.strawberry');
    const tip = Math.round(price * start.likedTip!);
    expect(r).toMatchObject({ price, tip, liked: true });
    expect(tip).toBeGreaterThan(0);
    expect(state.coins).toBe(before + price + tip);
    expect(state.products['cow.strawberry']).toBeUndefined();
    expect(state.hearts.kid).toBe(1);
    expect(state.ideas).toBe(1);
    expect(state.ledger.sales).toBeGreaterThan(0);
  });
  it('직장인은 꼬마 하트 5개부터 옴', () => {
    const { state } = farm();
    expect(customerPool(state).map((c) => c.id)).toEqual(['kid', 'granny']);
    state.hearts.kid = 5;
    expect(customerPool(state).map((c) => c.id)).toContain('worker');
  });
  it('매력 평균은 농장에 있는 동물만', () => {
    const { state, cow } = farm();
    cow.stats.charm = 40;
    expect(avgStat(state, null, 'charm')).toBe(40);
  });
});

describe('월말 정산표 (GAME_SPEC 5번)', () => {
  it('달이 바뀌면 지난달 장부가 정산표로 남고 새로 시작', () => {
    const { state } = farm();
    placeBuilding(state, 'bench', 0, 3);
    advance(state, 119);
    expect(state.report).toBeNull();
    advance(state, 2);
    expect(state.report).toMatchObject({ month: 0, spent: 40 });
    expect(state.ledger.spent).toBe(0);
  });
});

describe('저장 버전 2 → 3', () => {
  it('딸기밭 자람 정도를 옮기고 기본 배치를 깜', () => {
    const { state } = farm();
    const old: Record<string, unknown> = { ...state, version: 2, fields: [{ building: 'berryfield', growth: 0.5, ready: false }] };
    for (const k of ['placed', 'ideas', 'hearts', 'ledger', 'report']) delete old[k];
    const m = new Map<string, string>([['moomooland.save', JSON.stringify(old)]]);
    const got = loadGame({ getItem: (k) => m.get(k) ?? null, setItem: () => {}, removeItem: () => {} });
    expect(got.version).toBe(SAVE_VERSION);
    expect(got.placed.find((p) => p.id === 'berryfield')?.growth).toBe(0.5);
    expect(got.ideas).toBe(0);
    expect('fields' in got).toBe(false);
  });
});

describe('저장 버전 3 → 4', () => {
  it('처음 깔린 오른쪽 길 줄만 치우고, 직접 깐 길은 그대로', () => {
    const { state } = farm();
    const old = { ...state, version: 3, placed: [...state.placed, { uid: 's5', id: 'path', c: 3, r: 5 }, { uid: 's7', id: 'path', c: 3, r: 6 }, { uid: 'p20', id: 'path', c: 3, r: 4 }] };
    const m = new Map<string, string>([['moomooland.save', JSON.stringify(old)]]);
    const got = loadGame({ getItem: (k) => m.get(k) ?? null, setItem: () => {}, removeItem: () => {} });
    expect(got.version).toBe(SAVE_VERSION);
    expect(got.placed.filter((p) => p.c === 3 && p.id === 'path').map((p) => p.uid)).toEqual(['p20']);
  });
});

describe('저장 버전 4 → 5', () => {
  const load = (old: unknown) => {
    const m = new Map<string, string>([['moomooland.save', JSON.stringify(old)]]);
    return loadGame({ getItem: (k) => m.get(k) ?? null, setItem: () => {}, removeItem: () => {} });
  };
  const v4 = (placed: unknown[], step: number) => {
    const { state } = farm();
    return { ...state, version: 4, story: { ...state.story, step }, placed };
  };
  const crate = { uid: 's2', id: 'crate', c: 2, r: 1 };
  it('납품 상자를 대문 옆으로 옮기고, 매점 단계부터는 번호를 하나 밂', () => {
    const got = load(v4([crate], 12));
    expect(got.version).toBe(SAVE_VERSION);
    expect(got.placed[0]).toMatchObject({ c: 3, r: 7 });
    expect(got.story.step).toBe(13);
  });
  it('새 맛 단계까지는 번호 그대로, 대문 옆에 뭐가 있으면 상자도 그대로', () => {
    const got = load(v4([crate, { uid: 'p9', id: 'bench', c: 3, r: 7 }], 9));
    expect(got.story.step).toBe(9);
    expect(got.placed[0]).toMatchObject({ c: 2, r: 1 });
  });
});
