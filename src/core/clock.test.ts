import { describe, expect, it } from 'vitest';
import { Clock, dateFromElapsed, formatDate } from './clock';

function run(clock: Clock, seconds: number) {
  // 화면이 60프레임으로 돈다고 치고 잘게 나눠 진행
  const step = 1 / 60;
  for (let t = 0; t < seconds - 1e-9; t += step) clock.tick(step);
}

describe('clock', () => {
  it('시작은 1년 차 1월 1주', () => {
    expect(formatDate(new Clock().date)).toBe('1년 차 1월 1주');
  });

  it('30초가 지나면 다음 주', () => {
    expect(dateFromElapsed(29.9).week).toBe(1);
    expect(dateFromElapsed(30).week).toBe(2);
  });

  it('4주가 지나면 다음 달, 12달이 지나면 다음 해', () => {
    expect(dateFromElapsed(30 * 4)).toMatchObject({ year: 1, month: 2, week: 1 });
    expect(dateFromElapsed(30 * 4 * 12)).toMatchObject({ year: 2, month: 1, week: 1 });
    expect(dateFromElapsed(30 * 4 * 12 * 3 - 1)).toMatchObject({ year: 3, month: 12, week: 4 });
  });

  it('멈춤이면 시간이 안 흐름', () => {
    const c = new Clock(0, 0);
    run(c, 10);
    expect(c.elapsed).toBe(0);
  });

  it('2배속은 1배속보다 두 배 빠름', () => {
    const a = new Clock(0, 1);
    const b = new Clock(0, 2);
    run(a, 10);
    run(b, 10);
    expect(a.elapsed).toBeCloseTo(10, 3);
    expect(b.elapsed).toBeCloseTo(20, 3);
  });

  it('탭을 오래 비웠다 와도 시간이 한꺼번에 튀지 않음', () => {
    const c = new Clock();
    c.tick(60);
    expect(c.elapsed).toBeLessThan(1);
  });
});
