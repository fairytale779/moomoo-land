// 농장 등급 사다리. 조건과 이름은 data/grades.json.
import type { Grade, GradeNeed } from './data';
import { grades } from './data';
import type { GameState } from './state';

export function gradeInfo(n: number): Grade {
  return grades.grades.find((g) => g.grade === n) ?? grades.grades[0];
}

export const topGrade = () => grades.grades[grades.grades.length - 1].grade;

/** 다음 등급 (없으면 null) */
export function nextGrade(state: GameState): Grade | null {
  return grades.grades.find((g) => g.grade === (state.grade ?? 1) + 1) ?? null;
}

export interface NeedRow {
  label: string;
  have: number;
  want: number;
  ok: boolean;
}

/** 다음 등급 조건마다 얼마나 됐는지 */
export function needRows(state: GameState, need: GradeNeed): NeedRow[] {
  const rows: NeedRow[] = [];
  const count = (label: string, have: number, want: number | undefined) => {
    if (want !== undefined) rows.push({ label, have: Math.min(have, want), want, ok: have >= want });
  };
  count('목장 레벨', state.level ?? 1, need.level);
  if (need.earned !== undefined) rows.push({ label: '지금까지 번 코인', have: Math.min(state.earned, need.earned), want: need.earned, ok: state.earned >= need.earned });
  if (need.has) {
    const ok = state.placed.some((p) => p.id === need.has);
    rows.push({ label: need.has === 'stall' ? '우유 매점 짓기' : `${need.has} 짓기`, have: ok ? 1 : 0, want: 1, ok });
  }
  count('짜 본 우유 맛', state.flavorsEver?.length ?? 0, need.flavors);
  count('받은 하트', Object.values(state.hearts).reduce((a, n) => a + n, 0), need.hearts);
  count('만든 메뉴', Object.keys(state.menus ?? {}).length, need.menus);
  if (need.menuStar !== undefined) {
    const best = Math.max(0, ...Object.values(state.menus ?? {}));
    rows.push({ label: `★${need.menuStar} 메뉴 하나`, have: Math.min(best, need.menuStar), want: need.menuStar, ok: best >= need.menuStar });
  }
  count('젖소', state.animals.length, need.cows);
  if (need.contestTop !== undefined) {
    const best = state.contests.reduce((m, r) => Math.min(m, r.rank), Infinity);
    rows.push({ label: `대회 ${need.contestTop}등 안에 들기`, have: best <= need.contestTop ? 1 : 0, want: 1, ok: best <= need.contestTop });
  }
  if (need.contestWins !== undefined) {
    const wins = state.contests.filter((r) => r.rank === 1).length;
    rows.push({ label: '대회 1등', have: Math.min(wins, need.contestWins), want: need.contestWins, ok: wins >= need.contestWins });
  }
  return rows;
}

/** 조건을 다 채웠으면 한 등급 올리고 그 등급을 돌려줌 (한 번에 한 칸씩) */
export function checkGrade(state: GameState): Grade | null {
  const next = nextGrade(state);
  if (!next || !needRows(state, next.need).every((r) => r.ok)) return null;
  state.grade = next.grade;
  return next;
}
