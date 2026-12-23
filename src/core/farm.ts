// 농장 배치: 칸, 짓기, 옮기기, 없애기, 길 찾기. GAME_SPEC 6-1.
import type { Building } from './data';
import { building, buildings, decor, isOpen } from './data';
import type { GameState, Placed } from './state';

/** 농장 크기 (칸). 처음 6×8칸, 땅을 넓히면 위로 늘어남 (state.rows) */
export const COLS = 6;
export const ROWS = 8;
export const rowsOf = (state: GameState) => state.rows ?? ROWS;
/** 농장 입구: 맨 아래 줄 한 칸 (대문 바로 안). 손님은 여기로 들어옴 */
export const ENTRANCE_COL = 2;
export function entranceOf(state: GameState): Cell[] {
  return [{ c: ENTRANCE_COL, r: rowsOf(state) - 1 }];
}

export interface Cell {
  c: number;
  r: number;
}

const key = (c: number, r: number) => `${c},${r}`;

/** 짓기 목록에 나오는 시설 (등급이 모자란 것도 나옴. locked로 구분) */
export function buildList(): Building[] {
  return buildings.filter((b) => isOpen(b) && b.buildable !== false);
}

/** 연구실이 있는지 (있어야 메뉴 개발) */
export function hasLab(state: GameState): boolean {
  return state.placed.some((p) => building(p.id).lab);
}

/** 짓기 목록에서 아직 안 보이는지: 인턴이 오기 전, 하나만 짓는 걸 이미 지음 */
export function hiddenInBuildList(state: GameState, b: Building): boolean {
  if (b.needs === 'pig' && !state.pig) return true;
  return !!b.once && state.placed.some((p) => p.id === b.id);
}

/** 손님이 들어오며 하는 꾸미기 칭찬 (장식을 산 적이 없으면 null). roll은 0~1 난수 */
export function decorLine(state: GameState, roll: number, pick: number): string | null {
  if (!(state.decorEver > 0) || roll >= decor.chance) return null;
  return decor.lines[Math.floor(pick * decor.lines.length) % decor.lines.length];
}

/** 농장 등급이 모자라 아직 못 짓는지 */
export function lockedByGrade(state: GameState, b: Building): boolean {
  return (b.grade ?? 1) > (state.grade ?? 1);
}

/** 고치기 (새 축사 ← 축사): 놓지 않고 그 자리에서 바뀜. 고칠 게 없거나 돈이 모자라면 null */
export function upgradeBuilding(state: GameState, id: string): Placed | null {
  const b = building(id);
  const old = state.placed.find((p) => p.id === b.upgradeOf);
  if (!old || state.coins < b.cost || lockedByGrade(state, b)) return null;
  state.coins -= b.cost;
  state.ledger.spent += b.cost;
  state.ledger.builds++;
  old.id = id;
  return old;
}

/** 땅 넓히기: 위로 n줄. 놓인 시설은 그만큼 아래 칸 번호가 됨 (화면에서는 제자리) */
export function expandLand(state: GameState, cost: number, addRows: number, maxRows: number): boolean {
  if (state.coins < cost || rowsOf(state) + addRows > maxRows) return false;
  state.coins -= cost;
  state.ledger.spent += cost;
  state.rows = rowsOf(state) + addRows;
  for (const p of state.placed) p.r += addRows;
  return true;
}

/** 시설이 차지하는 칸들 */
export function cellsOf(id: string, c: number, r: number): Cell[] {
  const b = building(id);
  const out: Cell[] = [];
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) out.push({ c: c + x, r: r + y });
  return out;
}

/** 이 칸에 있는 시설 */
export function placedAt(state: GameState, c: number, r: number): Placed | undefined {
  return state.placed.find((p) => cellsOf(p.id, p.c, p.r).some((x) => x.c === c && x.r === r));
}

/** 여기에 놓을 수 있는지. 옮길 때는 자기 자신(ignore)은 빼고 봄 */
export function canPlace(state: GameState, id: string, c: number, r: number, ignore?: string): boolean {
  return cellsOf(id, c, r).every(
    (x) => x.c >= 0 && x.r >= 0 && x.c < COLS && x.r < rowsOf(state) && !state.placed.some((p) => p.uid !== ignore && cellsOf(p.id, p.c, p.r).some((y) => y.c === x.c && y.r === x.r)),
  );
}

/** 짓기. 코인이 모자라거나 자리가 없으면 null */
export function placeBuilding(state: GameState, id: string, c: number, r: number): Placed | null {
  const b = building(id);
  if (state.coins < b.cost || lockedByGrade(state, b) || hiddenInBuildList(state, b) || !canPlace(state, id, c, r)) return null;
  state.coins -= b.cost;
  state.ledger.spent += b.cost;
  if (id !== 'path') state.ledger.builds++;
  if (b.decor) state.decorEver = (state.decorEver ?? 0) + 1;
  const p: Placed = { uid: `p${state.nextUid++}`, id, c, r, ...(b.grows ? { growth: 0, ready: false } : {}) };
  state.placed.push(p);
  return p;
}

export function moveBuilding(state: GameState, uid: string, c: number, r: number): boolean {
  const p = state.placed.find((x) => x.uid === uid);
  if (!p || !canPlace(state, p.id, c, r, uid)) return false;
  p.c = c;
  p.r = r;
  return true;
}

/** 없애면 반값을 돌려줌 */
export function refundOf(id: string): number {
  return Math.floor(building(id).cost / 2);
}

export type RemoveResult = { ok: true; refund: number } | { ok: false; reason: 'fixed' | 'animals' };

export function removeBuilding(state: GameState, uid: string): RemoveResult {
  const p = state.placed.find((x) => x.uid === uid);
  if (!p) return { ok: false, reason: 'fixed' };
  const b = building(p.id);
  if (b.removable === false) return { ok: false, reason: 'fixed' };
  // 축사를 없애면 동물이 살 곳이 모자라면 안 됨
  if (b.capacity && barnCapacity(state) - b.capacity < state.animals.length) return { ok: false, reason: 'animals' };
  state.placed = state.placed.filter((x) => x.uid !== uid);
  const refund = refundOf(p.id);
  state.coins += refund;
  return { ok: true, refund };
}

/** 축사들에 살 수 있는 동물 수 */
export function barnCapacity(state: GameState): number {
  return state.placed.reduce((sum, p) => sum + (building(p.id).capacity ?? 0), 0);
}

export function isPath(state: GameState, c: number, r: number): boolean {
  return placedAt(state, c, r)?.id === 'path';
}

/**
 * 입구에서 시설 옆 길 칸까지 길만 밟고 가는 경로. 못 가면 null.
 * 경로는 입구 칸부터 도착 칸까지 차례대로.
 */
export function routeTo(state: GameState, target: Placed): Cell[] | null {
  const next = new Set(
    cellsOf(target.id, target.c, target.r).flatMap((x) => [
      key(x.c + 1, x.r),
      key(x.c - 1, x.r),
      key(x.c, x.r + 1),
      key(x.c, x.r - 1),
    ]),
  );
  const from = new Map<string, string | null>();
  const queue: Cell[] = [];
  for (const e of entranceOf(state))
    if (isPath(state, e.c, e.r)) {
      from.set(key(e.c, e.r), null);
      queue.push(e);
    }
  while (queue.length) {
    const cur = queue.shift()!;
    if (next.has(key(cur.c, cur.r))) {
      const out: Cell[] = [];
      for (let k: string | null = key(cur.c, cur.r); k; k = from.get(k) ?? null) {
        const [c, r] = k.split(',').map(Number);
        out.unshift({ c, r });
      }
      return out;
    }
    for (const [dc, dr] of [
      [0, -1],
      [1, 0],
      [-1, 0],
      [0, 1],
    ]) {
      const n = { c: cur.c + dc, r: cur.r + dr };
      const k = key(n.c, n.r);
      if (from.has(k) || !isPath(state, n.c, n.r)) continue;
      from.set(k, key(cur.c, cur.r));
      queue.push(n);
    }
  }
  return null;
}

/** 매점 근처(range칸 안)에 벤치가 있으면 기다림 불만에 곱하는 값 */
export function waitFactorAt(state: GameState, stall: Placed): number {
  let f = 1;
  for (const p of state.placed) {
    const b = building(p.id);
    if (b.waitFactor === undefined) continue;
    const range = b.range ?? 1;
    const near = cellsOf(stall.id, stall.c, stall.r).some((s) => Math.abs(s.c - p.c) <= range && Math.abs(s.r - p.r) <= range);
    if (near) f = Math.min(f, b.waitFactor);
  }
  return f;
}

/** 꽃밭들: 동물 기분이 1주마다 덜 줄어드는 양 */
export function moodBonusPerWeek(state: GameState): number {
  return state.placed.reduce((sum, p) => sum + (building(p.id).moodPerWeek ?? 0), 0);
}

/** 가까이(range칸 안) 있는 시설 효과 중 가장 큰 배수 */
function nearMult(state: GameState, target: Placed, prop: 'fieldMult' | 'charmMult'): number {
  let m = 1;
  for (const p of state.placed) {
    const b = building(p.id);
    const v = b[prop];
    if (v === undefined) continue;
    const range = b.range ?? 1;
    const near = cellsOf(target.id, target.c, target.r).some((t) => cellsOf(p.id, p.c, p.r).some((x) => Math.abs(t.c - x.c) <= range && Math.abs(t.r - x.r) <= range));
    if (near) m = Math.max(m, v);
  }
  return m;
}

/** 풍차: 근처 밭 수확 배수 */
export const fieldMultAt = (state: GameState, field: Placed) => nearMult(state, field, 'fieldMult');
/** 포토존: 근처 가게 손님 만족에 매력 배수 */
export const charmMultAt = (state: GameState, shop: Placed) => nearMult(state, shop, 'charmMult');

/** 우유를 파는 가게들 (매점, 카페) */
export function shopsOf(state: GameState): Placed[] {
  return state.placed.filter((p) => building(p.id).sells);
}

/** 분수대: 손님 오는 간격에 곱하는 값, 더 오는 손님 수 */
export function visitBonus(state: GameState): { factor: number; extra: number } {
  let factor = 1;
  let extra = 0;
  for (const p of state.placed) {
    const b = building(p.id);
    if (b.visitFactor !== undefined) factor *= b.visitFactor;
    extra += b.extraGuests ?? 0;
  }
  return { factor, extra };
}
