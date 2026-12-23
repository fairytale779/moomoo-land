import { addEarned } from './level';
// 계절 우유 대회 (GAME_SPEC 6-7). 숫자는 data/contests.json.
import { SECONDS_PER_WEEK, WEEKS_PER_MONTH } from './clock';
import type { Season } from './data';
import { contests, snack } from './data';
import type { ContestNow, GameState } from './state';

const MONTH_SECONDS = SECONDS_PER_WEEK * WEEKS_PER_MONTH;

/** 몇 번째 달(0부터)의 대회. 대회 달이 아니면 null */
export function seasonOf(month: number): Season | null {
  if (month < contests.firstMonth) return null;
  return contests.seasons[String((month % 12) + 1)] ?? null;
}

/** 이 달에 대회가 열리면 대회 상태를 만들어 줌 */
export function contestFor(month: number): ContestNow | null {
  return seasonOf(month) ? { month, entered: false, seen: false } : null;
}

/** 지금부터 다음 대회 달(0부터). 이번 달 대회에 아직 안 나갔으면 이번 달 */
export function nextContestMonth(state: GameState): number {
  const now = Math.floor(state.elapsed / MONTH_SECONDS);
  if (state.contest && state.contest.month === now && !state.contest.entered) return now;
  for (let m = now + 1; ; m++) if (seasonOf(m)) return m;
}

/** 다음 대회까지 남은 주 (0이면 지금 열려 있음) */
export function weeksUntil(state: GameState, month: number): number {
  return Math.max(0, Math.ceil((month * MONTH_SECONDS - state.elapsed) / SECONDS_PER_WEEK));
}

/** 몇 번째 대회인지 (0부터). 라이벌이 점점 강해짐 */
export function contestNumber(month: number): number {
  let n = 0;
  for (let m = contests.firstMonth; m < month; m++) if (seasonOf(m)) n++;
  return n;
}

const avg = (state: GameState, k: 'taste' | 'charm') =>
  state.animals.length ? state.animals.reduce((a, x) => a + x.stats[k], 0) / state.animals.length : 0;

/** 우유 하나를 냈을 때 점수 = 간식 배율 × milkScore + 맛 평균 + 매력 평균 ÷ 2 + 심사 기준 맛이면 themeBonus */
export function entryScore(state: GameState, key: string, month: number): { score: number; themed: boolean } {
  const flavor = key.split('.')[1];
  const season = seasonOf(month);
  const themed = !!season?.likes.includes(flavor);
  const score = Math.round(snack(flavor).priceMult * contests.milkScore + avg(state, 'taste') + avg(state, 'charm') / 2 + (themed ? contests.themeBonus : 0));
  return { score, themed };
}

export interface ContestEntry {
  name: string;
  score: number;
  me: boolean;
}

/** 대회에 우유 하나를 냄. 창고에서 하나 빠지고, 순위와 상금이 나옴 */
export function enterContest(state: GameState, key: string): { table: ContestEntry[]; rank: number; prize: number; themed: boolean } | null {
  const c = state.contest;
  if (!c || c.entered || (state.products[key] ?? 0) <= 0) return null;
  const k = contestNumber(c.month);
  const { score, themed } = entryScore(state, key, c.month);
  const table: ContestEntry[] = [
    ...contests.rivals.map((r) => ({ name: r.name, score: r.base + r.grow * k, me: false })),
    { name: '우리 목장', score, me: true },
  ];
  // 같은 점수면 우리가 앞 (처음 하는 사람에게 너그럽게)
  table.sort((a, b) => b.score - a.score || Number(b.me) - Number(a.me));
  const rank = table.findIndex((e) => e.me) + 1;
  const prize = contests.prizes[rank - 1] ?? 0;
  state.products[key]--;
  if (state.products[key] <= 0) delete state.products[key];
  state.coins += prize;
  state.ledger.prize += prize;
  addEarned(state, prize);
  c.entered = true;
  state.contests.push({ month: c.month, rank, score, entry: key });
  return { table, rank, prize, themed };
}
