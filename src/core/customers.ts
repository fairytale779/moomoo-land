// 손님: 누가 오는지, 무엇을 사는지, 얼마나 만족하는지. GAME_SPEC 6-4, 8번.
import type { Customer } from './data';
import { customers, isOpen, levels, recipe, recipes, start } from './data';
import { addEarned, gainXp } from './level';
import { productPrice } from './rules';
import type { GameState } from './state';

/** 만족도 계산식 숫자 (GAME_SPEC 8번) */
export const SAT_BASE = 50;
export const SAT_LIKED = 30;
export const SAT_CHARM_DIV = 5;
export const SAT_WAIT_STEP = 10; // 기다림 10초마다
export const SAT_WAIT_LOSS = 5; // 5씩 깎임
/** 이 이상이면 하트 1개, 아이디어 1점 */
export const SAT_HEART = 70;

/** 지금 올 수 있는 손님 (1차 손님 중 조건을 채운 손님) */
export function customerPool(state: GameState): Customer[] {
  return customers.filter((c) => isOpen(c) && Object.entries(c.needs ?? {}).every(([id, n]) => (state.hearts[id] ?? 0) >= n));
}

/** 농장에 있는 같은 종류 동물들의 평균 맛 능력치 (창고 상품은 누가 만들었는지 안 남아서 평균으로 봄) */
export function avgStat(state: GameState, kind: string | null, stat: 'taste' | 'charm'): number {
  const list = state.animals.filter((a) => a.onFarm && (kind === null || a.kind === kind));
  if (!list.length) return 0;
  return list.reduce((s, a) => s + a.stats[stat], 0) / list.length;
}

/** 매점에서 파는 값 */
export function stallPrice(state: GameState, key: string): number {
  const [kind, snack] = key.split('.');
  return productPrice(kind, snack, avgStat(state, kind, 'taste'));
}

/** 메뉴 값 = 두 재료 매점값 합 × (1.2 + 별 × 0.15) (GAME_SPEC 8번) */
export function menuPrice(state: GameState, id: string): number {
  const r = recipe(id);
  const star = state.menus[id] ?? 1;
  return Math.round((stallPrice(state, `cow.${r.a}`) + stallPrice(state, `cow.${r.b}`)) * (recipes.priceBase + star * recipes.priceStar));
}

/** 지금 창고 재료로 팔 수 있는 메뉴 */
export function sellableMenus(state: GameState): string[] {
  return Object.keys(state.menus).filter((id) => {
    const r = recipe(id);
    return (state.products[`cow.${r.a}`] ?? 0) > 0 && (state.products[`cow.${r.b}`] ?? 0) > 0;
  });
}

/** 팔면 창고에서 빠지는 상품들 (메뉴면 재료 두 개) */
export function partsOf(key: string): string[] {
  const [kind, id] = key.split('.');
  if (kind !== 'menu') return [key];
  const r = recipe(id);
  return [`cow.${r.a}`, `cow.${r.b}`];
}

export type Choice = { key: string; price: number; liked: boolean } | { reason: 'none' | 'expensive' };

/** 창고에서 고르기: 좋아하는 맛 중 예산 안에서 가장 비싼 것, 없으면 아무거나 예산 안에서 */
export function choose(state: GameState, c: Customer): Choice {
  const stock = Object.entries(state.products)
    .filter(([, n]) => n > 0)
    .map(([key]) => ({ key, price: stallPrice(state, key), liked: c.likes.includes(key.split('.')[1]) }));
  // 메뉴: 재료 중 하나라도 좋아하는 맛이면 좋아함
  for (const id of sellableMenus(state)) {
    const r = recipe(id);
    stock.push({ key: `menu.${id}`, price: menuPrice(state, id), liked: c.likes.includes(r.a) || c.likes.includes(r.b) });
  }
  if (!stock.length) return { reason: 'none' };
  const fit = stock.filter((s) => s.price <= c.budget).sort((a, b) => Number(b.liked) - Number(a.liked) || b.price - a.price);
  return fit[0] ?? { reason: 'expensive' };
}

/** 손님 만족 = 기본 50 + 취향 일치 30 + 동물 매력 평균 ÷ 5 - 기다림 10초마다 5 (명당은 2차) */
export function satisfaction(liked: boolean, charmAvg: number, waitSeconds: number, waitFactor = 1): number {
  const wait = Math.floor((waitSeconds * waitFactor) / SAT_WAIT_STEP) * SAT_WAIT_LOSS;
  const v = SAT_BASE + (liked ? SAT_LIKED : 0) + charmAvg / SAT_CHARM_DIV - wait;
  return Math.max(0, Math.min(100, Math.round(v)));
}

export type ServeResult =
  | { bought: true; key: string; price: number; tip: number; liked: boolean; sat: number; heart: boolean }
  | { bought: false; reason: 'none' | 'expensive' };

/** 매점 차례가 온 손님에게 팔기. 창고에서 빠지고 코인, 장부, 하트가 바뀜. charmMult: 근처 포토존 */
export function serve(state: GameState, c: Customer, waitSeconds: number, waitFactor = 1, charmMult = 1): ServeResult {
  const pick = choose(state, c);
  if ('reason' in pick) return { bought: false, reason: pick.reason };
  for (const k of partsOf(pick.key)) {
    state.products[k]--;
    if (state.products[k] <= 0) delete state.products[k];
  }
  // 좋아하는 맛이면 팁 (docs/BALANCE.md B안)
  const tip = pick.liked ? Math.round(pick.price * (start.likedTip ?? 0)) : 0;
  state.coins += pick.price + tip;
  state.ledger.sales += pick.price + tip;
  addEarned(state, pick.price + tip);
  state.ledger.customers++;
  const sat = satisfaction(pick.liked, avgStat(state, null, 'charm') * charmMult, waitSeconds, waitFactor);
  const heart = sat >= SAT_HEART;
  if (heart) {
    state.hearts[c.id] = (state.hearts[c.id] ?? 0) + 1;
    state.ideas++;
    state.ledger.hearts++;
    gainXp(state, levels.xp.heart);
  }
  return { bought: true, ...pick, tip, sat, heart };
}
