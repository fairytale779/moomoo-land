import type { GameState } from './state';
import { SAVE_VERSION, emptyLedger, newGameState, startLayout } from './state';
import { cellsOf } from './farm';
import { contestFor } from './contest';
import { SECONDS_PER_WEEK, WEEKS_PER_MONTH } from './clock';

export const SAVE_KEY = 'moomooland.save';

/** 버전 4 때 '매점 짓기' 단계 번호 */
const OLD_BUILD_STEP = 10;

export interface Storage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function saveGame(storage: Storage, state: GameState) {
  storage.setItem(SAVE_KEY, JSON.stringify(state));
}

/** 저장된 게임을 읽음. 없거나 깨졌으면 새 게임. 버전이 낮으면 변환함 */
export function loadGame(storage: Storage): GameState {
  const raw = storage.getItem(SAVE_KEY);
  if (!raw) return newGameState();
  try {
    return migrate(JSON.parse(raw));
  } catch {
    return newGameState();
  }
}

export function clearSave(storage: Storage) {
  storage.removeItem(SAVE_KEY);
}

function migrate(data: { version?: number } & Partial<GameState>): GameState {
  // 버전 1 → 2: 주인공 고르기가 생김. 그전 저장은 남자아이로 하던 것
  if (data.version === 1) data = { ...data, version: 2, hero: 'boy' };
  // 버전 2 → 3: 시설을 칸에 놓게 됨. 그전 딸기밭 자람 정도는 옮겨 둠
  if (data.version === 2) {
    const old = data as { fields?: { growth: number; ready: boolean }[] };
    const placed = startLayout();
    const field = placed.find((p) => p.growth !== undefined);
    if (field && old.fields?.[0]) Object.assign(field, { growth: old.fields[0].growth, ready: old.fields[0].ready });
    delete old.fields;
    data = { ...data, version: 3, placed, ideas: 0, hearts: {}, ledger: emptyLedger(), report: null };
  }
  // 버전 3 → 4: 처음 입구 길이 2칸 너비 → 1칸 너비로 바뀜. 처음 깔린 오른쪽 줄(s5, s7, s9)만 치움
  if (data.version === 3) {
    const placed = (data.placed ?? []).filter((p) => !(p.id === 'path' && p.c === 3 && ['s5', 's7', 's9'].includes(p.uid)));
    data = { ...data, version: 4, placed };
  }
  // 버전 4 → 5: 새 맛 다음에 '우유 모으기' 단계가 생김 (그 뒤 단계 번호가 하나씩 밀림).
  // 납품 상자를 대문 옆(3,7)으로 옮김. 그 칸에 다른 게 있으면 그대로 둠
  if (data.version === 4) {
    const story = data.story ? { ...data.story } : undefined;
    if (story && story.step >= OLD_BUILD_STEP) story.step++;
    const placed = (data.placed ?? []).map((p) => ({ ...p }));
    const crate = placed.find((p) => p.id === 'crate' && p.c === 2 && p.r === 1);
    const taken = placed.some((p) => p !== crate && cellsOf(p.id, p.c, p.r).some((x) => x.c === 3 && x.r === 7));
    if (crate && !taken) Object.assign(crate, { c: 3, r: 7 });
    data = { ...data, version: 5, placed, ...(story ? { story } : {}) };
  }
  // 버전 5 → 6: 엽서 숙제와 대회가 생김. 장부에 새 칸을 채움
  if (data.version === 5) {
    data = { ...data, version: 6, ledger: { ...emptyLedger(), ...(data.ledger ?? {}) }, postcard: null, contest: contestFor(Math.floor((data.elapsed ?? 0) / (SECONDS_PER_WEEK * WEEKS_PER_MONTH))), contests: [] };
  }
  if (data.version === 6) {
    // 6 → 7: 농장 등급 사다리. 지금까지 번 돈은 남아 있지 않아 0부터 셈. 땅은 처음 크기
    data = { ...data, version: 7, grade: 1, earned: 0, rows: 8 };
  }
  if (data.version === 7) {
    // 7 → 8: 메뉴 개발. 돼지는 아직 (4월이 지났으면 곧 이야기가 나옴)
    data = { ...data, version: 8, pig: false, menus: {}, menuLog: {} };
  }
  if (data.version === 8) {
    // 8 → 9: 목장 레벨. 짜 본 맛은 지금 동물들 맛과 이번 달 기록으로 채움
    const flavors = new Set<string>([...(data.ledger?.flavors ?? []), ...(data.animals ?? []).map((a: { flavor: string }) => a.flavor)]);
    data = { ...data, version: 9, level: 1, xp: 0, coinXp: 0, flavorsEver: [...flavors] };
  }
  if (data.version === 9) {
    // 9 → 10: 농장 꾸미기. 지금 놓여 있는 장식(벤치, 꽃밭)을 산 걸로 셈
    const bought = (data.placed ?? []).filter((p: { id: string }) => p.id === 'bench' || p.id === 'flower').length;
    data = { ...data, version: 10, decorEver: bought };
  }
  if (data.version === 10) {
    // 10 → 11: 납품 상자에 같은 맛을 많이 넣으면 값이 내려감. 이번 달 넣은 수는 0부터
    data = { ...data, version: 11, ledger: { ...(data.ledger ?? emptyLedger()), crateSold: {} } };
  }
  if (data.version !== SAVE_VERSION) throw new Error(`모르는 저장 버전: ${data.version}`);
  return { ...newGameState(), ...data } as GameState;
}
