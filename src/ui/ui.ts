// 캔버스 위에 얹는 HTML 화면. 한글 글자와 창은 전부 여기서 그린다 (CLAUDE.md).
import type { Clock, Speed } from '../core/clock';
import { formatDate } from '../core/clock';
import type { StoryLine } from '../core/data';
import type { GameState } from '../core/state';
import { xpToNext } from '../core/level';

export interface PanelButton {
  label: string;
  onClick: () => void | boolean; // false를 돌려주면 창을 안 닫음
  disabled?: boolean;
  primary?: boolean;
}

const SPEEDS: { speed: Speed; label: string; title: string }[] = [
  { speed: 0, label: '❚❚', title: '멈춤' },
  { speed: 1, label: '1배', title: '1배속' },
  { speed: 2, label: '2배', title: '2배속' },
];

export const MENU_BUTTONS = [
  { id: 'build', label: '짓기' },
  { id: 'animal', label: '동물' },
  { id: 'menu', label: '메뉴' },
  { id: 'staff', label: '직원' },
  { id: 'town', label: '마을' },
] as const;
export type MenuId = (typeof MENU_BUTTONS)[number]['id'];

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// 이야기 그림 (없으면 빈 목록)
const storyPics = import.meta.glob('../../assets/story/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

export class Ui {
  private dateEl: HTMLElement;
  private weekFill: HTMLElement;
  private coinsEl: HTMLElement;
  private ideasEl: HTMLElement;
  private ideasNum: HTMLElement;
  private lastIdeas = -1;
  private lvEl: HTMLElement;
  private lvNum: HTMLElement;
  private lvFill: HTMLElement;
  private lastXp = '';
  private goalEl: HTMLElement;
  private toastEl: HTMLElement;
  private labelLayer: HTMLElement;
  private modalLayer: HTMLElement;
  private loadingEl: HTMLElement;
  private loadingText: HTMLElement;
  private speedBtns: { speed: Speed; b: HTMLButtonElement }[] = [];
  private lastDate = '';
  private lastCoins = -1;
  private toastTimer = 0;
  private labels = new Map<string, HTMLElement>();
  private labelClicks = new Map<string, () => void>();
  onMenu: (id: MenuId) => void = () => {};

  constructor(
    private root: HTMLElement,
    private clock: Clock,
    private state: GameState,
  ) {
    root.innerHTML = `
      <div class="labels" data-ref="labels"></div>
      <header class="topbar wood">
        <div class="date-box plaque">
          <div class="date" data-ref="date"></div>
          <div class="week-bar"><div class="week-fill" data-ref="weekFill"></div></div>
          <div class="lv-chip" data-ref="lv" title="목장 레벨 (시간과 판매로 오름)">Lv <b data-ref="lvNum"></b><span class="lv-bar"><i data-ref="lvFill"></i></span></div>
        </div>
        <div class="coins plaque"><span class="coin-icon"></span><span data-ref="coins"></span>
          <div class="ideas hide" data-ref="ideasBox" title="아이디어 (손님이 만족하면 생김)">아이디어 <b data-ref="ideas"></b></div>
        </div>
        <div class="speeds" data-ref="speeds"></div>
      </header>
      <div class="goal" data-ref="goal"></div>
      <nav class="bottombar wood" data-ref="menu"></nav>
      <div class="toast" data-ref="toast"></div>
      <div class="modals" data-ref="modals"></div>
      <div class="loading" data-ref="loading"><div class="loading-box"><span class="loading-dots"><i></i><i></i><i></i></span><span data-ref="loadingText"></span></div></div>
    `;
    const ref = (name: string) => root.querySelector<HTMLElement>(`[data-ref="${name}"]`)!;
    this.dateEl = ref('date');
    this.weekFill = ref('weekFill');
    this.coinsEl = ref('coins');
    this.ideasEl = ref('ideasBox');
    this.ideasNum = ref('ideas');
    this.lvEl = ref('lv');
    this.lvNum = ref('lvNum');
    this.lvFill = ref('lvFill');
    this.goalEl = ref('goal');
    this.goalEl.addEventListener('click', () => this.onGoal());
    this.toastEl = ref('toast');
    this.labelLayer = ref('labels');
    this.modalLayer = ref('modals');
    this.loadingEl = ref('loading');
    this.loadingText = ref('loadingText');

    for (const { speed, label, title } of SPEEDS) {
      const b = document.createElement('button');
      b.className = 'speed-btn';
      b.textContent = label;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.addEventListener('click', () => {
        this.clock.setSpeed(speed);
        this.paintSpeed();
      });
      ref('speeds').appendChild(b);
      this.speedBtns.push({ speed, b });
    }
    this.paintSpeed();

    for (const { id, label } of MENU_BUTTONS) {
      const b = document.createElement('button');
      b.className = 'menu-btn';
      b.dataset.id = id;
      b.textContent = label;
      b.addEventListener('click', () => this.onMenu(id));
      ref('menu').appendChild(b);
    }
  }

  /** 아직 안 열린 메뉴 버튼을 흐리게 */
  private lastLocked = '';
  setLocked(ids: string[]) {
    if (ids.join() === this.lastLocked) return;
    this.lastLocked = ids.join();
    this.ideasEl.classList.toggle('hide', ids.includes('build'));
    this.root.querySelectorAll<HTMLElement>('.menu-btn').forEach((b) => b.classList.toggle('locked', ids.includes(b.dataset.id!)));
  }

  private paintSpeed() {
    for (const { speed, b } of this.speedBtns) b.classList.toggle('on', speed === this.clock.speed);
  }

  refresh() {
    const d = this.clock.date;
    const text = formatDate(d);
    if (text !== this.lastDate) {
      this.dateEl.textContent = text;
      this.lastDate = text;
    }
    this.weekFill.style.width = `${(d.weekProgress * 100).toFixed(1)}%`;
    if (this.state.coins !== this.lastCoins) {
      this.coinsEl.textContent = this.state.coins.toLocaleString('ko-KR');
      this.lastCoins = this.state.coins;
    }
    const xpKey = `${this.state.level}/${this.state.xp}`;
    if (xpKey !== this.lastXp) {
      this.lastXp = xpKey;
      this.lvNum.textContent = String(this.state.level);
      this.lvFill.style.width = `${Math.min(100, (this.state.xp / xpToNext(this.state.level)) * 100).toFixed(1)}%`;
    }
    if (this.state.ideas !== this.lastIdeas) {
      this.ideasNum.textContent = String(this.state.ideas);
      this.lastIdeas = this.state.ideas;
    }
  }

  /** 할 일 줄을 눌렀을 때 (이야기가 끝나면 목표 창) */
  onGoal: () => void = () => {};

  setGoal(text: string) {
    if (this.goalEl.textContent === text) return;
    this.goalEl.textContent = text;
    this.goalEl.classList.toggle('show', !!text);
  }

  /** 레벨이 오르면 Lv 칸이 반짝 */
  flashLevel() {
    this.lvEl.classList.remove('up');
    void this.lvEl.offsetWidth;
    this.lvEl.classList.add('up');
  }

  toast(text: string, ms = 1400) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }

  // ---------- 캔버스 위 글자 (이름표, 말풍선) ----------

  /** 360×640 화면 좌표에 글자를 붙임. 매 프레임 불러서 위치를 맞춤 */
  label(id: string, text: string, x: number, y: number, cls = 'tag', onClick?: () => void) {
    let el = this.labels.get(id);
    if (!el) {
      el = document.createElement('div');
      // 누를 수 있는 이름표 (젖소 머리 위 '우유 짜기' 등).
      // 손을 뗀 뒤(click)에 처리: 누르는 순간 이름표가 사라지면 폰이 '손 뗌'을 놓쳐서 이후 터치가 전부 안 먹었음
      el.addEventListener('click', (e) => {
        const f = this.labelClicks.get(id);
        if (!f || this.modalOpen) return;
        e.stopPropagation();
        f();
      });
      this.labelLayer.appendChild(el);
      this.labels.set(id, el);
    }
    if (onClick) {
      this.labelClicks.set(id, onClick);
      cls += ' tap';
    } else this.labelClicks.delete(id);
    if (el.dataset.text !== text) {
      el.textContent = text;
      el.dataset.text = text;
    }
    if (el.className !== `lbl ${cls}`) el.className = `lbl ${cls}`;
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
  }

  /** 아래 버튼 하나를 반짝여서 누르라고 알림 */
  private pulsed: string | null = null;
  pulseMenu(id: string | null) {
    if (id === this.pulsed) return;
    this.pulsed = id;
    this.root.querySelectorAll<HTMLElement>('.menu-btn').forEach((b) => b.classList.toggle('guide-on', b.dataset.id === id));
  }

  /** 눌러야 할 곳 위에 통통 튀는 화살표. 없으면 null */
  guide(at: { x: number; y: number } | null) {
    if (!at) return this.removeLabel('guide');
    this.label('guide', '▼', at.x, at.y, 'guide');
  }

  removeLabel(id: string) {
    this.labels.get(id)?.remove();
    this.labels.delete(id);
    this.labelClicks.delete(id);
  }

  clearLabels() {
    for (const el of this.labels.values()) el.remove();
    this.labels.clear();
    this.labelClicks.clear();
    this.labelLayer.querySelectorAll('.pop').forEach((e) => e.remove());
  }

  /** 위로 떠오르며 사라지는 글자 (+1 우유, ♥ 등) */
  pop(text: string, x: number, y: number, cls = '') {
    const el = document.createElement('div');
    el.className = `pop ${cls}`;
    el.textContent = text;
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
    this.labelLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 1100);
  }

  // ---------- 장소 옮기는 중 ----------

  /** 다음 장면이 다 그려질 때까지 덮어 두는 '들어가는 중…' 화면. null이면 걷음 */
  loading(text: string | null) {
    if (text) this.loadingText.textContent = text;
    this.loadingEl.classList.toggle('show', !!text);
  }

  // ---------- 창 ----------

  get modalOpen() {
    return this.modalLayer.childElementCount > 0;
  }

  /** 제목 + 내용 + 버튼 창. 열려 있는 동안 시간이 멈춤 */
  panel(title: string, body: string | HTMLElement, buttons: PanelButton[] = [], opts: { closeLabel?: string; onClose?: () => void } = {}) {
    this.clock.hold();
    const wrap = document.createElement('div');
    wrap.className = 'modal-bg';
    const box = document.createElement('div');
    box.className = 'panel';
    box.innerHTML = `<div class="panel-title">${esc(title)}</div><div class="panel-body"></div><div class="panel-btns"></div>`;
    const bodyEl = box.querySelector<HTMLElement>('.panel-body')!;
    if (typeof body === 'string') bodyEl.innerHTML = body;
    else bodyEl.appendChild(body);
    const close = () => {
      if (!wrap.isConnected) return;
      wrap.remove();
      this.clock.release();
      opts.onClose?.();
    };
    const btns = box.querySelector<HTMLElement>('.panel-btns')!;
    for (const b of buttons) {
      const el = document.createElement('button');
      el.className = `btn${b.primary ? ' primary' : ''}`;
      el.textContent = b.label;
      el.disabled = !!b.disabled;
      el.addEventListener('click', () => {
        if (b.onClick() !== false) close();
      });
      btns.appendChild(el);
    }
    const x = document.createElement('button');
    x.className = 'btn';
    x.textContent = opts.closeLabel ?? '닫기';
    x.addEventListener('click', close);
    btns.appendChild(x);
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) close();
    });
    wrap.appendChild(box);
    this.modalLayer.appendChild(wrap);
    return { close, body: bodyEl };
  }

  /** 대사 창. 눌러서 넘기고, 건너뛰기도 됨. 다 보면 끝남 */
  dialog(lines: StoryLine[]): Promise<void> {
    if (!lines.length) return Promise.resolve();
    this.clock.hold();
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'dialog-bg';
      wrap.innerHTML = `
        <div class="dialog">
          <div class="dialog-pic"></div>
          <div class="dialog-who"></div>
          <div class="dialog-text"></div>
          <div class="dialog-foot"><button class="skip">건너뛰기</button><span class="next">눌러서 계속 ▼</span></div>
        </div>`;
      const who = wrap.querySelector<HTMLElement>('.dialog-who')!;
      const text = wrap.querySelector<HTMLElement>('.dialog-text')!;
      const pic = wrap.querySelector<HTMLElement>('.dialog-pic')!;
      let i = 0;
      const show = () => {
        who.textContent = lines[i].who;
        who.style.visibility = lines[i].who ? 'visible' : 'hidden';
        text.textContent = lines[i].text;
        const p = lines[i].pic;
        pic.style.display = p ? '' : 'none';
        if (p && pic.dataset.pic !== p) {
          pic.dataset.pic = p;
          // 주인공마다 다른 그림이 있으면 그걸 씀 (story_bus_girl 처럼)
          const at = (n: string) => storyPics[`../../assets/story/${n}.png`];
          const url = at(`${p}_${this.state.hero}`) ?? at(p);
          // 그림이 아직 없으면 이름이 적힌 네모 (CLAUDE.md)
          pic.innerHTML = url ? `<img src="${url}" alt="" onload="this.classList.toggle('tall', this.naturalHeight > this.naturalWidth)" />` : `<div class="pic-missing">${esc(p)}_${esc(this.state.hero)}.png</div>`;
        }
      };
      const end = () => {
        wrap.remove();
        this.clock.release();
        resolve();
      };
      wrap.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).classList.contains('skip')) return end();
        i++;
        if (i >= lines.length) end();
        else show();
      });
      show();
      this.modalLayer.appendChild(wrap);
    });
  }

  /** 처음 시작할 때 주인공 고르기. 고른 id를 돌려줌 */
  chooseHero(options: { id: string; name: string; color: string; img: string | null }[]): Promise<string> {
    this.clock.hold();
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'modal-bg hero-pick';
      wrap.innerHTML = `
        <div class="panel">
          <div class="panel-title">어떤 아이로 할까요?</div>
          <div class="panel-body"><div class="hero-cards"></div><p class="muted hero-note">나중에 바꾸려면 '처음부터 다시 하기'를 해야 해요.</p></div>
        </div>`;
      const cards = wrap.querySelector<HTMLElement>('.hero-cards')!;
      for (const o of options) {
        const b = document.createElement('button');
        b.className = 'hero-card';
        b.innerHTML = o.img
          ? `<img src="${o.img}" alt="" /><span>${esc(o.name)}</span>`
          : `<div class="hero-box" style="background:${o.color}"></div><span>${esc(o.name)}</span>`;
        b.addEventListener('click', () => {
          wrap.remove();
          this.clock.release();
          resolve(o.id);
        });
        cards.appendChild(b);
      }
      this.modalLayer.appendChild(wrap);
    });
  }

  /** 이름 짓기 */
  askName(title: string, suggestion: string): Promise<string> {
    this.clock.hold();
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'modal-bg';
      wrap.innerHTML = `
        <div class="panel">
          <div class="panel-title">${esc(title)}</div>
          <div class="panel-body"><input class="name-input" maxlength="8" /></div>
          <div class="panel-btns"><button class="btn primary">이걸로 할래</button></div>
        </div>`;
      const input = wrap.querySelector<HTMLInputElement>('input')!;
      input.value = suggestion;
      const done = () => {
        const name = input.value.trim() || suggestion;
        wrap.remove();
        this.clock.release();
        resolve(name);
      };
      wrap.querySelector('button')!.addEventListener('click', done);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') done();
      });
      this.modalLayer.appendChild(wrap);
      input.focus();
      input.select();
    });
  }
}
