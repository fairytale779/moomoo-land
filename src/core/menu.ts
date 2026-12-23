// 메뉴 개발: 창고 우유 두 개를 골라 돼지 인턴이 맛봄. GAME_SPEC 6-3. 조합은 data/recipes.json.
import type { Recipe } from './data';
import { isOpen, levels, recipe, recipes, snack } from './data';
import { gainXp } from './level';
import { productName } from './rules';
import type { GameState } from './state';

/** 두 맛을 이름순으로 묶은 키 ('choco+strawberry') */
export const pairKey = (a: string, b: string) => [a, b].sort().join('+');

const flavor = (key: string) => key.split('.')[1];

export type Taste =
  | { kind: 'success'; recipe: Recipe } // 눈이 반짝
  | { kind: 'hmm'; hint: string } // 갸우뚱 + 힌트
  | { kind: 'faint' }; // 기절 (그래도 접시는 비움)

/** 두 맛의 결과 (재료를 쓰지 않고 판정만) */
export function judge(state: GameState, a: string, b: string): Taste {
  const key = pairKey(a, b);
  const r = recipes.success.find((x) => isOpen(x) && pairKey(x.a, x.b) === key);
  if (r) return { kind: 'success', recipe: r };
  if (recipes.faint.some((f) => pairKey(f[0], f[1]) === key)) return { kind: 'faint' };
  return { kind: 'hmm', hint: hintFor(state, a, b) };
}

/** 갸우뚱 힌트: 정해 둔 말 → 아직 못 찾은 메뉴의 재료가 하나 들었으면 그걸 짚어 줌 → 아무 말 */
function hintFor(state: GameState, a: string, b: string): string {
  const fixed = recipes.hints.find((h) => h.has === a || h.has === b);
  if (fixed) return fixed.line;
  const half = recipes.success.find((r) => isOpen(r) && !state.menus[r.id] && [r.a, r.b].some((x) => x === a || x === b));
  if (half) {
    const which = [half.a, half.b].find((x) => x === a || x === b)!;
    return recipes.halfHint.replace('{name}', productName(`cow.${which}`));
  }
  return recipes.plainHint;
}

export type TryResult = Taste | { kind: 'blocked'; reason: 'ideas' | 'stock' | 'same' | 'tried' | 'known' };

/** 이미 해 본 조합이면 그 결과 */
export function triedBefore(state: GameState, a: string, b: string): 'hmm' | 'faint' | 'known' | null {
  const key = pairKey(flavor(a), flavor(b));
  const known = recipes.success.find((r) => pairKey(r.a, r.b) === key && state.menus[r.id]);
  if (known) return 'known';
  return state.menuLog[key] ?? null;
}

/** 맛보기: 아이디어 + 고른 우유 1개씩을 씀. 실패는 기록에 남아 다시 못 고름 */
export function tryMenu(state: GameState, keyA: string, keyB: string): TryResult {
  if (keyA === keyB) return { kind: 'blocked', reason: 'same' };
  const before = triedBefore(state, keyA, keyB);
  if (before === 'known') return { kind: 'blocked', reason: 'known' };
  if (before) return { kind: 'blocked', reason: 'tried' };
  if (state.ideas < recipes.tryIdeas) return { kind: 'blocked', reason: 'ideas' };
  if (!(state.products[keyA] > 0) || !(state.products[keyB] > 0)) return { kind: 'blocked', reason: 'stock' };
  state.ideas -= recipes.tryIdeas;
  use(state, keyA);
  use(state, keyB);
  const t = judge(state, flavor(keyA), flavor(keyB));
  if (t.kind === 'success') {
    state.menus[t.recipe.id] = 1;
    gainXp(state, levels.xp.newMenu);
  }
  else state.menuLog[pairKey(flavor(keyA), flavor(keyB))] = t.kind;
  return t;
}

/** 같은 메뉴를 다시 연구하면 별이 오름 (최대 5). 아이디어 ideaCost + 재료 1개씩 */
export function starUp(state: GameState, id: string): 'ok' | 'max' | 'ideas' | 'stock' {
  const r = recipe(id);
  const star = state.menus[id] ?? 0;
  if (!star) return 'stock';
  if (star >= recipes.maxStars) return 'max';
  if (state.ideas < r.ideaCost) return 'ideas';
  const parts = [`cow.${r.a}`, `cow.${r.b}`];
  if (parts.some((k) => !(state.products[k] > 0))) return 'stock';
  state.ideas -= r.ideaCost;
  parts.forEach((k) => use(state, k));
  state.menus[id] = star + 1;
  return 'ok';
}

function use(state: GameState, key: string) {
  state.products[key]--;
  if (state.products[key] <= 0) delete state.products[key];
}

/** 재료 이름 (메뉴 카드에 보임) */
export function recipeParts(r: Recipe): string {
  return `${snack(r.a).productName ?? snack(r.a).name + '우유'} + ${snack(r.b).productName ?? snack(r.b).name + '우유'}`;
}
