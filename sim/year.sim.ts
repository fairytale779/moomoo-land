// npm run sim: 전략마다 1년을 30번 돌려 평균을 sim/result.md 표로 남김
import fs from 'node:fs';
import { it } from 'vitest';
import { average, strategies, TWEAKS } from './year';

it('1년 시뮬레이션', () => {
  const rows = strategies().map((s) => average(s));
  const n = (x: number) => Math.round(x).toLocaleString();
  const lines = [
    '| 전략 | 번 코인 | 매점 | 납품 | 대회 | 엽서 | 젖소 | 하트 | 취향 맞음 | 직장인 등장 | 대회 1등 | 등급 | 레벨 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map(
      (r) =>
        `| ${r.name} | ${n(r.earned)} | ${n(r.sales)} | ${n(r.crate)} | ${n(r.prize)} | ${n(r.tasks)} | ${r.cows.toFixed(1)} | ${n(r.hearts)} | ${Math.round(r.likedShare * 100)}% | ${r.workerMonth ? `${r.workerMonth.toFixed(1)}월 (${Math.round(r.workerShare * 100)}%)` : '안 옴'} | ${r.wins.toFixed(1)} | ★${r.grade.toFixed(1)} | ${r.level.toFixed(1)} |`,
    ),
  ];
  // 규칙을 바꿔 보면: 한 가지 맛 중 제일 센 것 vs 골고루 중 제일 센 것
  const list = strategies();
  const tw = [
    '| 바꿔 본 규칙 | 한 가지 맛 최고 | 골고루 최고 | 골고루가 몇 % | 골고루 하트 |',
    '|---|---|---|---|---|',
    ...TWEAKS.map((t) => {
      const rs = list.map((s) => average(s, 30, undefined, t));
      const one = rs.filter((r) => r.name.startsWith('한 가지')).sort((a, b) => b.earned - a.earned)[0];
      const mix = rs.filter((r) => !r.name.startsWith('한 가지')).sort((a, b) => b.earned - a.earned)[0];
      return `| ${t.name} | ${n(one.earned)} (${one.name.replace('한 가지: ', '')}) | ${n(mix.earned)} (${mix.name}) | ${Math.round((mix.earned / one.earned) * 100)}% | ${n(mix.hearts)} |`;
    }),
  ];
  fs.writeFileSync('sim/result.md', ['## 지금 규칙으로 1년 (30번 평균)', '', ...lines, '', '## 규칙을 바꿔 보면', '', ...tw, ''].join('\n'));
}, 120000);
