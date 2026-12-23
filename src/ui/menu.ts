// 메뉴 개발 창: 창고 우유 두 개를 고르면 꿀꿀 인턴이 맛보고 반짝임 / 갸우뚱 / 기절.
import pigUrl from '../../assets/sprites/pig.png?url';
import pigYay from '../../assets/sprites/pig_yay.png?url';
import pigHmm from '../../assets/sprites/pig_hmm.png?url';
import pigFaint from '../../assets/sprites/pig_faint.png?url';

/** 반응마다 다른 그림 (없으면 기본 그림) */
const FACES: Record<string, string> = { yay: pigYay, hmm: pigHmm, faint: pigFaint };
import { recipe, recipes } from '../core/data';
import { menuPrice } from '../core/customers';
import { pairKey, recipeParts, starUp, triedBefore, tryMenu } from '../core/menu';
import { productName } from '../core/rules';
import type { Ctx } from '../scenes/ctx';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(recipes.maxStars - n);
/** 맛보는 시간 (결과가 궁금해지게) */
const CHEW_MS = 1400;

export function openMenuLab(ctx: Ctx) {
  const s = ctx.state;
  const body = document.createElement('div');
  body.className = 'lab';
  let pick: string[] = [];
  let busy = false;
  // 맛보는 동안은 결과(새 메뉴, 실패 기록)를 아래 목록에 미리 안 보임
  let hide: string | null = null;

  const draw = (say = '뭘 먹어 볼까요? 우유 두 개를 골라 주세요.', face = '') => {
    const items = Object.entries(s.products).filter(([, n]) => n > 0);
    const before = pick.length === 2 ? triedBefore(s, pick[0], pick[1]) : null;
    const canTry = pick.length === 2 && !before && s.ideas >= recipes.tryIdeas;
    const why =
      pick.length < 2 ? `두 개를 고르면 맛봐요 (아이디어 ${recipes.tryIdeas} + 고른 우유 1개씩)`
      : before === 'known' ? '이미 만든 메뉴예요. 아래에서 별을 올려요.'
      : before ? `이미 해 본 조합이에요 (${before === 'faint' ? '기절' : '갸우뚱'})`
      : s.ideas < recipes.tryIdeas ? `아이디어가 모자라요 (${recipes.tryIdeas}개 필요). 손님을 만족시키면 생겨요.`
      : `아이디어 ${recipes.tryIdeas}개와 고른 우유 1개씩을 써요`;
    const menus = Object.entries(s.menus).filter(([id]) => id !== hide);
    const fails = Object.entries(s.menuLog).filter(([k]) => k !== hide);
    body.innerHTML = `
      <div class="pig-row">
        <div class="pig ${face}"><img src="${FACES[face] ?? pigUrl}" alt="꿀꿀 인턴" /><span class="pig-fx"></span></div>
        <div class="pig-say">${say}</div>
      </div>
      <p class="small">가진 아이디어 <b>${s.ideas}</b></p>
      <div class="sub-title">창고 우유 (두 개 고르기)</div>
      <div class="lab-pick">${items.length ? items.map(([k, n]) => `<button class="chip ${pick.includes(k) ? 'on' : ''}" data-k="${k}">${esc(productName(k))} ×${n}</button>`).join('') : '<p class="muted small">창고에 우유가 없어요. 젖소에게서 짜 오세요.</p>'}</div>
      <p class="${canTry ? 'muted' : 'warn'} small">${why}</p>
      <button class="btn primary lab-go" ${canTry && !busy ? '' : 'disabled'}>맛보게 하기</button>
      <div class="sub-title">만든 메뉴 · 매점에서 팔려요</div>
      ${menus.length ? menus.map(([id, st]) => {
        const r = recipe(id);
        return `<div class="menu-card"><div><b>${esc(r.name)}</b> <span class="grade-stars">${stars(st)}</span><br/><span class="muted small">${esc(recipeParts(r))} · ${menuPrice(s, id)}코인</span></div>
          ${st < recipes.maxStars ? `<button class="btn small-btn" data-up="${id}">별 올리기<br/><span class="small">아이디어 ${r.ideaCost} + 재료</span></button>` : '<span class="ok small">최고!</span>'}</div>`;
      }).join('') : '<p class="muted small">아직 없어요.</p>'}
      ${fails.length ? `<div class="sub-title">해 본 조합</div><p class="muted small">${fails.map(([k, v]) => `${k.split('+').map((f) => esc(productName(`cow.${f}`))).join(' + ')} (${v === 'faint' ? '기절' : '갸우뚱'})`).join('<br/>')}</p>` : ''}`;
    body.querySelectorAll<HTMLElement>('.chip').forEach((b) =>
      b.addEventListener('click', () => {
        if (busy) return;
        const k = b.dataset.k!;
        pick = pick.includes(k) ? pick.filter((x) => x !== k) : [...pick, k].slice(-2);
        draw();
      }),
    );
    body.querySelector('.lab-go')?.addEventListener('click', taste);
    body.querySelectorAll<HTMLElement>('[data-up]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = b.dataset.up!;
        const r = starUp(s, id);
        if (r === 'ok') {
          ctx.sfx('heart');
          draw(`${esc(recipe(id).name)} 별이 올랐어요! 더 비싸게 팔려요.`, 'yay');
        } else ctx.ui.toast(r === 'ideas' ? `아이디어가 모자라요 (${recipe(id).ideaCost}개 필요)` : r === 'stock' ? `재료가 모자라요: ${recipeParts(recipe(id))}` : '이미 최고예요');
      }),
    );
  };

  const taste = () => {
    if (busy || pick.length !== 2) return;
    const [a, b] = pick;
    const r = tryMenu(s, a, b);
    if (r.kind === 'blocked') return draw();
    busy = true;
    hide = r.kind === 'success' ? r.recipe.id : pairKey(a.split('.')[1], b.split('.')[1]);
    pick = [];
    ctx.sfx('pop');
    draw('냠냠… 쩝쩝…', 'chew');
    window.setTimeout(() => {
      busy = false;
      hide = null;
      if (r.kind === 'success') {
        ctx.sfx('heart');
        draw(`<b>반짝!</b> "${esc(r.recipe.reaction)}"<br/>새 메뉴 <b>${esc(r.recipe.name)}</b>! 이제 매점에서 팔려요.`, 'yay');
        ctx.emit(`menu:${r.recipe.id}`);
      } else if (r.kind === 'hmm') {
        ctx.sfx('hiccup');
        draw(`<b>갸우뚱…</b> "${esc(r.hint)}"`, 'hmm');
      } else {
        ctx.sfx('thump');
        draw('<b>기절…</b> 그래도 접시는 깨끗이 비웠어요.', 'faint');
      }
    }, CHEW_MS);
  };

  draw();
  ctx.ui.panel('메뉴 개발 · 꿀꿀 인턴', body);
}
