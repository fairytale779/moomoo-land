// data/*.json을 읽어 타입을 붙인다. 숫자와 이름은 여기서만 들어온다.
import animalsRaw from '../../data/animals.json';
import buildingsRaw from '../../data/buildings.json';
import customersRaw from '../../data/customers.json';
import heroesRaw from '../../data/heroes.json';
import snacksRaw from '../../data/snacks.json';
import startRaw from '../../data/start.json';
import storyRaw from '../../data/story.json';
import postcardsRaw from '../../data/postcards.json';
import contestsRaw from '../../data/contests.json';
import gradesRaw from '../../data/grades.json';
import recipesRaw from '../../data/recipes.json';
import levelsRaw from '../../data/levels.json';
import decorRaw from '../../data/decor.json';

export type StatKey = 'taste' | 'yield' | 'charm' | 'mood';

export interface Snack {
  id: string;
  name: string;
  productName?: string;
  cost: number;
  priceMult: number;
  patch: string;
  body: string;
  icon: string | null;
  stats: Partial<Record<StatKey, number>>;
  available: number;
}

export interface AnimalKind {
  id: string;
  name: string;
  price: number;
  basePrice: number;
  harvestSeconds: number;
  product: string;
  sprite: string | null;
  available: number;
}

export interface Building {
  id: string;
  name: string;
  w: number;
  h: number;
  cost: number;
  effect: string;
  capacity?: number;
  grows?: string;
  amount?: number;
  available: number;
  /** 그림 이름 (assets/sprites) */
  sprite?: string;
  /** 농장 위 이름표. 없으면 name */
  label?: string;
  /** false면 짓기 목록에 안 나옴 */
  buildable?: boolean;
  /** false면 없앨 수 없음 (옮기기만) */
  removable?: boolean;
  /** 벤치: 근처(range칸) 매점에서 기다림 불만에 곱함 */
  waitFactor?: number;
  range?: number;
  /** 꽃밭: 동물 기분이 1주마다 이만큼 덜 줄어듦 */
  moodPerWeek?: number;
  /** 이 농장 등급부터 지을 수 있음 */
  grade?: number;
  /** 'pig'면 꿀꿀 인턴이 온 뒤에 짓기 목록에 나옴 */
  needs?: 'pig';
  /** 농장에 하나만 */
  once?: boolean;
  /** 연구실: 있어야 메뉴 개발이 열림 */
  lab?: boolean;
  /** 꾸미기 칸에 나오는 장식 */
  decor?: boolean;
  /** 납품 상자: 같은 우유를 한 달에 free개 넘게 넣으면 하나마다 step씩 값이 내려감 (min까지). docs/BALANCE.md A안 */
  fade?: { free: number; step: number; min: number };
  /** 이 시설을 고쳐서 만듦 (새 축사 ← 축사). 놓지 않고 그 자리에서 바뀜 */
  upgradeOf?: string;
  /** 창고 우유를 파는 가게 (매점, 카페). 손님이 길로 찾아옴 */
  sells?: boolean;
  /** 한 번에 응대하는 손님 수 */
  serveAtOnce?: number;
  /** 풍차: 근처(range칸) 밭 수확 배수 */
  fieldMult?: number;
  /** 포토존: 근처(range칸) 가게 손님 만족에 매력이 몇 배로 들어가는지 */
  charmMult?: number;
  /** 분수대: 손님 오는 간격에 곱함, 한 번에 더 오는 손님 수 */
  visitFactor?: number;
  extraGuests?: number;
}

export interface Customer {
  id: string;
  name: string;
  likes: string[];
  budget: number;
  line: string;
  available: number;
  /** 그림 이름 앞부분 (kid → kid_front.png, kid_side.png) */
  sprite: string;
  /** 오려면 필요한 하트 수 (손님 id → 하트) */
  needs?: Record<string, number>;
}

export interface StoryLine {
  who: string;
  text: string;
  /** 함께 보여줄 그림 (assets/story/이름.png) */
  pic?: string;
}

export interface StoryStep {
  id: string;
  goal: string;
  lines: StoryLine[];
  scene?: string;
  give?: Record<string, number>;
  /** 화살표로 가리킬 곳. '장소' 또는 '장소:대상' */
  target?: string;
  until: string;
}

/** 지금 만드는 버전. 이 값 이하의 available만 게임에 나온다. */
export const CURRENT_VERSION = 1;

export const snacks = snacksRaw as Snack[];
export const animals = animalsRaw as AnimalKind[];
export const buildings = buildingsRaw as Building[];
export const customers = customersRaw as Customer[];
/** 고를 수 있는 주인공. sprite는 그림 이름 앞부분 (hero_front_0.png 처럼) */
export interface Hero {
  id: string;
  name: string;
  sprite: string;
  color: string;
}
export const heroes = heroesRaw as Hero[];
export const hero = (id: string) => heroes.find((h) => h.id === id) ?? heroes[0];
export interface Start {
  coins: number;
  customerEverySeconds: number;
  maxCustomers: number;
  serveSeconds: number;
  /** 창고에 우유가 이만큼 쌓이면 매점을 차리자는 이야기가 나옴 */
  plentyMilk: number;
  /** 손님이 좋아하는 맛을 사면 값의 이만큼을 팁으로 더 냄 */
  likedTip?: number;
  layout: { id: string; c: number; r: number }[];
}
export const start = startRaw as Start;

/** 할아버지 엽서 숙제 (data/postcards.json) */
export type TaskType = 'flavors' | 'customers' | 'earn' | 'hearts' | 'feeds' | 'builds' | 'milked';
export interface TaskDef {
  text: string;
  type: TaskType;
  n: number;
  plus: number;
  max?: number;
}
export const postcards = postcardsRaw as {
  rewardCoins: number;
  bonus: { coins: number; snacks: string[] };
  tasks: Record<string, TaskDef>;
  plan: string[][];
};

/** 농장 등급 (data/grades.json) */
export interface GradeNeed {
  level?: number;
  earned?: number;
  has?: string;
  flavors?: number;
  hearts?: number;
  menus?: number;
  menuStar?: number;
  cows?: number;
  contestTop?: number;
  contestWins?: number;
}
export interface Grade {
  grade: number;
  name: string;
  need: GradeNeed;
  unlocks: string[];
  text?: string;
}
export const grades = gradesRaw as {
  grades: Grade[];
  land: { grade: number; cost: number; addRows: number; maxRows: number; name: string; effect: string };
};

/** 계절 우유 대회 (data/contests.json) */
export interface Season {
  name: string;
  theme: string;
  likes: string[];
}
export const contests = contestsRaw as {
  firstMonth: number;
  milkScore: number;
  themeBonus: number;
  /** 메뉴를 내면 더하는 점수, 메뉴 별 하나당 점수 */
  menuBonus: number;
  starScore: number;
  seasons: Record<string, Season>;
  rivals: { name: string; base: number; grow: number }[];
  prizes: number[];
};
export interface StoryEvent {
  id: string;
  /** 이 달(0부터)이 되면, 이야기가 끝난 뒤에 나옴 */
  month: number;
  lines: StoryLine[];
}
export const story = storyRaw as { steps: StoryStep[]; events: StoryEvent[] };

export const isOpen = (x: { available: number }) => x.available <= CURRENT_VERSION;

export function snack(id: string): Snack {
  const s = snacks.find((x) => x.id === id);
  if (!s) throw new Error(`없는 간식: ${id}`);
  return s;
}

export function animalKind(id: string): AnimalKind {
  const a = animals.find((x) => x.id === id);
  if (!a) throw new Error(`없는 동물: ${id}`);
  return a;
}

export function building(id: string): Building {
  const b = buildings.find((x) => x.id === id);
  if (!b) throw new Error(`없는 시설: ${id}`);
  return b;
}

export function customer(id: string): Customer {
  const c = customers.find((x) => x.id === id);
  if (!c) throw new Error(`없는 손님: ${id}`);
  return c;
}

/** 기본 간식(돈 안 드는 간식). 건초. */
export const FREE_SNACK = snacks.find((s) => s.cost === 0)!.id;

/** 메뉴 개발 (data/recipes.json) */
export interface Recipe {
  id: string;
  name: string;
  a: string;
  b: string;
  ideaCost: number;
  reaction: string;
  available: number;
}
export const recipes = recipesRaw as {
  success: Recipe[];
  hints: { has: string; line: string }[];
  faint: string[][];
  tryIdeas: number;
  maxStars: number;
  priceBase: number;
  priceStar: number;
  halfHint: string;
  plainHint: string;
};
export function recipe(id: string): Recipe {
  const r = recipes.success.find((x) => x.id === id);
  if (!r) throw new Error(`메뉴 없음: ${id}`);
  return r;
}

/** 농장 꾸미기 손님 말 (data/decor.json) */
export const decor = decorRaw as { chance: number; lines: string[] };

/** 목장 레벨 (data/levels.json) */
export const levels = levelsRaw as {
  xp: { perWeek: number; coinsPerXp: number; milk: number; heart: number; newMenu: number; task: number };
  need: { base: number; step: number };
  maxLevel: number;
  rewards: { ideas: { base: number; perLevels: number }; snack: { amount: number; snacks: string[] }; coins: { perLevel: number } };
};
