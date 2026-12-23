import { describe, expect, it } from 'vitest';
import { customer, recipe, recipes } from './data';
import { choose, menuPrice, serve, stallPrice } from './customers';
import { judge, pairKey, starUp, tryMenu } from './menu';
import { building } from './data';
import { hasLab, hiddenInBuildList, placeBuilding } from './farm';

describe('연구실 (GAME_SPEC 6-3)', () => {
  it('꿀꿀 인턴이 온 뒤에만 짓기에 나오고, 하나만 지어짐', () => {
    const s = newGameState();
    s.coins = 5000;
    const lab = building('lab');
    expect(hiddenInBuildList(s, lab)).toBe(true);
    expect(placeBuilding(s, 'lab', 0, 3)).toBeNull();
    s.pig = true;
    expect(hiddenInBuildList(s, lab)).toBe(false);
    expect(hasLab(s)).toBe(false);
    expect(placeBuilding(s, 'lab', 0, 3)).not.toBeNull();
    expect(hasLab(s)).toBe(true);
    expect(hiddenInBuildList(s, lab)).toBe(true);
    expect(placeBuilding(s, 'lab', 4, 3)).toBeNull();
  });
});
import { productName } from './rules';
import { loadGame } from './save';
import { SAVE_VERSION, newGameState } from './state';

function lab() {
  const s = newGameState();
  s.pig = true;
  s.ideas = 30;
  s.products = { 'cow.strawberry': 3, 'cow.banana': 3, 'cow.mint': 2, 'cow.hay': 2 };
  return s;
}

describe('메뉴 개발: 돼지 시식 (GAME_SPEC 6-3)', () => {
  it('반짝임: 맞는 조합이면 새 메뉴 ★1, 아이디어와 재료가 빠짐', () => {
    const s = lab();
    const r = tryMenu(s, 'cow.banana', 'cow.strawberry');
    expect(r.kind).toBe('success');
    expect(s.menus.strawbanana).toBe(1);
    expect(s.ideas).toBe(30 - recipes.tryIdeas);
    expect(s.products['cow.strawberry']).toBe(2);
    expect(s.products['cow.banana']).toBe(2);
  });
  it('기절: 실패 조합은 기록에 남고 다시 못 고름', () => {
    const s = lab();
    expect(tryMenu(s, 'cow.mint', 'cow.banana').kind).toBe('faint');
    expect(s.menuLog[pairKey('mint', 'banana')]).toBe('faint');
    expect(tryMenu(s, 'cow.banana', 'cow.mint')).toEqual({ kind: 'blocked', reason: 'tried' });
    expect(s.products['cow.mint']).toBe(1); // 두 번 낭비하지 않음
  });
  it('갸우뚱: 힌트를 줌', () => {
    const s = lab();
    const t = judge(s, 'hay', 'banana');
    expect(t.kind).toBe('hmm');
    if (t.kind === 'hmm') expect(t.hint).toBe(recipes.hints.find((h) => h.has === 'hay')!.line);
    // 정해 둔 힌트가 없으면: 못 찾은 메뉴 재료를 짚어 줌
    const u = judge(s, 'banana', 'banana');
    expect(u.kind).toBe('hmm');
    if (u.kind === 'hmm') expect(u.hint).toContain('바나나');
  });
  it('막힘: 아이디어 모자람, 같은 우유, 이미 만든 메뉴', () => {
    const s = lab();
    expect(tryMenu(s, 'cow.mint', 'cow.mint')).toMatchObject({ reason: 'same' });
    tryMenu(s, 'cow.strawberry', 'cow.banana');
    expect(tryMenu(s, 'cow.strawberry', 'cow.banana')).toMatchObject({ reason: 'known' });
    s.ideas = 1;
    expect(tryMenu(s, 'cow.hay', 'cow.mint')).toMatchObject({ reason: 'ideas' });
  });
  it('같은 메뉴를 다시 연구하면 별이 오름, 최대 5', () => {
    const s = lab();
    s.ideas = 100;
    s.products = { 'cow.strawberry': 9, 'cow.banana': 9 };
    tryMenu(s, 'cow.strawberry', 'cow.banana');
    for (let i = 0; i < 4; i++) expect(starUp(s, 'strawbanana')).toBe('ok');
    expect(s.menus.strawbanana).toBe(5);
    expect(starUp(s, 'strawbanana')).toBe('max');
  });
});

describe('메뉴 팔기', () => {
  it('메뉴 값 = 두 재료 값 합 × (1.2 + 별 × 0.15)', () => {
    const s = lab();
    s.menus.strawbanana = 1;
    const sum = stallPrice(s, 'cow.strawberry') + stallPrice(s, 'cow.banana');
    expect(menuPrice(s, 'strawbanana')).toBe(Math.round(sum * 1.35));
    s.menus.strawbanana = 5;
    expect(menuPrice(s, 'strawbanana')).toBe(Math.round(sum * 1.95));
  });
  it('손님은 좋아하는 맛이 든 메뉴를 고르고, 재료 두 개가 빠짐', () => {
    const s = lab();
    s.menus.strawbanana = 1;
    const kid = customer('kid'); // 딸기·바나나 좋아함, 예산 40
    const c = choose(s, kid);
    expect('key' in c && c.key).toBe('menu.strawbanana');
    const r = serve(s, kid, 0);
    expect(r.bought && r.price).toBe(menuPrice(s, 'strawbanana'));
    expect(s.products['cow.strawberry']).toBe(2);
    expect(s.products['cow.banana']).toBe(2);
    expect(productName('menu.strawbanana')).toBe(recipe('strawbanana').name);
  });
  it('재료가 하나라도 없으면 메뉴는 못 팖', () => {
    const s = lab();
    s.menus.strawbanana = 1;
    delete s.products['cow.banana'];
    const c = choose(s, customer('kid'));
    expect('key' in c && c.key).toBe('cow.strawberry');
  });
});

describe('저장 버전 7 → 8', () => {
  it('돼지 없음, 메뉴 빈 채로', () => {
    const old = { ...newGameState(), version: 7 } as Record<string, unknown>;
    delete old.pig;
    delete old.menus;
    delete old.menuLog;
    const m = new Map<string, string>([['moomooland.save', JSON.stringify(old)]]);
    const got = loadGame({ getItem: (k) => m.get(k) ?? null, setItem: () => {}, removeItem: () => {} });
    expect(got.version).toBe(SAVE_VERSION);
    expect([got.pig, got.menus, got.menuLog]).toEqual([false, {}, {}]);
  });
});
