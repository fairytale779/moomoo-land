// 장면들이 함께 쓰는 것: 시간, 게임 상태, HTML 화면, 장소 이동, 이야기 진행.
import type Phaser from 'phaser';
import type { Clock } from '../core/clock';
import { advance } from '../core/rules';
import type { GameState, Place } from '../core/state';
import { currentStep, goalText, inStory, milkStock, storyEvent, markLinesShown, pendingLines, stepIndex } from '../core/story';
import { openReport } from '../ui/screens';
import { freeGoalLine, openContest, openGradeUp, openPostcard } from '../ui/goals';
import { checkGrade } from '../core/grade';
import { rewardFor } from '../core/level';
import { monthNow, updatePostcard } from '../core/postcard';
import { snack, story } from '../core/data';
import { hasLab } from '../core/farm';
import type { Ui } from '../ui/ui';
import { FREE_SNACK, start } from '../core/data';
import type { Music, Sfx } from '../ui/music';

const LOADING: Record<Place, string> = {
  farm: '농장으로 가는 중…',
  town: '마을로 나가는 중…',
  shop: '상점에 들어가는 중…',
};

export interface GoOptions {
  townX?: number;
}

export class Ctx {
  game!: Phaser.Game;
  constructor(
    public clock: Clock,
    public state: GameState,
    public ui: Ui,
  ) {}

  private goRetry = 0;

  /** 배경음악과 효과음 (main.ts가 넣어 줌) */
  sound: Music | null = null;
  sfx(name: Sfx) {
    this.sound?.sfx(name);
  }

  /** 다음에 농장에 들어가면 짓기 창을 엶 */
  wantBuild = false;

  /** 매 프레임: 실제 흐른 시간만큼 게임 시간과 농장을 진행. 흐른 게임 초를 돌려줌 */
  step(realDeltaMs: number): number {
    const dt = this.clock.tick(realDeltaMs / 1000);
    advance(this.state, dt);
    this.ui.refresh();
    this.ui.setLocked(this.locked());
    // 우유 모으기: 창고 개수가 바뀌면 할 일 줄을 고치고, 다 모이면 매점 이야기로
    if (inStory(this.state, 'plenty')) {
      const n = milkStock(this.state);
      if (n !== this.lastStock) {
        this.lastStock = n;
        this.ui.setGoal(goalText(this.state));
        if (n >= start.plentyMilk) this.emit('milk:plenty');
      }
    }
    this.checkLevel();
    // 달이 바뀌면 정산표
    // (닫을 때 지움. 보는 중에 껐다 켜도 다시 나오게)
    if (this.state.report && !this.reportOpen && !this.busy && !this.storyRunning) {
      const r = this.state.report;
      this.reportOpen = true;
      openReport(this, r, () => {
        this.reportOpen = false;
        if (this.state.report === r) this.state.report = null;
        this.emit('report:seen');
      });
    }
    this.updateGoals();
    return dt;
  }

  /** 이야기가 끝난 뒤: 엽서 숙제 상 주기, 새 엽서·대회 알림, 할 일 줄 */
  private updateGoals() {
    const s = this.state;
    if (s.story.step < stepIndex('free')) return;
    const news = updatePostcard(s);
    for (const d of news.done) {
      this.ui.toast(`엽서 숙제 완료! +${d.coins}코인`, 1800);
      this.sfx('coin');
    }
    if (news.bonus) {
      this.ui.toast(`엽서 숙제를 다 했어요! +${news.bonus.coins}코인${news.bonus.snack ? ` · ${snack(news.bonus.snack).name} 1개` : ''}`, 2600);
      this.sfx('heart');
    }
    if (!this.storyRunning) this.ui.setGoal(freeGoalLine(s));
    // 정산표 → 돼지 이야기 → 등급 → 새 엽서 → 대회 순서로 하나씩
    if (this.busy || this.storyRunning || s.report) return;
    const pig = story.events.find((e) => e.id === 'pig');
    if (!s.pig && pig && monthNow(s) >= pig.month) {
      this.storyRunning = true;
      void this.ui.dialog(pig.lines).then(() => {
        s.pig = true;
        this.storyRunning = false;
        this.ui.setLocked(this.locked());
        this.ui.pulseMenu(hasLab(s) ? 'menu' : 'build');
      });
      return;
    }
    const c = s.contest;
    const up = checkGrade(s);
    if (up) openGradeUp(this, up);
    else if (s.postcard && !s.postcard.seen) {
      s.postcard.seen = true;
      openPostcard(this, () => {});
    } else if (c && !c.entered && !c.seen && c.month === monthNow(s)) {
      c.seen = true;
      openContest(this);
    }
  }

  private lastLevel = -1;
  /** 레벨이 오르면 Lv 칸이 반짝이고 선물 알림 (창은 안 띄움, 흐름을 안 끊게) */
  private checkLevel() {
    const lv = this.state.level;
    if (this.lastLevel < 0 || lv < this.lastLevel) this.lastLevel = lv;
    if (lv === this.lastLevel) return;
    for (let l = this.lastLevel + 1; l <= lv; l++) {
      const r = rewardFor(l);
      const gift = 'ideas' in r ? `아이디어 ${r.ideas}개` : 'snack' in r ? `${snack(r.snack).name} ${r.amount}개` : `${r.coins}코인`;
      this.ui.toast(`목장 레벨 ${l}! 선물: ${gift}`, 2200);
    }
    this.lastLevel = lv;
    this.ui.flashLevel();
    this.sfx('build');
  }

  private reportOpen = false;
  private lastStock = -1;

  /** 장소를 몇 번 다시 열어도 안 될 때 (main.ts가 저장하고 새로고침) */
  onStuck: () => void = () => location.reload();

  /** 장면이 다 그려졌다고 알림 (각 장면 create 끝에서) */
  ready(place: Place) {
    if (place !== this.state.place) return;
    this.loaded = place;
    window.clearTimeout(this.goRetry);
    this.goTries = 0;
    this.ui.loading(null);
  }
  private goTries = 0;

  /** 아직 안 열린 아래 버튼. 짓기는 이야기에서 매점을 지을 차례가 되면 열림 */
  locked(): string[] {
    const out = ['staff'];
    if (!this.state.pig) out.push('menu');
    if (this.state.story.step < stepIndex('build')) out.push('build');
    return out;
  }

  /** 장소 이동 */
  go(place: Place, opts: GoOptions = {}) {
    const s = this.state;
    if (opts.townX !== undefined) s.townX = opts.townX;
    s.place = place;
    if (!s.visited.includes(place)) s.visited.push(place);
    if (place === 'farm') for (const a of s.animals) a.onFarm = true;
    this.ui.clearLabels();
    // 앞 장소의 HTML 버튼(상점 계산대, 짓기 줄)이 남지 않게
    document.querySelectorAll('.shop-ui, .build-ui').forEach((e) => e.remove());
    // 상점은 신비한 곡, 농장과 마을은 목장 곡
    this.sound?.setTrack(place === 'shop' ? 'shop' : 'farm');
    // 다 그려질 때까지 '들어가는 중…'으로 덮음 (금방 끝나면 안 보임)
    this.ui.loading(LOADING[place]);
    this.goTries = 0;
    this.openScene(place);
    this.emit(`enter:${place}`);
  }

  /** 장면을 열고, 1.5초 안에 다 안 그려지면 다시 열어 봄. 세 번 안 되면 저장하고 새로고침 */
  openScene(place: Place) {
    this.loaded = null;
    // 타이머를 먼저 걸어 둠 (장면이 바로 그려지면 ready()가 곧장 지움)
    const check = () => {
      if (this.state.place !== place || this.loaded === place) return;
      // 다른 앱을 보는 중이면 화면이 안 그려지니 돌아올 때까지 기다림
      if (document.hidden) return void (this.goRetry = window.setTimeout(check, 1500));
      this.goTries++;
      if (this.goTries >= 3) return this.onStuck();
      this.ui.loading('잠깐만요, 다시 불러오는 중…');
      for (const key of ['farm', 'town', 'shop']) this.game.scene.stop(key);
      this.openScene(place);
    };
    window.clearTimeout(this.goRetry);
    this.goRetry = window.setTimeout(check, 1500);
    for (const key of ['farm', 'town', 'shop']) {
      if (key !== place && this.game.scene.isActive(key)) this.game.scene.stop(key);
    }
    this.game.scene.start(place);
  }
  /** 다 그려진 장소 (그리는 중이면 null) */
  private loaded: Place | null = null;
  private reopens = 0;

  /** 지금 장소를 처음부터 다시 그림 (장면에서 오류가 계속 날 때) */
  reopen() {
    if (this.loaded !== this.state.place) return; // 이미 다시 여는 중
    // 다시 그려도 오류가 계속되면 저장하고 새로고침
    if (++this.reopens >= 3) return this.onStuck();
    this.ui.clearLabels();
    document.querySelectorAll('.shop-ui, .build-ui').forEach((e) => e.remove());
    this.ui.loading('잠깐만요, 다시 불러오는 중…');
    this.goTries = 1;
    this.openScene(this.state.place);
  }

  visit(spot: string) {
    if (!this.state.visited.includes(spot)) this.state.visited.push(spot);
  }

  /** 이야기 조건 알림. 단계가 넘어가면 대사를 보여줌 */
  emit(event: string) {
    // 처음 받은 딸기, 공짜 건초가 아닌 간식을 먹이면 'feed:other'
    if (/^feed:/.test(event) && event !== 'feed:other' && event !== 'feed:strawberry' && event !== `feed:${FREE_SNACK}`) this.emit('feed:other');
    if (storyEvent(this.state, event)) this.runStory();
  }

  /** 화살표로 가리킬 것. 목표가 다른 장소면 그쪽으로 가는 길을 가리킴 */
  guideHere(): string | null {
    if (!this.state.story.linesShown || this.busy) return null;
    const target = currentStep(this.state).target;
    if (!target) return null;
    const [place, thing] = target.split(':');
    const here = this.state.place;
    if (place === here) return thing ?? null;
    if (here === 'farm') return 'exit';
    if (here === 'shop') return 'door';
    return place === 'farm' ? 'farmgate' : place; // 마을에서는 그 건물
  }

  /** 아직 안 본 대사가 있으면 보여주고, 할 일 줄을 갱신 */
  private storyRunning = false;
  async runStory() {
    this.ui.setGoal(goalText(this.state));
    if (this.storyRunning) return;
    this.storyRunning = true;
    // 대사를 보는 사이 단계가 또 넘어갈 수 있어서, 볼 대사가 없을 때까지 반복
    for (;;) {
      const step = this.state.story.step;
      const lines = pendingLines(this.state);
      if (!lines.length) {
        markLinesShown(this.state);
        break;
      }
      await this.ui.dialog(lines);
      if (this.state.story.step === step) markLinesShown(this.state);
      this.ui.setGoal(goalText(this.state));
    }
    this.storyRunning = false;
  }

  storyScene(): string | undefined {
    return this.state.story.linesShown ? currentStep(this.state).scene : undefined;
  }

  /** 대사나 창이 떠 있으면 장면 조작을 막음 */
  get busy() {
    return this.ui.modalOpen;
  }
}
