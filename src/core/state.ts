import type { StatKey } from './data';
import { FREE_SNACK, building, start } from './data';

export const SAVE_VERSION = 11;

export type Place = 'farm' | 'town' | 'shop';

export interface Animal {
  uid: string;
  kind: string; // animals.json id
  name: string;
  personality: string;
  stats: Record<StatKey, number>;
  flavor: string; // 마지막으로 먹은 간식 id. 색과 상품을 정함
  harvest: number; // 지금까지 쌓인 수확 진행(초)
  ready: boolean; // 수확할 게 있음
  petCooldown: number; // 다시 쓰다듬을 수 있을 때까지(게임 초)
  onFarm: boolean; // false면 아직 주인공을 따라오는 중
}

/** 농장에 놓인 시설. c, r은 왼쪽 위 칸 */
export interface Placed {
  uid: string;
  id: string; // buildings.json id
  c: number;
  r: number;
  growth?: number; // 밭: 0~1, 1달에 1이 됨
  ready?: boolean; // 밭: 딸 게 있음
}

/** 이번 달 장부 (월말 정산표) */
export interface Ledger {
  sales: number; // 매점 매출
  crate: number; // 납품 상자
  spent: number; // 간식, 동물, 시설에 쓴 돈
  customers: number; // 산 손님 수
  hearts: number;
  prize: number; // 대회 상금
  milked: number; // 짠 우유 수
  flavors: string[]; // 이번 달 짠 우유 맛 (겹치지 않게)
  feeds: number; // 간식 먹인 횟수
  builds: number; // 지은 시설 (길 빼고)
  crateSold?: Record<string, number>; // 이번 달 납품 상자에 넣은 우유 수 (맛별)
  /** 엽서 숙제 결과 (정산표에 보여줌) */
  tasksDone?: number;
  tasksTotal?: number;
}
export const emptyLedger = (): Ledger => ({ sales: 0, crate: 0, spent: 0, customers: 0, hearts: 0, prize: 0, milked: 0, flavors: [], feeds: 0, builds: 0, crateSold: {} });

/** 이번 달 할아버지 엽서 숙제 */
export interface Postcard {
  month: number; // 몇 번째 달 (0부터)
  index: number; // 몇 번째 엽서 (0부터)
  tasks: { id: string; n: number; done: boolean }[];
  bonus: boolean; // 셋 다 끝내서 보너스를 받았는지
  seen: boolean; // 받았다는 창을 봤는지
}

/** 이번 달 대회 (대회 달에만) */
export interface ContestNow {
  month: number;
  entered: boolean;
  seen: boolean; // 대회가 열렸다는 창을 봤는지
}

export interface ContestResult {
  month: number;
  rank: number; // 1부터
  score: number;
  entry: string; // 낸 상품 키
}

/** 지난달 정산표 (보여주면 null) */
export interface Report extends Ledger {
  month: number; // 몇 번째 달인지 (0부터)
}

export interface GameState {
  version: number;
  hero: string; // heroes.json id. 빈 값이면 아직 안 고름 (새 게임)
  elapsed: number; // 게임 시간(초). clock과 같이 저장
  coins: number;
  place: Place;
  townX: number; // 마을 거리에서 주인공 위치
  visited: string[]; // 가본 곳 (지도에서 바로 이동)
  animals: Animal[];
  snacks: Record<string, number>; // 가진 간식 개수 (건초는 무한이라 안 셈)
  products: Record<string, number>; // 'cow.strawberry' 같은 키 → 개수
  placed: Placed[];
  ideas: number; // 아이디어 (메뉴 개발에 씀)
  hearts: Record<string, number>; // 손님 종류별로 모은 하트
  ledger: Ledger;
  report: Report | null;
  story: { step: number; linesShown: boolean };
  nextUid: number;
  postcard: Postcard | null;
  contest: ContestNow | null;
  contests: ContestResult[]; // 지난 대회 기록
  grade: number; // 농장 등급 (1부터, data/grades.json)
  earned: number; // 지금까지 번 코인 (매점 + 납품 + 상금). 등급 조건
  rows: number; // 농장 세로 칸 수 (땅 넓히기로 늘어남)
  pig: boolean; // 꿀꿀 인턴을 채용했는지 (메뉴 개발이 열림)
  menus: Record<string, number>; // 만든 메뉴 id → 별 (1~5)
  menuLog: Record<string, 'hmm' | 'faint'>; // 실패한 조합 ('choco+mint' 처럼 이름순) → 결과
  level: number; // 목장 레벨 (1부터)
  xp: number; // 이번 레벨에서 모은 경험치
  coinXp: number; // 경험치로 아직 안 바꾼 번 코인 (coinsPerXp마다 1)
  flavorsEver: string[]; // 지금까지 짜 본 맛 (등급 조건)
  decorEver: number; // 지금까지 산 장식 수 (하나라도 있으면 손님이 꾸민 걸 알아봄)
}

export function newGameState(): GameState {
  return {
    version: SAVE_VERSION,
    hero: '',
    elapsed: 0,
    coins: start.coins,
    place: 'farm',
    townX: 80,
    visited: ['farm'],
    animals: [],
    snacks: {},
    products: {},
    placed: startLayout(),
    ideas: 0,
    hearts: {},
    ledger: emptyLedger(),
    report: null,
    story: { step: 0, linesShown: false },
    nextUid: 1,
    postcard: null,
    contest: null,
    contests: [],
    grade: 1,
    earned: 0,
    rows: 8,
    pig: false,
    menus: {},
    menuLog: {},
    level: 1,
    xp: 0,
    coinXp: 0,
    flavorsEver: [],
    decorEver: 0,
  };
}

/** 처음 깔려 있는 시설 (data/start.json의 layout) */
export function startLayout(): Placed[] {
  return start.layout.map((p, i) => ({ uid: `s${i + 1}`, ...p, ...(building(p.id).grows ? { growth: 0, ready: false } : {}) }));
}

export const PERSONALITIES = ['먹보', '예민', '허세', '잠꾸러기'];

export function makeAnimal(state: GameState, kind: string, name: string, personality: string): Animal {
  return {
    uid: `a${state.nextUid++}`,
    kind,
    name,
    personality,
    stats: { taste: 0, yield: 0, charm: 0, mood: 60 },
    flavor: FREE_SNACK,
    harvest: 0,
    ready: false,
    petCooldown: 0,
    onFarm: false,
  };
}
