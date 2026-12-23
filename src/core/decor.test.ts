import { describe, expect, it } from 'vitest';
import { buildings, decor } from './data';
import { decorLine, placeBuilding } from './farm';
import { loadGame } from './save';
import { SAVE_VERSION, newGameState } from './state';

describe('농장 꾸미기', () => {
  it('꾸미기 칸에 장식이 있고, 장식엔 효과 숫자가 없음 (벤치, 꽃밭 빼고)', () => {
    const items = buildings.filter((b) => b.decor && b.available === 1);
    expect(items.length).toBeGreaterThanOrEqual(10);
    for (const b of items.filter((x) => x.id !== 'bench' && x.id !== 'flower')) {
      expect(b.waitFactor ?? b.moodPerWeek ?? b.charmMult ?? b.fieldMult).toBeUndefined();
    }
  });
  it('장식을 사기 전엔 손님 칭찬이 없고, 사면 가끔 함', () => {
    const s = newGameState();
    s.coins = 1000;
    expect(decorLine(s, 0, 0)).toBeNull();
    expect(placeBuilding(s, 'tree', 0, 3)).not.toBeNull();
    expect(s.decorEver).toBe(1);
    expect(decorLine(s, 0, 0)).toBe(decor.lines[0]);
    expect(decorLine(s, 0, 0.999)).toBe(decor.lines[decor.lines.length - 1]);
    // 확률보다 크면 말 안 함
    expect(decorLine(s, decor.chance, 0)).toBeNull();
    // 길은 장식이 아님
    placeBuilding(s, 'path', 1, 3);
    expect(s.decorEver).toBe(1);
  });
  it('저장 버전 9 → 10: 놓인 벤치와 꽃밭을 산 걸로 셈', () => {
    const old = { ...newGameState(), version: 9 } as Record<string, unknown>;
    delete old.decorEver;
    old.placed = [
      { uid: 'a', id: 'bench', c: 0, r: 3 },
      { uid: 'b', id: 'flower', c: 1, r: 3 },
      { uid: 'c', id: 'stall', c: 3, r: 3 },
    ];
    const m = new Map<string, string>([['moomooland.save', JSON.stringify(old)]]);
    const g = loadGame({ getItem: (k: string) => m.get(k) ?? null, setItem: () => {}, removeItem: () => {} } as unknown as Storage);
    expect(g.version).toBe(SAVE_VERSION);
    expect(g.decorEver).toBe(2);
  });
});

describe('저장 버전 10 → 11', () => {
  it('이번 달 납품 상자 기록이 0부터 시작', () => {
    const old = { ...newGameState(), version: 10 } as Record<string, unknown>;
    const ledger = { ...(old.ledger as Record<string, unknown>) };
    delete ledger.crateSold;
    old.ledger = ledger;
    const m = new Map<string, string>([['moomooland.save', JSON.stringify(old)]]);
    const g = loadGame({ getItem: (k: string) => m.get(k) ?? null, setItem: () => {}, removeItem: () => {} } as unknown as Storage);
    expect(g.version).toBe(SAVE_VERSION);
    expect(g.ledger.crateSold).toEqual({});
  });
});
