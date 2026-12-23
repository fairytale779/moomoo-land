// 게임 시간은 이 파일 하나가 관리한다. 화면 프레임 수가 아니라 실제 흐른 초로 잰다.
// GAME_SPEC 5번: 1주 = 30초, 1달 = 4주, 1년 = 12달.

export const SECONDS_PER_WEEK = 30;
export const WEEKS_PER_MONTH = 4;
export const MONTHS_PER_YEAR = 12;

export type Speed = 0 | 1 | 2;

export interface GameDate {
  year: number; // 1부터
  month: number; // 1~12
  week: number; // 1~4
  weekProgress: number; // 0~1, 이번 주가 얼마나 지났는지
}

/** 한 번에 너무 큰 시간이 들어오지 않게 막는다 (탭을 오래 비웠다 돌아온 경우 등). */
const MAX_STEP_SECONDS = 0.25;

export class Clock {
  /** 게임 시작부터 흐른 게임 속 초 */
  elapsed: number;
  speed: Speed;

  constructor(elapsed = 0, speed: Speed = 1) {
    this.elapsed = elapsed;
    this.speed = speed;
  }

  /** 창이나 대사가 열려 있으면 0보다 큼. 그동안 시간이 멈춤 (GAME_SPEC 5번) */
  private holds = 0;

  /** 실제로 흐른 초를 받아 속도만큼 게임 시간을 진행한다. 진행한 게임 초를 돌려준다. */
  tick(realSeconds: number): number {
    if (realSeconds <= 0 || this.holds > 0) return 0;
    const dt = Math.min(realSeconds, MAX_STEP_SECONDS) * this.speed;
    this.elapsed += dt;
    return dt;
  }

  hold(): void {
    this.holds++;
  }

  release(): void {
    this.holds = Math.max(0, this.holds - 1);
  }

  get held(): boolean {
    return this.holds > 0;
  }

  setSpeed(speed: Speed): void {
    this.speed = speed;
  }

  get date(): GameDate {
    return dateFromElapsed(this.elapsed);
  }
}

export function dateFromElapsed(elapsed: number): GameDate {
  const totalWeeks = Math.floor(elapsed / SECONDS_PER_WEEK);
  const weekProgress = (elapsed - totalWeeks * SECONDS_PER_WEEK) / SECONDS_PER_WEEK;
  const totalMonths = Math.floor(totalWeeks / WEEKS_PER_MONTH);
  return {
    year: Math.floor(totalMonths / MONTHS_PER_YEAR) + 1,
    month: (totalMonths % MONTHS_PER_YEAR) + 1,
    week: (totalWeeks % WEEKS_PER_MONTH) + 1,
    weekProgress,
  };
}

export function formatDate(d: GameDate): string {
  return `${d.year}년 차 ${d.month}월 ${d.week}주`;
}
