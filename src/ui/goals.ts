// 목표 창들: 할 일 줄을 누르면 뜨는 목표, 할아버지 엽서, 우유 대회.
import { contests, snack } from '../core/data';
import { sellableMenus } from '../core/customers';
import { enterContest, entryScore, nextContestMonth, seasonOf, weeksUntil } from '../core/contest';
import { RETURN_MONTH, bonusSnack, monthNow, taskProgress, taskText } from '../core/postcard';
import { productName } from '../core/rules';
import { postcards } from '../core/data';
import type { GameState } from '../core/state';
import type { Ctx } from '../scenes/ctx';
import { gradeInfo, needRows, nextGrade, topGrade } from '../core/grade';
import type { Grade } from '../core/data';
import { building, grades } from '../core/data';
import { hasLab } from '../core/farm';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(Math.max(0, topGrade() - n));

/** 등급이 열어 주는 것 이름들 */
function unlockNames(g: Grade): string {
  return g.unlocks.map((id) => (id === 'land' ? grades.land.name : building(id).name)).join(', ');
}

/** 목표 창 맨 위: 지금 등급과 다음 등급 조건 막대 */
function gradeBlock(state: GameState): string {
  const now = gradeInfo(state.grade ?? 1);
  const next = nextGrade(state);
  const head = `<span class="grade-stars">${stars(now.grade)}</span> <b>${esc(now.name)}</b>`;
  if (!next) return `<div class="grade-box">${head}<br/><span class="small">가장 높은 등급이에요!</span></div>`;
  const rows = needRows(state, next.need)
    .map((r) => `<div class="task ${r.ok ? 'done' : ''}"><div class="task-top"><span>${r.ok ? '✔ ' : ''}${esc(r.label)}</span><b>${r.want > 1 ? `${r.have.toLocaleString('ko-KR')}/${r.want.toLocaleString('ko-KR')}` : r.ok ? '완료' : '아직'}</b></div><span class="stat-bar"><i style="width:${(r.have / r.want) * 100}%"></i></span></div>`)
    .join('');
  return `<div class="grade-box">${head}<br/><span class="small">다음 ★${next.grade} ${esc(next.name)}: ${esc(unlockNames(next))}</span>${rows}</div>`;
}

/** 등급이 올랐을 때 */
export function openGradeUp(ctx: Ctx, g: Grade) {
  ctx.sfx('heart');
  ctx.ui.panel(
    '농장 등급이 올랐어요!',
    `<div class="grade-up"><span class="grade-stars">${stars(g.grade)}</span><br/><b>${esc(g.name)}</b><br/>${esc(g.text ?? '')}</div>
     <p class="muted small">아래 '짓기'에서 새로 열린 것: ${esc(unlockNames(g))}</p>`,
    [],
    { closeLabel: '좋아!' },
  );
}

const monthName = (m: number) => `${Math.floor(m / 12) + 1}년 차 ${(m % 12) + 1}월`;

/** 이야기가 끝난 뒤 위 할 일 줄에 쓰는 글 */
export function freeGoalLine(state: GameState): string {
  const parts: string[] = [];
  const pc = state.postcard;
  if (pc) {
    const done = pc.tasks.filter((t) => t.done).length;
    parts.push(done === pc.tasks.length ? '엽서 숙제 다 했어요!' : `엽서 숙제 ${done}/${pc.tasks.length}`);
  }
  const c = state.contest;
  const live = !!(c && !c.entered && c.month === monthNow(state));
  if (live) parts.push(`지금 광장에서 ${seasonOf(c!.month)!.name} 중! 눌러서 참가`);
  else {
    const m = nextContestMonth(state);
    if (m < RETURN_MONTH) parts.push(`${seasonOf(m)!.name}까지 ${weeksUntil(state, m)}주`);
  }
  if (state.pig && !hasLab(state)) parts.unshift('짓기에서 꿀꿀 인턴의 연구실을 지어요');
  parts.unshift(`★${state.grade ?? 1}`);
  return live ? parts.join(' · ') : `${parts.join(' · ')} (눌러서 보기)`;
}

function taskRows(state: GameState): string {
  const pc = state.postcard;
  if (!pc) return '<p class="muted">아직 엽서가 안 왔어요.</p>';
  return pc.tasks
    .map((t) => {
      const have = Math.min(t.n, taskProgress(state, t.id));
      const pct = (have / t.n) * 100;
      return `<div class="task ${t.done ? 'done' : ''}">
        <div class="task-top"><span>${t.done ? '✔ ' : ''}${esc(taskText(t.id, t.n))}</span><b>${have}/${t.n}</b></div>
        <span class="stat-bar"><i style="width:${pct}%"></i></span>
      </div>`;
    })
    .join('');
}

function rewardLine(state: GameState): string {
  const pc = state.postcard;
  if (!pc) return '';
  const sn = bonusSnack(pc.index);
  return `<p class="muted small">숙제 하나마다 ${postcards.rewardCoins}코인, 셋 다 하면 ${postcards.bonus.coins}코인${sn ? ` + ${esc(snack(sn).name)} 1개` : ''}${pc.bonus ? ' (받았어요!)' : ''}</p>`;
}

function contestBlock(state: GameState): string {
  const m = nextContestMonth(state);
  const s = seasonOf(m);
  const record = state.contests.length
    ? state.contests.map((r) => `<div class="inv-row"><span>${esc(seasonOf(r.month)?.name ?? '대회')} (${monthName(r.month)})</span><b>${r.rank}등</b></div>`).join('')
    : '<p class="muted small">아직 나간 대회가 없어요.</p>';
  const now = state.contest && !state.contest.entered && state.contest.month === monthNow(state);
  const likes = s ? s.likes.map((id) => esc(snack(id).productName ?? `${snack(id).name}우유`)).join(', ') : '';
  return `${s && m < RETURN_MONTH ? `<p>${now ? '<b>지금 광장에서 열리는 중!</b>' : `${monthName(m)} · ${weeksUntil(state, m)}주 남음`}<br/><span class="muted small">심사 기준: ${esc(s.theme)} (${likes}면 +${contests.themeBonus}점)</span></p>` : ''}
    <div class="sub-title">대회 기록 · 1등 ${state.contests.filter((r) => r.rank === 1).length}번</div>${record}`;
}

/** 할 일 줄을 누르면: 긴 목표, 이번 달 엽서, 다음 대회 */
export function openGoals(ctx: Ctx) {
  const s = ctx.state;
  const left = Math.max(0, RETURN_MONTH - monthNow(s));
  const now = !!(s.contest && !s.contest.entered && s.contest.month === monthNow(s));
  ctx.ui.panel(
    '목표',
    `${gradeBlock(s)}<div class="promise"><b>할아버지와의 약속</b><br/>마을에서 제일 알록달록한 목장 만들기<br/><span class="muted small">할아버지가 돌아오시기까지 ${Math.floor(left / 12) ? `${Math.floor(left / 12)}년 ` : ''}${left % 12}달</span></div>
     <div class="sub-title">이번 달 엽서 숙제</div>${taskRows(s)}${rewardLine(s)}
     <div class="sub-title">우유 대회</div>${contestBlock(s)}`,
    now ? [{ label: '대회 나가기', primary: true, onClick: () => void setTimeout(() => openContest(ctx)) }] : [],
  );
}

/** 새 엽서가 왔을 때 */
export function openPostcard(ctx: Ctx, onClose: () => void) {
  const s = ctx.state;
  ctx.ui.panel(
    `할아버지의 엽서 (${monthName(s.postcard!.month)})`,
    `<p class="postcard-text">"이번 달 숙제다. 할 수 있지?"</p>${taskRows(s)}${rewardLine(s)}
     <p class="muted small">위 할 일 줄을 누르면 언제든 다시 볼 수 있어요.</p>`,
    [],
    { closeLabel: '해 볼게요!', onClose },
  );
}

/** 대회 창: 창고 우유 하나를 골라 냄. 닫으면 이번 달 안에 다시 나갈 수 있음 */
export function openContest(ctx: Ctx, onClose?: () => void) {
  const s = ctx.state;
  const c = s.contest;
  if (!c || c.entered) return;
  const season = seasonOf(c.month)!;
  const body = document.createElement('div');
  const likes = season.likes.map((id) => esc(snack(id).productName ?? `${snack(id).name}우유`)).join(', ');
  body.innerHTML = `<p>마을 광장에서 <b>${esc(season.name)}</b>가 열렸어요!<br/><span class="muted small">심사 기준: ${esc(season.theme)} · ${likes}면 +${contests.themeBonus}점<br/>젖소들의 맛, 매력 능력치도 점수에 들어가요.</span></p>
    <div class="sub-title">낼 우유나 메뉴를 하나 골라요</div><p class="muted small">우유는 1개, 메뉴는 재료 우유 2개가 빠져요. 메뉴는 별이 높을수록 점수가 올라요.</p>`;
  const items: [string, number][] = [
    ...sellableMenus(s).map((id) => [`menu.${id}`, s.menus[id]] as [string, number]),
    ...Object.entries(s.products).filter(([, n]) => n > 0),
  ];
  let p: { close: () => void };
  if (!items.length) body.insertAdjacentHTML('beforeend', '<p class="warn small">창고에 우유가 없어요. 이번 달 안에 짜 와서 다시 나가요. (위 할 일 줄을 누르면 돼요)</p>');
  for (const [key, n] of items) {
    const b = document.createElement('button');
    b.className = 'list-btn';
    const { themed, score } = entryScore(s, key, c.month);
    const isMenu = key.startsWith('menu.');
    b.innerHTML = `<b>${esc(productName(key))} ${isMenu ? '★'.repeat(n) : `×${n}`}</b><span class="muted">예상 ${score}점</span><span class="muted">${themed ? '심사 기준 맛! ' : ''}내기</span>`;
    b.addEventListener('click', () => {
      const r = enterContest(s, key);
      p.close();
      if (r) showResult(ctx, season.name, r);
    });
    body.appendChild(b);
  }
  p = ctx.ui.panel(season.name, body, [], { closeLabel: '나중에', onClose });
}

function showResult(ctx: Ctx, name: string, r: NonNullable<ReturnType<typeof enterContest>>) {
  ctx.sfx(r.rank === 1 ? 'heart' : 'coin');
  const rows = r.table
    .map((e, i) => `<div class="inv-row ${e.me ? 'total ok' : ''}"><span>${i + 1}등 ${esc(e.name)}</span><b>${e.score}점</b></div>`)
    .join('');
  const head = r.rank === 1 ? '1등! 마을에서 제일 알록달록한 우유래요!' : r.rank === 2 ? '2등! 조금만 더…' : `${r.rank}등. 다음엔 더 잘할 수 있어!`;
  ctx.ui.panel(`${name} 결과`, `<p><b>${head}</b></p>${rows}<p>상금 <b>+${r.prize}코인</b></p>${r.themed ? '' : '<p class="muted small">심사 기준 맛을 내면 점수가 더 높아요.</p>'}`, [], { closeLabel: '좋아!' });
  ctx.emit('contest:done');
}
