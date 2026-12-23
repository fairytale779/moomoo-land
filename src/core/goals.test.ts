import { describe, expect, it } from 'vitest';
import { SECONDS_PER_WEEK, WEEKS_PER_MONTH } from './clock';
import { contests, postcards } from './data';
import { canEnter, contestFor, contestNumber, enterContest, entryScore, nextContestMonth, seasonOf, weeksUntil } from './contest';
import { makePostcard, updatePostcard } from './postcard';
import { advance, feed, harvest } from './rules';
import { loadGame } from './save';
import { SAVE_VERSION, makeAnimal, newGameState } from './state';
import { stepIndex } from './story';

const MONTH = SECONDS_PER_WEEK * WEEKS_PER_MONTH;

function game() {
  const state = newGameState();
  state.hero = 'girl';
  const cow = makeAnimal(state, 'cow', '무무', '먹보');
  cow.onFarm = true;
  state.animals.push(cow);
  state.story.step = stepIndex('free');
  return { state, cow };
}

describe('할아버지 엽서 숙제', () => {
  it('이야기가 끝나야 엽서가 옴', () => {
    const { state } = game();
    state.story.step = stepIndex('free') - 1;
    expect(updatePostcard(state).arrived).toBe(false);
    expect(state.postcard).toBeNull();
    state.story.step = stepIndex('free');
    expect(updatePostcard(state).arrived).toBe(true);
    expect(state.postcard?.tasks.map((t) => t.id)).toEqual(postcards.plan[0]);
  });
  it('숙제를 끝내면 코인, 셋 다 끝내면 보너스', () => {
    const { state, cow } = game();
    updatePostcard(state);
    const coins = state.coins;
    // 첫 엽서: 색 2가지, 손님 4명, 150코인
    cow.ready = true;
    harvest(state, cow);
    state.snacks.strawberry = 1;
    feed(state, cow, 'strawberry');
    cow.ready = true;
    harvest(state, cow);
    const news = updatePostcard(state);
    expect(news.done.map((d) => d.id)).toEqual(['colors']);
    expect(state.coins).toBe(coins + postcards.rewardCoins);
    state.ledger.customers = 4;
    state.ledger.sales = 150;
    const all = updatePostcard(state);
    expect(all.done.length).toBe(2);
    expect(all.bonus?.coins).toBe(postcards.bonus.coins);
    expect(state.coins).toBe(coins + postcards.rewardCoins * 3 + postcards.bonus.coins);
    // 같은 숙제로 두 번 받지 않음
    expect(updatePostcard(state).done.length).toBe(0);
  });
  it('달이 바뀌면 새 엽서, 정산표에 지난달 숙제 결과', () => {
    const { state } = game();
    updatePostcard(state);
    state.postcard!.tasks[0].done = true;
    advance(state, MONTH);
    expect(state.report?.tasksDone).toBe(1);
    expect(state.report?.tasksTotal).toBe(3);
    expect(updatePostcard(state).arrived).toBe(true);
    expect(state.postcard?.index).toBe(1);
  });
  it('한 바퀴 돌면 숙제 숫자가 커짐', () => {
    const first = makePostcard(0, 0);
    const again = makePostcard(0, postcards.plan.length);
    expect(again.tasks[0].n).toBeGreaterThan(first.tasks[0].n);
  });
});

describe('계절 우유 대회 (GAME_SPEC 6-7)', () => {
  it('첫 대회는 1년 차 6월, 그 뒤 3달마다', () => {
    expect(seasonOf(2)).toBeNull(); // 1년 차 3월은 아직
    expect(seasonOf(5)?.name).toContain('여름');
    expect(seasonOf(8)?.name).toContain('가을');
    expect(seasonOf(6)).toBeNull();
  });
  it('달이 바뀌어 대회 달이 되면 대회가 열림', () => {
    const { state } = game();
    state.elapsed = MONTH * 5 - 1;
    advance(state, 2);
    expect(state.contest).toEqual(contestFor(5));
  });
  it('남은 주와 다음 대회', () => {
    const { state } = game();
    expect(nextContestMonth(state)).toBe(5);
    expect(weeksUntil(state, 5)).toBe(5 * WEEKS_PER_MONTH);
  });
  it('심사 기준 맛이면 점수가 더 높음', () => {
    const { state } = game();
    const plain = entryScore(state, 'cow.strawberry', 5);
    const themed = entryScore(state, 'cow.hay', 5); // 여름: 시원한 흰 우유
    expect(themed.themed).toBe(true);
    expect(themed.score - contests.themeBonus).toBeLessThan(plain.score);
    expect(themed.score).toBeGreaterThan(plain.score);
  });
  it('우유를 내면 하나 빠지고 순위와 상금', () => {
    const { state } = game();
    state.contest = contestFor(5);
    state.products['cow.mint'] = 1;
    state.animals[0].stats.taste = 20;
    const coins = state.coins;
    const r = enterContest(state, 'cow.mint')!;
    expect(r.table.length).toBe(contests.rivals.length + 1);
    expect(r.rank).toBe(1);
    expect(state.coins).toBe(coins + contests.prizes[0]);
    expect(state.products['cow.mint']).toBeUndefined();
    expect(state.contests).toHaveLength(1);
    // 한 대회에 한 번만
    state.products['cow.mint'] = 1;
    expect(enterContest(state, 'cow.mint')).toBeNull();
  });
  it('대표 메뉴를 내면 재료 두 개가 빠지고, 별이 높을수록 점수가 높음', () => {
    const { state } = game();
    state.contest = contestFor(5);
    state.menus.strawchoco = 1;
    state.products['cow.strawberry'] = 1;
    // 재료가 하나 모자라면 못 냄
    expect(canEnter(state, 'menu.strawchoco')).toBe(false);
    expect(enterContest(state, 'menu.strawchoco')).toBeNull();
    state.products['cow.choco'] = 1;
    const one = entryScore(state, 'menu.strawchoco', 5).score;
    state.menus.strawchoco = 3;
    const three = entryScore(state, 'menu.strawchoco', 5).score;
    expect(three - one).toBe(2 * contests.starScore);
    // 같은 맛 우유 하나보다 메뉴가 점수가 높음
    expect(one).toBeGreaterThan(entryScore(state, 'cow.choco', 5).score);
    const r = enterContest(state, 'menu.strawchoco')!;
    expect(r).not.toBeNull();
    expect(state.products['cow.strawberry']).toBeUndefined();
    expect(state.products['cow.choco']).toBeUndefined();
    expect(state.contests[0].entry).toBe('menu.strawchoco');
  });
  it('뒤 대회일수록 라이벌이 강해짐', () => {
    expect(contestNumber(5)).toBe(0);
    expect(contestNumber(8)).toBe(1);
  });
});

describe('저장 버전 5 → 6', () => {
  it('장부에 새 칸이 생기고 대회 기록이 빈 채로 시작', () => {
    const { state } = game();
    const old = { ...state, version: 5, ledger: { sales: 3, crate: 0, spent: 0, customers: 1, hearts: 0 } } as Record<string, unknown>;
    delete old.postcard;
    delete old.contests;
    const m = new Map<string, string>([['moomooland.save', JSON.stringify(old)]]);
    const got = loadGame({ getItem: (k) => m.get(k) ?? null, setItem: () => {}, removeItem: () => {} });
    expect(got.version).toBe(SAVE_VERSION);
    expect(got.ledger.sales).toBe(3);
    expect(got.ledger.flavors).toEqual([]);
    expect(got.contests).toEqual([]);
  });
});
