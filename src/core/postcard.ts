// 할아버지가 매달 보내는 엽서 숙제. 숫자는 data/postcards.json.
import { SECONDS_PER_WEEK, WEEKS_PER_MONTH } from './clock';
import { isOpen, postcards, snacks, levels } from './data';
import { gainXp } from './level';
import type { GameState, Postcard } from './state';
import { stepIndex } from './story';

const MONTH_SECONDS = SECONDS_PER_WEEK * WEEKS_PER_MONTH;

/** 할아버지가 돌아오는 달 (3년 뒤, GAME_SPEC 5번) */
export const RETURN_MONTH = 36;

export const monthNow = (state: GameState) => Math.floor(state.elapsed / MONTH_SECONDS);

/** 몇 번째 엽서(0부터)의 숙제. plan을 돌며, 한 바퀴마다 조금씩 어려워짐 */
export function makePostcard(month: number, index: number): Postcard {
  const plan = postcards.plan;
  const round = Math.floor(index / plan.length);
  const tasks = plan[index % plan.length].map((id) => {
    const d = postcards.tasks[id];
    return { id, n: Math.min(d.max ?? Infinity, d.n + d.plus * round), done: false };
  });
  return { month, index, tasks, bonus: false, seen: false };
}

/** 숙제가 얼마나 됐는지 (이번 달 장부 기준) */
export function taskProgress(state: GameState, id: string): number {
  const l = state.ledger;
  switch (postcards.tasks[id].type) {
    case 'flavors':
      return l.flavors.length;
    case 'customers':
      return l.customers;
    case 'earn':
      return l.sales + l.crate;
    case 'hearts':
      return l.hearts;
    case 'feeds':
      return l.feeds;
    case 'builds':
      return l.builds;
    case 'milked':
      return l.milked;
  }
}

export function taskText(id: string, n: number): string {
  return postcards.tasks[id].text.replaceAll('{n}', String(n));
}

/** 셋 다 끝냈을 때 받는 간식 (열린 간식만, 엽서마다 돌아가며) */
export function bonusSnack(index: number): string | null {
  const list = postcards.bonus.snacks.filter((id) => snacks.some((s) => s.id === id && isOpen(s)));
  return list.length ? list[index % list.length] : null;
}

export interface PostcardNews {
  /** 새 엽서가 왔음 */
  arrived: boolean;
  /** 이번에 끝낸 숙제 */
  done: { id: string; n: number; coins: number }[];
  /** 셋 다 끝내서 받은 보너스 */
  bonus: { coins: number; snack: string | null } | null;
}

/** 매 프레임: 이야기가 끝났으면 이번 달 엽서를 챙기고, 끝낸 숙제에 상을 줌 */
export function updatePostcard(state: GameState): PostcardNews {
  const news: PostcardNews = { arrived: false, done: [], bonus: null };
  if (state.story.step < stepIndex('free')) return news;
  const month = monthNow(state);
  if (month >= RETURN_MONTH) return news;
  if (!state.postcard || state.postcard.month !== month) {
    state.postcard = makePostcard(month, state.postcard ? state.postcard.index + 1 : 0);
    news.arrived = true;
  }
  const pc = state.postcard;
  for (const t of pc.tasks) {
    if (t.done || taskProgress(state, t.id) < t.n) continue;
    t.done = true;
    state.coins += postcards.rewardCoins;
    gainXp(state, levels.xp.task);
    news.done.push({ id: t.id, n: t.n, coins: postcards.rewardCoins });
  }
  if (!pc.bonus && pc.tasks.every((t) => t.done)) {
    pc.bonus = true;
    const sn = bonusSnack(pc.index);
    state.coins += postcards.bonus.coins;
    if (sn) state.snacks[sn] = (state.snacks[sn] ?? 0) + 1;
    news.bonus = { coins: postcards.bonus.coins, snack: sn };
  }
  return news;
}
