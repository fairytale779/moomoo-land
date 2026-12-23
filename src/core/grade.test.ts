import { describe, expect, it } from 'vitest';
import { building, customer, grades } from './data';
import { barnCapacity, buildList, canPlace, charmMultAt, entranceOf, expandLand, fieldMultAt, lockedByGrade, placeBuilding, rowsOf, upgradeBuilding, visitBonus } from './farm';
import { checkGrade, needRows, nextGrade } from './grade';
import { serve } from './customers';
import { sellToCrate } from './rules';
import { loadGame } from './save';
import { SAVE_VERSION, makeAnimal, newGameState } from './state';

function rich() {
  const s = newGameState();
  s.coins = 100000;
  return s;
}

describe('농장 등급 사다리', () => {
  it('★2: 레벨 5 + 1,500코인 + 매점 + 맛 3가지', () => {
    const s = rich();
    s.level = 5;
    s.earned = 1500;
    s.flavorsEver = ['hay', 'strawberry'];
    expect(placeBuilding(s, 'stall', 0, 3)).not.toBeNull();
    expect(checkGrade(s)).toBeNull(); // 맛이 2가지뿐
    s.flavorsEver.push('choco');
    expect(checkGrade(s)?.grade).toBe(2);
    expect(checkGrade(s)).toBeNull();
  });
  it('★3: 레벨만 높아도 안 됨, 메뉴·하트·대회 성취가 필요', () => {
    const s = rich();
    s.grade = 2;
    s.level = 30;
    s.earned = 99999;
    s.flavorsEver = ['hay', 'strawberry', 'choco', 'banana'];
    expect(checkGrade(s)).toBeNull();
    s.menus = { strawbanana: 1, strawchoco: 1 };
    s.hearts = { kid: 10, granny: 5 };
    expect(checkGrade(s)).toBeNull(); // 대회가 없음
    s.contests.push({ month: 5, rank: 3, score: 10, entry: 'cow.hay' });
    expect(checkGrade(s)?.grade).toBe(3);
  });
  it('조건 막대: 목표를 넘지 않게 보임', () => {
    const s = rich();
    s.level = 9;
    s.earned = 5000;
    const rows = needRows(s, nextGrade(s)!.need);
    expect(rows.find((r) => r.label === '목장 레벨')).toMatchObject({ have: 5, want: 5, ok: true });
    expect(rows.find((r) => r.label === '지금까지 번 코인')).toMatchObject({ have: 1500, ok: true });
  });
  it('번 코인: 매점 판매, 납품 상자에서 쌓임 (쓴 돈은 안 빠짐)', () => {
    const s = rich();
    s.products['cow.hay'] = 2;
    sellToCrate(s, 'cow.hay', 1);
    const afterCrate = s.earned;
    s.products['cow.hay'] = 1;
    expect(afterCrate).toBeGreaterThan(0);
    serve(s, customer('kid'), 0);
    expect(s.earned).toBeGreaterThan(afterCrate);
    placeBuilding(s, 'bench', 5, 5);
    expect(s.earned).toBeGreaterThan(afterCrate);
  });
  it('등급이 모자라면 잠긴 시설', () => {
    const s = rich();
    expect(lockedByGrade(s, building('photozone'))).toBe(true);
    expect(placeBuilding(s, 'photozone', 0, 3)).toBeNull();
    s.grade = 3;
    expect(placeBuilding(s, 'photozone', 0, 3)).not.toBeNull();
    expect(buildList().some((b) => b.id === 'cafe')).toBe(true); // 목록에는 잠긴 채로 보임
  });
});

describe('등급으로 열리는 것', () => {
  it('★2 새 축사: 낡은 축사 자리에서 고쳐 5마리', () => {
    const s = rich();
    const old = s.placed.find((p) => p.id === 'barn')!;
    expect(upgradeBuilding(s, 'barn2')).toBeNull(); // ★1
    s.grade = 2;
    const coins = s.coins;
    const p = upgradeBuilding(s, 'barn2')!;
    expect(p.uid).toBe(old.uid);
    expect([p.c, p.r]).toEqual([old.c, old.r]);
    expect(barnCapacity(s)).toBe(5);
    expect(s.coins).toBe(coins - building('barn2').cost);
    expect(upgradeBuilding(s, 'barn2')).toBeNull(); // 두 번은 안 됨
  });
  it('★3 땅 넓히기: 위로 한 줄, 시설은 같이 내려가고 입구는 맨 아래', () => {
    const s = rich();
    const before = s.placed.map((p) => p.r);
    const L = grades.land;
    expect(expandLand(s, L.cost, L.addRows, L.maxRows)).toBe(true);
    expect(rowsOf(s)).toBe(9);
    expect(s.placed.map((p) => p.r)).toEqual(before.map((r) => r + 1));
    expect(entranceOf(s)[0].r).toBe(8);
    expect(canPlace(s, 'bench', 0, 0)).toBe(true);
    expect(expandLand(s, L.cost, L.addRows, L.maxRows)).toBe(false); // 화면에 들어가는 만큼만
  });
  it('풍차: 근처 밭 수확 2배, 포토존: 근처 가게 매력 2배', () => {
    const s = rich();
    s.grade = 5;
    const field = s.placed.find((p) => p.id === 'berryfield')!;
    expect(fieldMultAt(s, field)).toBe(1);
    expect(placeBuilding(s, 'windmill', 2, 2)).not.toBeNull();
    expect(fieldMultAt(s, field)).toBe(2);
    const stall = placeBuilding(s, 'stall', 0, 5)!;
    expect(charmMultAt(s, stall)).toBe(1);
    expect(placeBuilding(s, 'photozone', 1, 4)).not.toBeNull();
    expect(charmMultAt(s, stall)).toBe(2);
  });
  it('분수대: 손님이 더 자주, 더 많이', () => {
    const s = rich();
    expect(visitBonus(s)).toEqual({ factor: 1, extra: 0 });
    s.grade = 5;
    expect(placeBuilding(s, 'fountain', 0, 3)).not.toBeNull();
    expect(visitBonus(s).factor).toBeLessThan(1);
    expect(visitBonus(s).extra).toBeGreaterThan(0);
  });
  it('매력 배수는 만족도에 들어감', () => {
    const s = rich();
    const cow = makeAnimal(s, 'cow', '무무', '먹보');
    cow.onFarm = true;
    cow.stats.charm = 50;
    s.animals.push(cow);
    s.products['cow.hay'] = 2;
    const a = serve(s, customer('kid'), 0, 1, 1);
    const b = serve(s, customer('kid'), 0, 1, 2);
    expect(a.bought && b.bought && b.sat - a.sat).toBe(10);
  });
});

describe('저장 버전 6 → 7', () => {
  it('등급 1, 번 코인 0, 땅 8줄로 시작', () => {
    const s = newGameState();
    const old = { ...s, version: 6 } as Record<string, unknown>;
    delete old.grade;
    delete old.earned;
    delete old.rows;
    const m = new Map<string, string>([['moomooland.save', JSON.stringify(old)]]);
    const got = loadGame({ getItem: (k) => m.get(k) ?? null, setItem: () => {}, removeItem: () => {} });
    expect(got.version).toBe(SAVE_VERSION);
    expect([got.grade, got.earned, got.rows]).toEqual([1, 0, 8]);
    expect(got.level).toBe(1);
  });
});
