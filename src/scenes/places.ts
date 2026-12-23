import type { Spot } from '../ui/screens';

/** 마을 거리 (GAME_SPEC 6-6): 농장 입구 - 수상한 상점 - 광장 게시판 - 옷 가게 - 대회장 - 버스 정류장 */
export interface TownBuilding {
  id: string;
  name: string;
  x: number; // 가운데
  sprite: string; // assets/sprites 그림
  wip?: string; // 공사 중일 때 그림
  closed?: string; // 막혀 있으면 이유
  dy?: number; // 그림을 아래로 내릴 만큼 (농장 입구는 바닥 흙이 길에 닿게)
}

export const TOWN_W = 1100;

export const TOWN_BUILDINGS: TownBuilding[] = [
  { id: 'farmgate', name: '농장 입구', x: 92, sprite: 'town_farmgate', dy: 9 },
  { id: 'shop', name: '수상한 상점', x: 290, sprite: 'town_shop' },
  { id: 'board', name: '광장 게시판', x: 474, sprite: 'town_board' },
  { id: 'clothes', name: '옷 가게', x: 648, sprite: 'town_clothes', wip: 'town_clothes_wip', closed: '공사 중' },
  { id: 'contest', name: '대회장', x: 840, sprite: 'town_contest', wip: 'town_contest_wip', closed: '공사 중' },
  { id: 'bus', name: '버스 정류장', x: 1024, sprite: 'town_bus' },
];

export const MAP_SPOTS: Spot[] = [
  { id: 'farm', name: '내 농장', place: 'farm' },
  { id: 'shop', name: '수상한 상점', place: 'shop' },
  ...TOWN_BUILDINGS.filter((b) => !['farmgate', 'shop'].includes(b.id)).map((b) => ({
    id: b.id,
    name: b.name,
    place: 'town' as const,
    townX: b.x,
  })),
];
