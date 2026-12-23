// 게임 창들: 동물 정보, 창고, 납품 상자, 지도.
import { animalKind, isOpen, snack, snacks, building, grades } from '../core/data';
import {
  MOOD_STOP,
  canHarvest,
  crateQuote,
  feed,
  harvestSeconds,
  pet,
  productName,
  sellToCrate,
} from '../core/rules';
import type { Animal, Report } from '../core/state';
import { buildList, barnCapacity, COLS, expandLand, hiddenInBuildList, lockedByGrade, rowsOf, upgradeBuilding } from '../core/farm';
import { gradeInfo } from '../core/grade';
import { stallPrice, menuPrice, sellableMenus } from '../core/customers';
import type { Ctx } from '../scenes/ctx';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function bar(label: string, value: number, max: number, cls = '') {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return `<div class="stat"><span class="stat-name">${label}</span><span class="stat-bar ${cls}"><i style="width:${pct}%"></i></span><span class="stat-num">${Math.round(value)}</span></div>`;
}

export interface CowEvents {
  /** 있으면 이야기 알림(feed:간식)도 이쪽에서 보냄 */
  onFed?: (snackId: string) => void;
  onPet?: () => void;
  /** 있으면 '우유 짜기' 버튼이 생김 (농장에서 젖소를 눌렀을 때) */
  onHarvest?: () => void;
}

/** 동물을 누르면 뜨는 창: 이름, 성격, 능력치, 쓰다듬기, 간식 주기 */
export function openAnimalPanel(ctx: Ctx, a: Animal, ev: CowEvents = {}) {
  const kind = animalKind(a.kind);
  const total = harvestSeconds(a.kind, a.stats.yield);
  const status = a.ready
    ? '수확할 게 있어요!'
    : !a.onFarm
      ? '따라오는 중'
      : !canHarvest(a)
        ? `기분이 ${MOOD_STOP} 아래라 우유를 안 만들어요`
        : `${productName(`${a.kind}.${a.flavor}`)} 만드는 중 ${Math.floor((a.harvest / total) * 100)}%`;
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="animal-head">
      <span class="swatch" style="background:${snack(a.flavor).body};border-color:${snack(a.flavor).patch}"></span>
      <div><b>${esc(a.name)}</b> <span class="muted">${esc(kind.name)} · ${esc(a.personality)}</span><br/>
      <span class="muted">지금 맛: ${esc(snack(a.flavor).name)}</span></div>
    </div>
    ${bar('맛', a.stats.taste, 100)}
    ${bar('양', a.stats.yield, 100)}
    ${bar('매력', a.stats.charm, 100)}
    ${bar('기분', a.stats.mood, 100, a.stats.mood < MOOD_STOP ? 'low' : '')}
    <div class="status">${esc(status)}</div>
    <div class="sub-title">간식 주기 <span class="muted small">먹이면 색과 ${esc(kind.product)} 맛이 바뀌어요</span></div>
    <div class="snack-row"></div>
  `;
  const row = body.querySelector<HTMLElement>('.snack-row')!;
  let panel: { close: () => void };
  for (const s of snacks.filter(isOpen)) {
    const have = s.cost === 0 ? Infinity : (ctx.state.snacks[s.id] ?? 0);
    const b = document.createElement('button');
    b.className = 'snack-btn';
    b.disabled = have <= 0;
    b.innerHTML = `<span class="snack-dot" style="background:${s.patch}"></span>${esc(s.name)}<small>${have === Infinity ? '무료' : `×${have}`}</small>`;
    b.addEventListener('click', () => {
      if (!a.onFarm) {
        ctx.ui.toast('농장에 도착하면 먹일 수 있어요');
        return;
      }
      if (feed(ctx.state, a, s.id)) {
        panel.close();
        // 딸꾹하며 색이 바뀌는 걸 먼저 보여주고 대사는 조금 뒤에
        if (ev.onFed) ev.onFed(s.id);
        else ctx.emit(`feed:${s.id}`);
      }
    });
    row.appendChild(b);
  }
  // 우유 짜기와 쓰다듬기는 위쪽 버튼 줄, 간식은 아래 목록 (서로 헷갈리지 않게)
  const acts = document.createElement('div');
  acts.className = 'cow-acts';
  const act = (label: string, cls: string, disabled: boolean, on: () => void) => {
    const b = document.createElement('button');
    b.className = `btn ${cls}`;
    b.innerHTML = label;
    b.disabled = disabled;
    b.addEventListener('click', on);
    acts.appendChild(b);
  };
  if (ev.onHarvest) {
    const pct = Math.floor((a.harvest / total) * 100);
    act(a.ready ? `<i class="ic-milk"></i>${esc(kind.product)} 짜기` : `<i class="ic-milk"></i>만드는 중 ${pct}%`, 'primary milk-btn', !a.ready, () => {
      panel.close();
      ev.onHarvest!();
    });
  }
  act(a.petCooldown > 0 ? '쓰다듬기 (쉬는 중)' : '쓰다듬기', 'pet-btn', a.petCooldown > 0, () => {
    panel.close();
    if (pet(a)) ev.onPet?.();
  });
  body.querySelector('.status')!.after(acts);
  panel = ctx.ui.panel(`${a.name}`, body);
}

/** 아래 '동물' 버튼: 키우는 동물 목록 */
export function openAnimalList(ctx: Ctx, onPick: (a: Animal) => void) {
  const list = ctx.state.animals;
  if (!list.length) {
    ctx.ui.panel('동물', '<p>아직 키우는 동물이 없어요.<br/>마을의 수상한 상점에서 데려올 수 있어요.</p>');
    return;
  }
  const body = document.createElement('div');
  let p: { close: () => void };
  for (const a of list) {
    const b = document.createElement('button');
    b.className = 'list-btn';
    b.innerHTML = `<span class="swatch" style="background:${snack(a.flavor).body};border-color:${snack(a.flavor).patch}"></span><b>${esc(a.name)}</b><span class="muted">${esc(snack(a.flavor).name)} · 기분 ${Math.round(a.stats.mood)}${a.ready ? ` · ${esc(animalKind(a.kind).product)} 다 됐어요` : ''}</span>`;
    b.addEventListener('click', () => {
      p.close();
      onPick(a);
    });
    body.appendChild(b);
  }
  p = ctx.ui.panel(`동물 ${list.length}마리`, body);
}

/** 축사를 누르면: 창고 (상품과 간식) */
export function openStorage(ctx: Ctx) {
  const s = ctx.state;
  const products = Object.entries(s.products).filter(([, n]) => n > 0);
  const owned = snacks.filter((x) => isOpen(x) && x.cost > 0 && (s.snacks[x.id] ?? 0) > 0);
  const rows = (items: [string, number][]) =>
    items.length ? items.map(([name, n]) => `<div class="inv-row"><span>${esc(name)}</span><b>×${n}</b></div>`).join('') : '<p class="muted">비어 있어요</p>';
  ctx.ui.panel(
    '축사 창고',
    `<div class="sub-title">상품</div>${rows(products.map(([k, n]) => [productName(k), n]))}
     <div class="sub-title">간식</div>${rows([['건초', Infinity] as [string, number], ...owned.map((x) => [x.name, s.snacks[x.id]] as [string, number])]).replace('×Infinity', '무한')}
     <p class="muted small">우유는 납품 상자에 반값으로 넘길 수 있어요.</p>`,
  );
}

/** 납품 상자: 상품을 반값에 넘김 */
export function openCrate(ctx: Ctx, onSold: (coins: number) => void) {
  const s = ctx.state;
  const items = Object.entries(s.products).filter(([, n]) => n > 0);
  if (!items.length) {
    ctx.ui.panel('납품 상자', '<p>넣을 우유가 없어요.<br/>젖소 머리 위에 \'우유 짜기\'가 뜨면 눌러서 짜세요.</p><p class="muted small">여기 넣어 두면 마을 우유 수레가 가져가고 반값을 줘요.</p>');
    return;
  }
  const body = document.createElement('div');
  const fade = building('crate').fade;
  body.innerHTML = `<p class="muted small">넣으면 마을 우유 수레가 가져가요. 바로 반값을 받아요.<br/>우유 매점에서는 손님에게 제값에 팔 수 있어요.${fade ? `<br/>같은 우유를 한 달에 ${fade.free}개 넘게 넣으면 수레가 곤란해해서 값이 조금씩 내려가요.` : ''}</p>`;
  let p: { close: () => void };
  for (const [key, n] of items) {
    const b = document.createElement('button');
    b.className = 'list-btn';
    const q = crateQuote(s, key);
    const off = Math.round((1 - q.low) * 100);
    b.innerHTML = `<b>${esc(productName(key))} ×${n}</b><span class="muted">${q.coins}코인 받기${off ? `<br/><span class="warn small">이번 달 많이 받아서 최대 -${off}%</span>` : ''}</span>`;
    b.addEventListener('click', () => {
      const coins = sellToCrate(s, key);
      p.close();
      onSold(coins);
    });
    body.appendChild(b);
  }
  p = ctx.ui.panel('납품 상자', body);
}

export interface Spot {
  id: string;
  name: string;
  place: 'farm' | 'town' | 'shop';
  townX?: number;
}

/** 아래 '마을' 버튼: 지도. 가본 곳은 바로 이동 */
export function openMap(ctx: Ctx, spots: Spot[], onReset: () => void, music?: { on: boolean; toggle(): boolean; sfxOn: boolean; toggleSfx(): boolean }) {
  const body = document.createElement('div');
  body.innerHTML = '<p class="muted small">한 번 가본 곳은 바로 갈 수 있어요.</p>';
  let p: { close: () => void };
  for (const spot of spots) {
    const known = ctx.state.visited.includes(spot.id);
    const b = document.createElement('button');
    b.className = 'list-btn';
    b.disabled = !known;
    b.innerHTML = known ? `<b>${esc(spot.name)}</b>` : '<b>???</b><span class="muted">아직 안 가봄</span>';
    b.addEventListener('click', () => {
      p.close();
      ctx.go(spot.place, { townX: spot.townX });
    });
    body.appendChild(b);
  }
  // 배경음악 켜기/끄기
  if (music) {
    const row = document.createElement('div');
    row.className = 'sound-row';
    const sw = (name: string, isOn: () => boolean, flip: () => void) => {
      const b = document.createElement('button');
      b.className = 'list-btn music-btn';
      const paint = () => (b.innerHTML = `<b>${name}</b><span class="muted">${isOn() ? '켜짐 ♪' : '꺼짐'}</span>`);
      paint();
      b.addEventListener('click', () => {
        flip();
        paint();
      });
      row.appendChild(b);
    };
    sw('배경음악', () => music.on, () => music.toggle());
    sw('효과음', () => music.sfxOn, () => music.toggleSfx());
    body.appendChild(row);
  }
  const reset = document.createElement('button');
  reset.className = 'link-btn';
  reset.textContent = '처음부터 다시 하기';
  reset.addEventListener('click', () => {
    if (confirm('저장된 게임을 지우고 처음부터 할까요?')) onReset();
  });
  body.appendChild(reset);
  p = ctx.ui.panel('지도', body);
}

/** 짓기 창에서 마지막으로 본 칸 (시설 / 꾸미기) */
let buildTab: 'build' | 'decor' = 'build';

/** 아래 '짓기' 버튼: 지을 시설 목록. id를 고르면 놓기, null이면 옮기기/없애기.
 *  고치기(새 축사)와 땅 넓히기는 그 자리에서 바로 바뀜 (onChanged) */
export function openBuildList(ctx: Ctx, onPick: (id: string | null) => void, more: { onChanged: (msg: string) => void }) {
  const s = ctx.state;
  const body = document.createElement('div');
  const decorTab = buildTab === 'decor';
  body.innerHTML = `<div class="tabs"><button class="tab ${decorTab ? '' : 'on'}" data-t="build">시설</button><button class="tab ${decorTab ? 'on' : ''}" data-t="decor">꾸미기</button></div>
    <p class="muted small">${decorTab ? '농장을 예쁘게 꾸며요. 놓은 건 아래 <b>위치 바꾸기</b>로 언제든 옮길 수 있어요.' : '고른 뒤 농장 칸을 눌러 놓아요. 없애면 반값을 돌려받아요.'}</p><div class="build-grid"></div>`;
  for (const t of body.querySelectorAll<HTMLButtonElement>('.tab'))
    t.addEventListener('click', () => {
      if (t.dataset.t === buildTab) return;
      buildTab = t.dataset.t as 'build' | 'decor';
      p.close();
      openBuildList(ctx, onPick, more);
    });
  const grid = body.querySelector('.build-grid')!;
  let p: { close: () => void };
  const card = (name: string, cost: number, eff: string, lockGrade: number | null, onBuy: () => void) => {
    const el = document.createElement('button');
    el.className = 'build-card';
    const poor = s.coins < cost;
    el.innerHTML = `<b>${esc(name)}</b><span class="price"><i class="coin-icon"></i>${cost}</span><span class="eff">${esc(eff)}</span>${lockGrade ? `<span class="lock">★${lockGrade} ${esc(gradeInfo(lockGrade).name)}부터</span>` : ''}`;
    el.classList.toggle('poor', poor && !lockGrade);
    el.classList.toggle('locked', !!lockGrade);
    el.addEventListener('click', () => {
      if (lockGrade) return ctx.ui.toast(`농장 등급 ★${lockGrade}이 되면 지을 수 있어요. 위 할 일 줄 → 목표에서 조건을 봐요.`, 2400);
      if (poor) return ctx.ui.toast(`코인이 모자라요 (${cost - s.coins}코인 부족)`);
      p.close();
      onBuy();
    });
    grid.appendChild(el);
  };
  for (const b of buildList()) {
    if (hiddenInBuildList(s, b) || !!b.decor !== decorTab) continue;
    const lock = lockedByGrade(s, b) ? b.grade! : null;
    if (b.upgradeOf) {
      // 고칠 게 없으면 (이미 고쳤으면) 안 보임
      if (!s.placed.some((x) => x.id === b.upgradeOf)) continue;
      card(b.name, b.cost, `고치기 · ${b.effect}`, lock, () => {
        if (upgradeBuilding(s, b.id)) {
          ctx.emit(`build:${b.id}`);
          more.onChanged(`${b.name}로 고쳤어요! 이제 ${barnCapacity(s)}마리까지 살 수 있어요.`);
        }
      });
      continue;
    }
    card(b.name, b.cost, `${b.w}×${b.h}칸 · ${b.effect}`, lock, () => onPick(b.id));
  }
  // 땅 넓히기 (등급 ★3부터)
  const land = grades.land;
  if (!decorTab && rowsOf(s) < land.maxRows)
    card(land.name, land.cost, land.effect, (s.grade ?? 1) < land.grade ? land.grade : null, () => {
      if (expandLand(s, land.cost, land.addRows, land.maxRows)) more.onChanged(`땅이 넓어졌어요! 이제 ${COLS}×${rowsOf(s)}칸`);
    });
  p = ctx.ui.panel('짓기', body, [{ label: '위치 바꾸기 · 없애기', onClick: () => onPick(null) }]);
}

/** 매점을 누르면: 파는 값과 길 상태 */
export function openStall(ctx: Ctx, connected: boolean, id = 'stall') {
  const s = ctx.state;
  const items = Object.entries(s.products).filter(([, n]) => n > 0);
  const rows = items.length
    ? items.map(([k, n]) => `<div class="inv-row"><span>${esc(productName(k))} ×${n}</span><b>${stallPrice(s, k)}코인</b></div>`).join('')
    : '<p class="muted">창고에 팔 우유가 없어요. 젖소에게서 우유를 짜 오세요.</p>';
  const shop = building(id);
  const menus = Object.keys(s.menus);
  const menuRows = menus.length
    ? `<div class="sub-title">메뉴 (재료 두 개가 창고에 있으면 팔려요)</div>${menus
        .map((m) => `<div class="inv-row ${sellableMenus(s).includes(m) ? '' : 'muted'}"><span>${esc(productName('menu.' + m))}</span><b>${menuPrice(s, m)}코인</b></div>`)
        .join('')}`
    : '';
  ctx.ui.panel(
    shop.name,
    `${(shop.serveAtOnce ?? 1) > 1 ? `<p class="ok small">손님 ${shop.serveAtOnce}명을 한꺼번에 받아요.</p>` : ''}<p class="small">축사 창고의 우유를 손님에게 <b>제값</b>에 팔아요. 따로 올려 둘 필요 없어요.</p><div class="sub-title">지금 파는 값</div>${rows}${menuRows}
     <p class="${connected ? 'ok' : 'warn'} small">${connected ? '입구에서 길이 이어져 있어요. 손님이 와요.' : `입구에서 ${esc(shop.name)} 앞까지 길이 안 이어졌어요. 손님이 못 와요.`}</p>
     <p class="muted small">값 = 동물 기본가 × 간식 배율 × (1 + 맛 능력치 ÷ 100)</p>`,
  );
}

/** 달이 바뀌면: 지난달 정산표 */
export function openReport(ctx: Ctx, r: Report, onClose: () => void) {
  const year = Math.floor(r.month / 12) + 1;
  const month = (r.month % 12) + 1;
  const net = r.sales + r.crate + (r.prize ?? 0) - r.spent;
  const row = (name: string, v: string, cls = '') => `<div class="inv-row ${cls}"><span>${name}</span><b>${v}</b></div>`;
  const sign = (n: number) => (n === 0 ? '0' : (n > 0 ? '+' : '') + n.toLocaleString('ko-KR'));
  ctx.ui.panel(
    `${year}년 차 ${month}월 정산표`,
    `${row('매점 판매', sign(r.sales) + '코인')}
     ${row('납품 상자', sign(r.crate) + '코인')}
     ${r.prize ? row('대회 상금', sign(r.prize) + '코인') : ''}
     ${row('쓴 돈', sign(-r.spent) + '코인')}
     ${row('이번 달 이익', sign(net) + '코인', net >= 0 ? 'total ok' : 'total warn')}
     <div class="sub-title">손님</div>
     ${row('사 간 손님', r.customers + '명')}
     ${row('받은 하트', r.hearts + '개')}
     ${row('모은 아이디어', ctx.state.ideas + '개')}
     ${r.tasksTotal ? `<div class="sub-title">할아버지 엽서 숙제</div>${row('끝낸 숙제', `${r.tasksDone}/${r.tasksTotal}`, r.tasksDone === r.tasksTotal ? 'ok' : '')}` : ''}`,
    [],
    // 닫는 순간 바로 알림 (예전엔 0.3초마다 살폈는데, 그 사이 다음 프레임이 정산표를 또 열어서 안 닫혔음)
    { closeLabel: '좋아!', onClose },
  );
}
