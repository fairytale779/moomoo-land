// 화면 기준 크기 (CLAUDE.md: 360×640 세로)
export const GAME_W = 360;
export const GAME_H = 640;

// 위 정보줄, 아래 버튼줄 높이. HTML 화면(src/ui)과 같은 값을 쓴다.
export const TOP_BAR_H = 64;
export const BOTTOM_BAR_H = 76;

// 농장 칸 (GAME_SPEC 6-1: 처음 6×8칸)
export const FARM_COLS = 6;
export const FARM_ROWS = 8;
export const TILE = 48;

/**
 * 화면은 2배 해상도로 그린다. 위치와 크기는 모두 360×640 기준으로 쓰고,
 * 카메라가 2배로 키워 보여준다. 정수 배라 픽셀이 고르게 커진다.
 */
export const ZOOM = 2;
/** assets/sprites 의 그림 중 생성기로 만든 그림은 2배 크기로 저장돼 있음 (scripts/art.mjs) */
export const HD = 2;
