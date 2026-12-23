// 게임 규칙 계산. GAME_SPEC 8번 계산식.
import { SECONDS_PER_WEEK, WEEKS_PER_MONTH } from './clock';
import type { StatKey } from './data';
import { animalKind, building, levels, snack, recipe } from './data';
import { addEarned, gainXp } from './level';
import { fieldMultAt, moodBonusPerWeek } from './farm';
import type { Animal, GameState } from './state';
import { emptyLedger } from './state';
import { contestFor } from './contest';

export const MOOD_MAX = 100;
/** 기분이 이 값보다 낮으면 수확이 멈춤 */
export const MOOD_STOP = 20;
/** 기분은 1주마다 이만큼 줄어듦 */
export const MOOD_DECAY_PER_WEEK = 3;
export const PET_MOOD = 8;
export const PET_COOLDOWN = 10;
const STAT_MAX = 999;

/** 상품 가격 = 동물 기본가 × 간식 배율 × (1 + 맛 ÷ 100) */
export function productPrice(kindId: string, snackId: string, taste: number): number {
  return Math.round(animalKind(kindId).basePrice * snack(snackId).priceMult * (1 + taste / 100));
}

/** 납품 상자: 반값 */
export function cratePrice(kindId: string, snackId: string, taste: number): number {
  return Math.max(1, Math.floor(productPrice(kindId, snackId, taste) / 2));
}

/** 수확 시간 = 기본 시간 × 100 ÷ (100 + 양) */
export function harvestSeconds(kindId: string, yieldStat: number): number {
  return (animalKind(kindId).harvestSeconds * 100) / (100 + yieldStat);
}

export function productKey(kindId: string, snackId: string) {
  return `${kindId}.${snackId}`;
}

export function productName(key: string): string {
  const [kindId, snackId] = key.split('.');
  if (kindId === 'menu') return recipe(snackId).name;
  const s = snack(snackId);
  return s.productName ?? `${s.name}${animalKind(kindId).product}`;
}

export function canHarvest(a: Animal) {
  return a.stats.mood >= MOOD_STOP;
}

/** 간식 먹이기. 색(맛)이 바뀌고 능력치가 오름. 건초는 공짜. */
export function feed(state: GameState, a: Animal, snackId: string): boolean {
  const s = snack(snackId);
  if (s.cost > 0) {
    if ((state.snacks[snackId] ?? 0) <= 0) return false;
    state.snacks[snackId]--;
  }
  state.ledger.feeds++;
  for (const [k, v] of Object.entries(s.stats) as [StatKey, number][]) {
    const max = k === 'mood' ? MOOD_MAX : STAT_MAX;
    a.stats[k] = Math.max(0, Math.min(max, a.stats[k] + v));
  }
  if (a.flavor !== snackId) {
    a.flavor = snackId;
    // 맛이 바뀌면 다음 우유부터 새 맛. 이미 다 된 건 그대로 둠
    if (!a.ready) a.harvest = 0;
  }
  return true;
}

export function pet(a: Animal): boolean {
  if (a.petCooldown > 0) return false;
  a.stats.mood = Math.min(MOOD_MAX, a.stats.mood + PET_MOOD);
  a.petCooldown = PET_COOLDOWN;
  return true;
}

/** 수확해서 창고에 넣음. 넣은 상품 키를 돌려줌 */
export function harvest(state: GameState, a: Animal): string | null {
  if (!a.ready) return null;
  const key = productKey(a.kind, a.flavor);
  state.products[key] = (state.products[key] ?? 0) + 1;
  state.ledger.milked++;
  if (!state.ledger.flavors.includes(a.flavor)) state.ledger.flavors.push(a.flavor);
  if (!state.flavorsEver.includes(a.flavor)) state.flavorsEver.push(a.flavor);
  gainXp(state, levels.xp.milk);
  a.ready = false;
  a.harvest = 0;
  return key;
}

/** 밭에서 따기. uid는 놓인 밭 */
export function collectField(state: GameState, uid: string): { snack: string; amount: number } | null {
  const f = state.placed.find((p) => p.uid === uid);
  if (!f?.ready) return null;
  const b = building(f.id);
  const id = b.grows!;
  const amount = (b.amount ?? 1) * fieldMultAt(state, f);
  state.snacks[id] = (state.snacks[id] ?? 0) + amount;
  f.ready = false;
  f.growth = 0;
  return { snack: id, amount };
}

/** 납품 상자에 한 종류를 다 넣으면 받을 코인. 같은 맛을 한 달에 많이 넣을수록 하나씩 싸짐.
 *  low: 마지막 한 개가 원래 값의 몇 배인지 (1이면 안 깎임) */
export function crateQuote(state: GameState, key: string, taste = 0): { coins: number; n: number; low: number } {
  const n = state.products[key] ?? 0;
  const [kindId, snackId] = key.split('.');
  const unit = cratePrice(kindId, snackId, taste);
  const fade = building('crate').fade;
  const before = state.ledger.crateSold?.[key] ?? 0;
  let coins = 0;
  let low = 1;
  for (let i = 0; i < n; i++) {
    const f = fade ? Math.max(fade.min, 1 - Math.max(0, before + i - fade.free + 1) * fade.step) : 1;
    coins += Math.max(1, Math.round(unit * f));
    low = f;
  }
  return { coins, n, low };
}

/** 납품 상자에 한 종류를 전부 넘김. 받은 코인을 돌려줌 */
export function sellToCrate(state: GameState, key: string, taste = 0): number {
  const { coins, n } = crateQuote(state, key, taste);
  if (n <= 0) return 0;
  state.ledger.crateSold = { ...state.ledger.crateSold, [key]: (state.ledger.crateSold?.[key] ?? 0) + n };
  state.coins += coins;
  state.ledger.crate += coins;
  addEarned(state, coins);
  delete state.products[key];
  return coins;
}


export function buyCost(items: { type: 'snack' | 'animal'; id: string }[]): number {
  return items.reduce((sum, it) => sum + (it.type === 'snack' ? snack(it.id).cost : animalKind(it.id).price), 0);
}

/** 게임 시간 dt초만큼 농장을 진행함 */
export function advance(state: GameState, dt: number): void {
  if (dt <= 0) return;
  const monthSeconds = SECONDS_PER_WEEK * WEEKS_PER_MONTH;
  const monthBefore = Math.floor(state.elapsed / monthSeconds);
  const weekBefore = Math.floor(state.elapsed / SECONDS_PER_WEEK);
  state.elapsed += dt;
  // 시간이 지나는 것만으로도 경험치 (1주마다)
  gainXp(state, (Math.floor(state.elapsed / SECONDS_PER_WEEK) - weekBefore) * levels.xp.perWeek);
  // 달이 바뀌면 지난달 정산표를 남기고 장부를 새로 시작
  if (Math.floor(state.elapsed / monthSeconds) > monthBefore) {
    const pc = state.postcard?.month === monthBefore ? state.postcard : null;
    state.report = { ...state.ledger, month: monthBefore, ...(pc ? { tasksDone: pc.tasks.filter((t) => t.done).length, tasksTotal: pc.tasks.length } : {}) };
    state.ledger = emptyLedger();
    // 대회 달이면 광장에서 대회가 열림 (그달 안에 참가)
    state.contest = contestFor(monthBefore + 1);
  }
  const decay = Math.max(0, MOOD_DECAY_PER_WEEK - moodBonusPerWeek(state));
  for (const a of state.animals) {
    a.petCooldown = Math.max(0, a.petCooldown - dt);
    a.stats.mood = Math.max(0, a.stats.mood - (decay * dt) / SECONDS_PER_WEEK);
    if (!a.onFarm || a.ready || !canHarvest(a)) continue;
    a.harvest += dt;
    if (a.harvest >= harvestSeconds(a.kind, a.stats.yield)) a.ready = true;
  }
  for (const f of state.placed) {
    if (f.growth === undefined || f.ready) continue;
    f.growth = Math.min(1, f.growth + dt / monthSeconds);
    if (f.growth >= 1) f.ready = true;
  }
}
