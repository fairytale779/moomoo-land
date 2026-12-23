// 화면 없이 1년을 돌려 보는 시뮬레이션 (BUILD_STEPS 6단계).
// src/core 규칙을 그대로 쓰고, '플레이어'는 아래 정해진 습관대로 움직임.
// 실행: npm run sim
import { SECONDS_PER_WEEK, WEEKS_PER_MONTH, MONTHS_PER_YEAR } from '../src/core/clock';
import { canEnter, enterContest, entryScore } from '../src/core/contest';
import { customerPool, serve } from '../src/core/customers';
import { animalKind, building, customer, snack, start } from '../src/core/data';
import { barnCapacity, canPlace, placeBuilding, upgradeBuilding, lockedByGrade, visitBonus } from '../src/core/farm';
import { checkGrade } from '../src/core/grade';
import { updatePostcard } from '../src/core/postcard';
import { addEarned } from '../src/core/level';
import { advance, collectField, cratePrice, feed, harvest, pet, sellToCrate } from '../src/core/rules';
import type { GameState } from '../src/core/state';
import { makeAnimal, newGameState } from '../src/core/state';
import { stepIndex } from '../src/core/story';

export interface Strategy {
  name: string;
  /** n번째(0부터) 젖소에게 먹일 맛 */
  flavorFor: (n: number) => string;
}

export interface Habits {
  /** 젖소를 살 때 남겨 둘 코인 */
  reserve: number;
  /** 이만큼 넘게 쌓인 우유는 납품 상자로 */
  crateOver: number;
  /** 코인이 이만큼 넘으면 한 달에 한 번 젖소마다 간식을 더 먹여 능력치를 올림 */
  boostAbove: number;
  /** 우유가 다 됐을 때 바로 짜는 비율 (사람은 늘 화면을 보지 않음). 1이면 바로 */
  attention: number;
  /** 축사를 몇 개까지 더 지을지 */
  maxBarns: number;
}

/** 시험해 볼 규칙 바꾸기 (게임에는 아직 없음) */
export interface Tweak {
  name: string;
  /** 납품 상자: 같은 맛을 한 달에 free개 넘게 넣으면 하나마다 step씩 값이 내려감 (min까지) */
  crateFade?: { free: number; step: number; min: number };
  /** 좋아하는 맛을 사면 값의 이만큼을 팁으로 더 냄 */
  likedTip?: number;
  /** 손님 오는 간격 배율 */
  visitMul?: number;
}

export const NO_TWEAK: Tweak = { name: '지금 그대로' };

export const DEFAULT_HABITS: Habits = { reserve: 60, crateOver: 6, boostAbove: 500, attention: 0.5, maxBarns: 2 };

export interface YearResult {
  earned: number;
  sales: number;
  crate: number;
  prize: number;
  tasks: number;
  coins: number;
  cows: number;
  hearts: number;
  ideas: number;
  workerMonth: number | null;
  contestRanks: number[];
  grade: number;
  level: number;
  customers: number;
  likedShare: number;
}

/** 같은 씨앗이면 같은 결과 */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 빈 자리를 찾아 지음 (길과 입구는 시뮬레이션에서 안 봄) */
function buildAnywhere(s: GameState, id: string): boolean {
  const rows = s.rows ?? 8;
  for (let r = 0; r < rows - 2; r++) for (let c = 0; c < 6; c++) if (canPlace(s, id, c, r) && placeBuilding(s, id, c, r)) return true;
  return false;
}

export function simulateYear(strategy: Strategy, seed = 1, habits: Habits = DEFAULT_HABITS, tweak: Tweak = NO_TWEAK): YearResult {
  const rand = rng(seed);
  const s = newGameState();
  s.hero = 'boy';
  s.story.step = stepIndex('free'); // 이야기는 끝났다고 봄 (엽서, 대회가 돌아감)
  const cowPrice = animalKind('cow').price;
  const total = { sales: 0, crate: 0, prize: 0, tasks: 0, customers: 0, liked: 0 };
  let workerMonth: number | null = null;
  let barns = 0;
  const boosted = new Set<string>();
  const crateMonth: Record<string, number> = {};
  let crateMonthNo = -1;
  /** 납품 상자 (crateFade가 있으면 같은 맛이 많을수록 값이 내려감) */
  const toCrate = (key: string) => {
    if (!tweak.crateFade) return sellToCrate(s, key);
    const m = Math.floor(s.elapsed / (SECONDS_PER_WEEK * WEEKS_PER_MONTH));
    if (m !== crateMonthNo) {
      crateMonthNo = m;
      for (const k of Object.keys(crateMonth)) delete crateMonth[k];
    }
    const [kind, fl] = key.split('.');
    const unit = cratePrice(kind, fl, 0);
    const { free, step, min } = tweak.crateFade;
    let coins = 0;
    for (let i = 0; i < (s.products[key] ?? 0); i++) {
      const sold = crateMonth[key] ?? 0;
      coins += Math.round(unit * Math.max(min, 1 - Math.max(0, sold - free + 1) * step));
      crateMonth[key] = sold + 1;
    }
    delete s.products[key];
    s.coins += coins;
    s.ledger.crate += coins;
    addEarned(s, coins);
    return coins;
  };

  const buyCow = () => {
    const flavor = strategy.flavorFor(s.animals.length);
    const cost = cowPrice + snack(flavor).cost;
    const keep = s.animals.length === 0 ? 0 : habits.reserve;
    if (s.animals.length >= barnCapacity(s) || s.coins < cost + keep) return false;
    s.coins -= cost;
    const a = makeAnimal(s, 'cow', `소${s.animals.length + 1}`, '먹보');
    a.onFarm = true;
    s.animals.push(a);
    if (snack(flavor).cost > 0) s.snacks[flavor] = (s.snacks[flavor] ?? 0) + 1;
    feed(s, a, flavor);
    return true;
  };

  const tally = () => {
    if (!s.report) return;
    total.sales += s.report.sales;
    total.crate += s.report.crate;
    s.report = null;
  };

  const yearSeconds = SECONDS_PER_WEEK * WEEKS_PER_MONTH * MONTHS_PER_YEAR;
  let spawnT = 0;
  for (let t = 0; t < yearSeconds; t++) {
    advance(s, 1);
    tally();
    // 우유 짜기, 밭 따기
    for (const a of s.animals) if (a.ready && rand() < habits.attention) harvest(s, a);
    for (const f of s.placed) if (f.ready) collectField(s, f.uid);
    // 손님 (매점이 있으면). 기다림은 없다고 봄
    const vb = visitBonus(s);
    spawnT += 1;
    if (spawnT >= start.customerEverySeconds * vb.factor * (tweak.visitMul ?? 1)) {
      spawnT = 0;
      if (s.placed.some((p) => building(p.id).sells)) {
        const pool = customerPool(s);
        const who = pool[Math.floor(rand() * pool.length)];
        if (who.id === 'worker' && workerMonth === null) workerMonth = Math.floor(s.elapsed / (SECONDS_PER_WEEK * WEEKS_PER_MONTH)) + 1;
        const r = serve(s, who, 0);
        if (r.bought) {
          total.customers++;
          if (r.liked) {
            total.liked++;
            if (tweak.likedTip) {
              const tip = Math.round(r.price * tweak.likedTip);
              s.coins += tip;
              s.ledger.sales += tip;
              addEarned(s, tip);
            }
          }
        }
      }
    }
    // 엽서 숙제 상
    const coinsBefore = s.coins;
    updatePostcard(s);
    total.tasks += s.coins - coinsBefore;
    // 1주에 한 번 하는 일
    if (t % SECONDS_PER_WEEK !== 0) continue;
    for (const a of s.animals) pet(a);
    // 이야기 순서대로: 첫 젖소 → 우유가 쌓이면 매점 → 그 뒤로 젖소를 늘림
    if (s.animals.length === 0) buyCow();
    if (!s.placed.some((p) => p.id === 'stall') && s.coins >= building('stall').cost + habits.reserve) buildAnywhere(s, 'stall');
    if (s.placed.some((p) => p.id === 'stall')) while (buyCow());
    // 축사 고치기 / 더 짓기
    if (s.animals.length >= barnCapacity(s)) {
      const b2 = building('barn2');
      if (!lockedByGrade(s, b2) && s.placed.some((p) => p.id === 'barn') && s.coins >= b2.cost + cowPrice + habits.reserve) upgradeBuilding(s, 'barn2');
      else if (barns < habits.maxBarns && s.coins >= building('barn').cost + cowPrice + habits.reserve && buildAnywhere(s, 'barn')) barns++;
    }
    // 능력치 올리기: 한 달에 한 번, 코인이 넉넉하면
    const month = Math.floor(s.elapsed / (SECONDS_PER_WEEK * WEEKS_PER_MONTH));
    for (const a of s.animals) {
      const k = `${a.uid}:${month}`;
      const sn = snack(a.flavor);
      if (boosted.has(k) || s.coins < habits.boostAbove + sn.cost) continue;
      s.coins -= sn.cost;
      if (sn.cost > 0) s.snacks[a.flavor] = (s.snacks[a.flavor] ?? 0) + 1;
      feed(s, a, a.flavor);
      boosted.add(k);
    }
    // 많이 쌓인 우유는 납품 상자로
    for (const [key, n] of Object.entries(s.products)) if (n > habits.crateOver) toCrate(key);
    // 대회: 점수가 가장 높은 걸 냄
    if (s.contest && !s.contest.entered) {
      const keys = Object.keys(s.products).filter((k) => canEnter(s, k));
      const best = keys.sort((a, b) => entryScore(s, b, s.contest!.month).score - entryScore(s, a, s.contest!.month).score)[0];
      if (best) {
        const coins = s.coins;
        enterContest(s, best);
        total.prize += s.coins - coins;
      }
    }
    while (checkGrade(s));
  }
  total.sales += s.ledger.sales;
  total.crate += s.ledger.crate;
  return {
    earned: s.earned,
    sales: total.sales,
    crate: total.crate,
    prize: total.prize,
    tasks: total.tasks,
    coins: s.coins,
    cows: s.animals.length,
    hearts: Object.values(s.hearts).reduce((a, n) => a + n, 0),
    ideas: s.ideas,
    workerMonth,
    contestRanks: s.contests.map((c) => c.rank),
    grade: s.grade,
    level: s.level,
    customers: total.customers,
    likedShare: total.customers ? total.liked / total.customers : 0,
  };
}

/** 여러 번 돌려 평균 */
export function average(strategy: Strategy, runs = 30, habits: Habits = DEFAULT_HABITS, tweak: Tweak = NO_TWEAK) {
  const rs = Array.from({ length: runs }, (_, i) => simulateYear(strategy, i + 1, habits, tweak));
  const avg = (f: (r: YearResult) => number) => rs.reduce((a, r) => a + f(r), 0) / rs.length;
  const worker = rs.filter((r) => r.workerMonth !== null);
  return {
    name: strategy.name,
    earned: avg((r) => r.earned),
    sales: avg((r) => r.sales),
    crate: avg((r) => r.crate),
    prize: avg((r) => r.prize),
    tasks: avg((r) => r.tasks),
    coins: avg((r) => r.coins),
    cows: avg((r) => r.cows),
    hearts: avg((r) => r.hearts),
    wins: avg((r) => r.contestRanks.filter((x) => x === 1).length),
    grade: avg((r) => r.grade),
    level: avg((r) => r.level),
    likedShare: avg((r) => r.likedShare),
    workerMonth: worker.length ? worker.reduce((a, r) => a + r.workerMonth!, 0) / worker.length : null,
    workerShare: worker.length / rs.length,
  };
}

export const ALL_FLAVORS = ['strawberry', 'banana', 'choco', 'mint', 'blueberry'];

export function strategies(): Strategy[] {
  const one = ALL_FLAVORS.map((f) => ({ name: `한 가지: ${snack(f).name}`, flavorFor: () => f }));
  const mix = (name: string, list: string[]) => ({ name, flavorFor: (n: number) => list[n % list.length] });
  return [
    ...one,
    mix('골고루 5색', ['strawberry', 'choco', 'mint', 'banana', 'blueberry']),
    // 손님 셋의 취향을 하나씩 (꼬마 딸기, 할머니 초코, 직장인 블루베리)
    mix('손님 맞춤 3색', ['strawberry', 'choco', 'blueberry']),
  ];
}

export const customerNames = () => ['kid', 'granny', 'worker'].map((id) => customer(id).name);

/** 시험해 볼 규칙들 */
export const TWEAKS: Tweak[] = [
  NO_TWEAK,
  { name: 'A. 납품 상자: 같은 맛 한 달 6개부터 하나마다 -10% (최저 30%)', crateFade: { free: 6, step: 0.1, min: 0.3 } },
  { name: 'B. 좋아하는 맛이면 팁 +30%', likedTip: 0.3 },
  { name: 'A + B', crateFade: { free: 6, step: 0.1, min: 0.3 }, likedTip: 0.3 },
  { name: 'A + B + 손님 1.5배 자주', crateFade: { free: 6, step: 0.1, min: 0.3 }, likedTip: 0.3, visitMul: 2 / 3 },
];
