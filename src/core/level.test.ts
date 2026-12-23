import { describe, expect, it } from 'vitest';
import { SECONDS_PER_WEEK } from './clock';
import { customer, levels } from './data';
import { serve } from './customers';
import { addEarned, gainXp, rewardFor, xpToNext } from './level';
import { advance, harvest } from './rules';
import { loadGame } from './save';
import { SAVE_VERSION, makeAnimal, newGameState } from './state';

describe('목장 레벨 (경험치)', () => {
  it('다음 레벨까지 필요한 양은 점점 늘어남', () => {
    expect(xpToNext(1)).toBe(levels.need.base);
    expect(xpToNext(5)).toBeGreaterThan(xpToNext(4));
  });
  it('시간이 지나면 1주마다 경험치', () => {
    const s = newGameState();
    advance(s, SECONDS_PER_WEEK * 2 + 1);
    expect(s.xp).toBe(levels.xp.perWeek * 2);
  });
  it('번 코인 5마다 1, 남은 코인은 다음에 이어서', () => {
    const s = newGameState();
    addEarned(s, 12);
    expect(s.xp).toBe(2);
    addEarned(s, 3);
    expect(s.xp).toBe(3);
    expect(s.earned).toBe(15);
  });
  it('우유 짜기, 하트도 경험치', () => {
    const s = newGameState();
    const cow = makeAnimal(s, 'cow', '무무', '먹보');
    cow.onFarm = true;
    cow.stats.charm = 100;
    s.animals.push(cow);
    cow.ready = true;
    harvest(s, cow);
    expect(s.xp).toBe(levels.xp.milk);
    expect(s.flavorsEver).toEqual(['hay']);
    s.products['cow.strawberry'] = 1;
    const before = s.xp;
    const r = serve(s, customer('kid'), 0);
    expect(r.bought && r.heart).toBe(true);
    expect(s.xp).toBe(before + levels.xp.heart + Math.floor((r.bought ? r.price + r.tip : 0) / levels.xp.coinsPerXp));
  });
  it('레벨이 오르면 선물 (아이디어 → 간식 → 코인)', () => {
    const s = newGameState();
    const ideas = s.ideas;
    const coins = s.coins;
    const ups = gainXp(s, xpToNext(1) + xpToNext(2) + xpToNext(3));
    expect(ups).toEqual([2, 3, 4]);
    expect(s.level).toBe(4);
    expect(s.xp).toBe(0);
    expect(s.ideas).toBe(ideas + (rewardFor(2) as { ideas: number }).ideas);
    const sn = rewardFor(3) as { snack: string; amount: number };
    expect(s.snacks[sn.snack]).toBe(sn.amount);
    expect(s.coins).toBe(coins + (rewardFor(4) as { coins: number }).coins);
  });
});

describe('저장 버전 8 → 9', () => {
  it('레벨 1, 짜 본 맛은 지금 동물 맛으로', () => {
    const st = newGameState();
    const cow = makeAnimal(st, 'cow', '무무', '먹보');
    cow.flavor = 'choco';
    st.animals.push(cow);
    const old = { ...st, version: 8 } as Record<string, unknown>;
    delete old.level;
    delete old.xp;
    delete old.flavorsEver;
    const m = new Map<string, string>([['moomooland.save', JSON.stringify(old)]]);
    const got = loadGame({ getItem: (k) => m.get(k) ?? null, setItem: () => {}, removeItem: () => {} });
    expect(got.version).toBe(SAVE_VERSION);
    expect([got.level, got.xp]).toEqual([1, 0]);
    expect(got.flavorsEver).toEqual(['choco']);
  });
});
