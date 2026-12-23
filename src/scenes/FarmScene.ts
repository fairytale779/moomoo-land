import Phaser from 'phaser';
import { animalKind, building, customer, hero, start } from '../core/data';
import type { Customer } from '../core/data';
import { openMenuLab } from '../ui/menu';
import { customerPool, serve } from '../core/customers';
import { canPlace, cellsOf, decorLine, charmMultAt, COLS, ENTRANCE_COL, isPath, moveBuilding, placeBuilding, placedAt, refundOf, removeBuilding, routeTo, rowsOf, shopsOf, visitBonus, waitFactorAt } from '../core/farm';
import { collectField, harvest, productName } from '../core/rules';
import type { Placed } from '../core/state';
import { openAnimalPanel, openBuildList, openCrate, openStall, openStorage } from '../ui/screens';
import { CowView, Player } from './actors';
import { hd, hdTile, setupCamera, heroMissing, makeBox } from './art';
import type { Ctx } from './ctx';
import { Guest, type Point } from './guests';
import { BOTTOM_BAR_H, GAME_H, GAME_W, HD, TILE, TOP_BAR_H } from './layout';

// 농장 칸 위치. 세로 칸 수는 땅을 넓히면 바뀜 (create에서 다시 잼)
const FW = COLS * TILE;
const FX = Math.floor((GAME_W - FW) / 2);
let ROWS = 8;
let FH = ROWS * TILE;
let FY = 0;
let EXIT_Y = 0;
function layoutRows(rows: number) {
  ROWS = rows;
  FH = ROWS * TILE;
  FY = TOP_BAR_H + Math.floor((GAME_H - TOP_BAR_H - BOTTOM_BAR_H - FH) / 2);
  EXIT_Y = FY + FH + 14;
}
/** 대문: 입구 길 칸 바로 아래 */
const GATE = { x: FX + (ENTRANCE_COL + 0.5) * TILE, w: 56 };
/** 길 폭 (칸보다 좁게, 오솔길처럼) */
const TRAIL = 26;
/** 울타리 그림 높이 */
const FENCE_H = 29;
/** 그림 발 위치를 칸 아래에서 얼마나 내릴지 (그림마다 아래 여백이 달라서) */
const FOOT: Record<string, number> = { barn: 4, berryfield: 2, stall: 2 };
/** 들고 있는 젖소 발이 울타리 아래로 안 나가게 (잡은 곳에서 발까지) */
const COW_GRAB_DROP = 46;

/** 칸 가운데, 사람이 서는 발 위치 */
const stand = (c: number, r: number): Point => ({ x: FX + c * TILE + TILE / 2, y: FY + r * TILE + TILE / 2 + 14 });

/** 짓기 모드: 새로 놓기, 고르기, 옮기기 */
type Mode =
  | { kind: 'new'; id: string; c?: number; r?: number }
  | { kind: 'pick' }
  | { kind: 'move'; uid: string; c?: number; r?: number };

/** 내 농장 */
export class FarmScene extends Phaser.Scene {
  private player!: Player;
  private cows: CowView[] = [];
  private kid: { obj: Phaser.GameObjects.Image; said: boolean; t: number } | null = null;
  private views = new Map<string, Phaser.GameObjects.Image>();
  private guests: Guest[] = [];
  private spawnT = 0;
  private mode: Mode | null = null;
  private grid?: Phaser.GameObjects.Graphics;
  private ghost?: Phaser.GameObjects.Image;
  private buildBar: HTMLElement | null = null;

  constructor(private ctx: Ctx) {
    super('farm');
  }

  create() {
    // 앞 장소의 이름표가 남지 않게 (장소 이동은 앞 장면이 한 번 더 그린 뒤에 일어남)
    this.ctx.ui.clearLabels();
    this.cows = [];
    this.kid = null;
    this.guests = [];
    this.views.clear();
    this.mode = null;
    layoutRows(rowsOf(this.ctx.state));
    this.spawnT = start.customerEverySeconds - 4; // 들어오면 곧 첫 손님
    setupCamera(this);
    this.drawGround();
    this.drawPlaced();
    this.events.once('shutdown', () => this.endBuild());

    const fromTown = this.ctx.state.story.step > 0;
    this.player = new Player(this, fromTown ? GATE.x : FX + TILE * 2.5, fromTown ? FY + FH - 10 : FY + TILE * 3, {
      x1: 12,
      y1: TOP_BAR_H + 30,
      x2: GAME_W - 12,
      y2: GAME_H - BOTTOM_BAR_H - 6,
    }, this.ctx.state.hero);

    // 젖소들 (도착한 아이들은 축사 앞 들판에 풀어둠)
    const area = { x1: FX + 34, y1: FY + TILE * 3 + 50, x2: FX + FW - 34, y2: FY + FH - 6 };
    this.ctx.state.animals.forEach((a, i) => {
      const cv = new CowView(this, a, GATE.x + (i % 2 ? 1 : -1) * 30 * i, FY + FH - 30 - i * 8, area);
      // 짧게 누르면 정보 창, 꾹 누르거나 끌면 들어 올림 (손을 떼면 내려놓음)
      cv.img.on('pointerdown', (p: Phaser.Input.Pointer) => {
        if (this.mode || this.ctx.busy || this.press || !this.onCanvas(p)) return;
        this.press = { cv, p, x: p.x, y: p.y, t: 0, lifted: false };
      });
      this.cows.push(cv);
    });
    this.cowArea = { x1: FX + 24, y1: FY + 40, x2: FX + FW - 24, y2: FY + FH - 6 };
    this.press = null;
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.releaseCow(p));

    // 바닥 누르면 걷기, 꾹 누르고 있으면 손가락을 따라 걸음 (짓기 중이면 칸 고르기)
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (this.ctx.busy || !this.onCanvas(p)) return;
      if (this.mode) return this.tapCell(p.worldX, p.worldY);
      if (over.length) return;
      this.player.steerBy(p);
    });

    this.checkRoutes();
    this.ctx.ready('farm');
    this.ctx.runStory();
    if (this.ctx.wantBuild) {
      this.ctx.wantBuild = false;
      this.openBuild();
    }
  }

  /** 게임 화면을 직접 누른 것인지 (위에 얹은 버튼이나 글자를 누른 건 무시) */
  private onCanvas(p: Phaser.Input.Pointer) {
    return !p.downElement || p.downElement === this.game.canvas;
  }

  private drawGround() {
    hdTile(this, 0, 0, GAME_W, GAME_H, 'tile_grass_b').setDepth(-1001);
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) hd(this.add.image(FX + c * TILE, FY + r * TILE, 'tile_grass_a').setOrigin(0, 0).setDepth(-1000));
    this.drawFence();
  }

  /** 나무 울타리. 아래쪽 가운데는 마을 가는 길로 뚫려 있음 */
  private drawFence() {
    const left = FX - 8;
    const right = FX + FW + 8;
    const rail = (x1: number, x2: number, bottom: number) =>
      hdTile(this, x1, bottom - FENCE_H, x2 - x1, FENCE_H, 'fence_h').setDepth(bottom);
    rail(left, right, FY + 6);
    rail(left, GATE.x - GATE.w / 2, FY + FH + 12);
    rail(GATE.x + GATE.w / 2, right, FY + FH + 12);
    // 옆 울타리: 기둥을 줄지어 세움
    for (let y = FY + 24; y <= FY + FH; y += 24) {
      hd(this.add.image(left + 4, y, 'fence_post').setOrigin(0.5, 1).setDepth(y));
      hd(this.add.image(right - 4, y, 'fence_post').setOrigin(0.5, 1).setDepth(y));
    }
  }

  // ---------- 놓인 시설 ----------

  /** 시설 그림 이름. 밭은 자란 정도에 따라 */
  private textureOf(p: Placed): string {
    const b = building(p.id);
    let key = b.sprite ?? '';
    if (b.grows) key = `berryfield_${p.ready ? 3 : (p.growth ?? 0) < 0.15 ? 0 : (p.growth ?? 0) < 0.6 ? 1 : 2}`;
    if (key && this.textures.exists(key)) return key;
    // 그림이 없으면 단색 네모 (CLAUDE.md)
    const box = `box_${p.id}`;
    if (!this.textures.exists(box)) makeBox(this, box, b.w * TILE * HD - 8, b.h * TILE * HD - 8, '#c9b48a');
    return box;
  }

  private place(img: Phaser.GameObjects.Image, id: string, c: number, r: number) {
    const b = building(id);
    if (id === 'path') return img.setOrigin(0, 0).setPosition(FX + c * TILE, FY + r * TILE).setDepth(-999);
    const bottom = FY + (r + b.h) * TILE;
    return img.setOrigin(0.5, 1).setPosition(FX + (c + b.w / 2) * TILE, bottom + (FOOT[id] ?? 0)).setDepth(bottom);
  }

  /** 놓인 시설을 전부 다시 그림 (짓거나 옮긴 뒤) */
  private drawPlaced() {
    for (const [uid, img] of this.views) {
      img.destroy();
      this.ctx.ui.removeLabel(`b-${uid}`);
    }
    this.views.clear();
    for (const p of this.ctx.state.placed) {
      const img = this.place(hd(this.add.image(0, 0, this.textureOf(p))), p.id, p.c, p.r);
      // 길은 네모 그림 대신 이어진 오솔길로 그림 (drawTrails)
      if (p.id === 'path') img.setVisible(false);
      else img.setInteractive().on('pointerdown', () => !this.mode && !this.ctx.busy && this.tapBuilding(p));
      this.views.set(p.uid, img);
    }
    this.drawTrails();
  }

  private trail: Phaser.GameObjects.GameObject[] = [];

  /** 길 칸들을 좁은 흙길로 이어 그림. 옆 칸도 길이면 그쪽으로 이어짐. 입구 칸은 대문 밖까지 */
  private drawTrails() {
    for (const o of this.trail) o.destroy();
    this.trail = [];
    const s = this.ctx.state;
    const m = (TILE - TRAIL) / 2;
    const rects: [number, number, number, number][] = [];
    for (const p of s.placed) {
      if (p.id !== 'path') continue;
      const x = FX + p.c * TILE;
      const y = FY + p.r * TILE;
      rects.push([x + m, y + m, TRAIL, TRAIL]);
      if (isPath(s, p.c, p.r - 1)) rects.push([x + m, y, TRAIL, m]);
      if (isPath(s, p.c, p.r + 1) || (p.c === ENTRANCE_COL && p.r === ROWS - 1)) rects.push([x + m, y + TILE - m, TRAIL, m]);
      if (isPath(s, p.c - 1, p.r)) rects.push([x, y + m, m, TRAIL]);
      if (isPath(s, p.c + 1, p.r)) rects.push([x + TILE - m, y + m, m, TRAIL]);
    }
    // 대문 밖 마을 가는 길
    rects.push([GATE.x - TRAIL / 2, FY + FH, TRAIL, GAME_H - FY - FH]);
    // 테두리: 조금 큰 진한 흙색을 먼저 깔고 그 위에 흙 그림
    const edge = this.add.graphics().setDepth(-999.5);
    edge.fillStyle(0xa8743f, 1);
    for (const [x, y, w, h] of rects) edge.fillRect(x - 2, y - 2, w + 4, h + 4);
    this.trail.push(edge);
    for (const [x, y, w, h] of rects) {
      const t = hdTile(this, x, y, w, h, 'path').setDepth(-999);
      t.setTilePosition(x * HD, y * HD); // 이웃 조각과 무늬가 이어지게
      this.trail.push(t);
    }
  }

  /** 시설 앞으로 걸어가서 쓰기 */
  private tapBuilding(p: Placed) {
    const b = building(p.id);
    const front = { x: FX + (p.c + b.w / 2) * TILE, y: FY + (p.r + b.h) * TILE + 8 };
    const ui = this.ctx.ui;
    this.walkThen(front.x, front.y, () => {
      if (b.capacity) openStorage(this.ctx);
      else if (p.id === 'crate')
        openCrate(this.ctx, (coins) => {
          ui.pop(`+${coins}코인`, front.x, FY + p.r * TILE, 'coin');
          this.ctx.sfx('coin');
          this.ctx.emit('sell');
        });
      else if (b.grows) this.tapField(p);
      else if (b.sells) openStall(this.ctx, !!routeTo(this.ctx.state, p), p.id);
      else if (b.lab) openMenuLab(this.ctx);
      else ui.toast(`${b.name}: ${b.effect}`, 2000);
    });
  }

  private walkThen(x: number, y: number, then: () => void) {
    if (this.ctx.busy) return;
    this.player.walkTo(x, y, then);
  }

  private tapField(p: Placed) {
    const got = collectField(this.ctx.state, p.uid);
    const b = building(p.id);
    if (got) {
      this.ctx.ui.pop(`딸기 +${got.amount}`, FX + (p.c + b.w / 2) * TILE, FY + p.r * TILE, 'good');
      this.ctx.sfx('pop');
    } else {
      this.ctx.ui.toast(`${b.name}: 자라는 중 ${Math.floor((p.growth ?? 0) * 100)}% · 한 달에 한 번 열려요`);
    }
  }

  // ---------- 젖소 ----------

  private press: { cv: CowView; p: Phaser.Input.Pointer; x: number; y: number; t: number; lifted: boolean } | null = null;
  /** 내려놓을 수 있는 곳 (울타리 안) */
  private cowArea = { x1: 0, y1: 0, x2: 0, y2: 0 };

  /** 누르고 있는 젖소: 0.3초 넘게 누르거나 끌면 들어 올리고, 들고 있으면 손가락을 따라옴 */
  private updatePress(realDt: number) {
    const pr = this.press;
    if (!pr) return;
    if (!pr.p.isDown || this.ctx.busy) return this.releaseCow(pr.p);
    pr.t += realDt;
    const w = pr.p.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    if (!pr.lifted && (pr.t > 0.3 || Math.hypot(pr.p.x - pr.x, pr.p.y - pr.y) > 16)) {
      pr.lifted = true;
      pr.cv.lift();
      this.ctx.ui.pop('음메?!', w.x, w.y - 8);
      this.ctx.sfx('moo');
    }
    if (pr.lifted) {
      const a = this.cowArea;
      pr.cv.carryTo(Phaser.Math.Clamp(w.x, a.x1, a.x2), Phaser.Math.Clamp(w.y, a.y1 - 40, a.y2 - COW_GRAB_DROP), realDt);
    }
  }

  private releaseCow(p: Phaser.Input.Pointer) {
    const pr = this.press;
    if (!pr || pr.p !== p) return;
    this.press = null;
    if (pr.lifted) {
      pr.cv.drop(this.cowArea);
      this.ctx.sfx('thump');
    }
    else if (!this.ctx.busy) this.tapCow(pr.cv);
  }

  /** 우유 짜기 (머리 위 '우유 짜기' 말풍선이나 정보 창 버튼) */
  private milkCow(cv: CowView) {
    const key = harvest(this.ctx.state, cv.animal);
    if (!key) return;
    this.ctx.ui.pop(`+1 ${productName(key)}`, cv.x, cv.footY - 64, 'good milk');
    this.ctx.sfx('milk');
    this.ctx.emit(`harvest:${key.split('.')[1]}`);
  }

  /** 젖소를 짧게 누르면: 정보 창 (우유 짜기, 쓰다듬기, 간식 주기) */
  private tapCow(cv: CowView) {
    if (this.ctx.busy) return;
    const a = cv.animal;
    cv.lookAt(this.player.x);
    openAnimalPanel(this.ctx, a, {
      onHarvest: () => this.milkCow(cv),
      onFed: (snackId) => {
        cv.hiccup();
        this.ctx.ui.pop('딸꾹!', cv.x, cv.y - 64);
        this.ctx.sfx('hiccup');
        this.time.delayedCall(1500, () => this.ctx.emit(`feed:${snackId}`));
      },
      onPet: () => {
        this.ctx.ui.pop('', cv.x, cv.y - 60, 'heart');
        this.ctx.sfx('heart');
      },
    });
  }

  /** 매점까지 길이 이어졌는지 이야기에 알림 */
  private checkRoutes() {
    const s = this.ctx.state;
    if (shopsOf(s).some((p) => routeTo(s, p))) this.ctx.emit('route:ok');
  }

  // ---------- 짓기 ----------

  /** 아래 '짓기' 버튼 */
  openBuild() {
    if (this.ctx.busy) return;
    this.endBuild();
    openBuildList(this.ctx, (id) => (id ? this.startMode({ kind: 'new', id }) : this.startMode({ kind: 'pick' })), {
      // 고치기(새 축사), 땅 넓히기: 그 자리에서 바로 바뀌니 장면을 다시 그림
      onChanged: (msg) => {
        this.ctx.sfx('build');
        this.ctx.ui.toast(msg, 2200);
        this.scene.restart();
      },
    });
  }

  private startMode(mode: Mode) {
    this.mode = mode;
    this.player.walkTo(this.player.x, this.player.y);
    if (!this.grid) {
      this.grid = this.add.graphics().setDepth(-998);
      this.grid.lineStyle(1, 0xffffff, 0.45);
      for (let c = 0; c <= COLS; c++) this.grid.lineBetween(FX + c * TILE, FY, FX + c * TILE, FY + FH);
      for (let r = 0; r <= ROWS; r++) this.grid.lineBetween(FX, FY + r * TILE, FX + FW, FY + r * TILE);
    }
    this.ghost?.destroy();
    this.ghost = undefined;
    // 옮기는 중인 시설은 흐리게
    for (const [uid, img] of this.views) img.setAlpha(mode.kind === 'move' && mode.uid === uid ? 0.35 : 1);
    this.drawBar();
  }

  private endBuild() {
    this.mode = null;
    for (const img of this.views.values()) img.setAlpha(1);
    this.grid?.destroy();
    this.grid = undefined;
    this.ghost?.destroy();
    this.ghost = undefined;
    this.buildBar?.remove();
    this.buildBar = null;
  }

  /** 지금 고른 시설 id (옮기는 중이면 그 시설) */
  private modeId(): string | null {
    const m = this.mode;
    if (!m || m.kind === 'pick') return null;
    if (m.kind === 'new') return m.id;
    return this.ctx.state.placed.find((p) => p.uid === m.uid)?.id ?? null;
  }

  private tapCell(wx: number, wy: number) {
    const m = this.mode!;
    const tc = Math.floor((wx - FX) / TILE);
    const tr = Math.floor((wy - FY) / TILE);
    if (tc < 0 || tr < 0 || tc >= COLS || tr >= ROWS) return;
    if (m.kind === 'pick') {
      const p = placedAt(this.ctx.state, tc, tr);
      if (p) this.drawBar(p);
      return;
    }
    const b = building(this.modeId()!);
    // 누른 칸이 시설의 왼쪽 아래가 되게, 밖으로 나가지 않게
    m.c = Math.max(0, Math.min(COLS - b.w, tc));
    m.r = Math.max(0, Math.min(ROWS - b.h, tr - (b.h - 1)));
    this.drawGhost();
    this.drawBar();
  }

  private ghostOk(): boolean {
    const m = this.mode;
    if (!m || m.kind === 'pick' || m.c === undefined || m.r === undefined) return false;
    return canPlace(this.ctx.state, this.modeId()!, m.c, m.r, m.kind === 'move' ? m.uid : undefined);
  }

  private drawGhost() {
    const m = this.mode;
    if (!m || m.kind === 'pick' || m.c === undefined || m.r === undefined) return;
    const id = this.modeId()!;
    const key = m.kind === 'move' ? this.views.get(m.uid)!.texture.key : this.textureOf({ uid: '', id, c: 0, r: 0 });
    this.ghost?.destroy();
    this.ghost = this.place(hd(this.add.image(0, 0, key)), id, m.c, m.r).setAlpha(0.75).setDepth(3000);
    if (!this.ghostOk()) this.ghost.setTint(0xff6b6b);
    if (id === 'path') this.ghost.setDepth(-997);
  }

  /** 짓기 중 아래에 뜨는 버튼 줄 */
  private drawBar(selected?: Placed) {
    this.buildBar?.remove();
    const m = this.mode!;
    const el = document.createElement('div');
    el.className = 'build-ui';
    const s = this.ctx.state;
    const add = (label: string, cls: string, on: () => void, disabled = false) => {
      const b = document.createElement('button');
      b.className = `btn ${cls}`;
      b.textContent = label;
      b.disabled = disabled;
      b.addEventListener('click', () => !this.ctx.busy && on());
      el.appendChild(b);
      return b;
    };
    const hint = document.createElement('div');
    hint.className = 'build-hint';
    el.appendChild(hint);
    if (m.kind === 'pick') {
      if (!selected) {
        hint.textContent = '옮기거나 없앨 시설을 누르세요';
      } else {
        const b = building(selected.id);
        const fixed = b.removable === false;
        hint.textContent = selected.id === 'path' ? '길' : b.name;
        add('옮기기', 'primary', () => this.startMode({ kind: 'move', uid: selected.uid }));
        add(fixed ? '없앨 수 없어요' : `없애기 +${refundOf(selected.id)}`, '', () => this.remove(selected), fixed);
      }
    } else {
      const id = this.modeId()!;
      const b = building(id);
      const placed = m.c !== undefined;
      hint.textContent = !placed ? `${b.name}: 놓을 칸을 누르세요` : this.ghostOk() ? `${b.name}: 여기에 놓을까요?` : '여기엔 놓을 수 없어요';
      if (m.kind === 'new') add(`짓기 · ${b.cost}코인`, 'primary', () => this.confirmNew(), !placed || !this.ghostOk());
      else add('여기로 옮기기', 'primary', () => this.confirmMove(), !placed || !this.ghostOk());
    }
    add('그만', 'done', () => this.endBuild());
    document.getElementById('ui')!.appendChild(el);
    this.buildBar = el;
  }

  private confirmNew() {
    const m = this.mode;
    if (!m || m.kind !== 'new' || m.c === undefined || m.r === undefined) return;
    const b = building(m.id);
    if (this.ctx.state.coins < b.cost) return this.ctx.ui.toast(`코인이 모자라요 (${b.cost - this.ctx.state.coins}코인 부족)`);
    const p = placeBuilding(this.ctx.state, m.id, m.c, m.r);
    if (!p) return;
    this.ctx.ui.pop(`-${b.cost}코인`, FX + (p.c + b.w / 2) * TILE, FY + p.r * TILE, 'coin');
    this.ctx.sfx('build');
    this.drawPlaced();
    this.ctx.emit(`build:${m.id}`);
    if (b.lab) {
      this.ctx.ui.toast('연구실 완성! 아래 메뉴 버튼이나 연구실을 눌러 메뉴를 만들어요.', 2600);
      this.ctx.ui.pulseMenu('menu');
    }
    this.checkRoutes();
    // 길은 이어서 깔 수 있게 계속, 다른 건 한 번 놓으면 끝
    if (m.id === 'path') this.startMode({ kind: 'new', id: 'path' });
    else this.endBuild();
  }

  private confirmMove() {
    const m = this.mode;
    if (!m || m.kind !== 'move' || m.c === undefined || m.r === undefined) return;
    if (!moveBuilding(this.ctx.state, m.uid, m.c, m.r)) return;
    this.drawPlaced();
    this.checkRoutes();
    this.startMode({ kind: 'pick' });
  }

  private remove(p: Placed) {
    const r = removeBuilding(this.ctx.state, p.uid);
    if (!r.ok) {
      this.ctx.ui.toast(r.reason === 'animals' ? '동물이 살 축사가 모자라요' : '이건 없앨 수 없어요');
      return;
    }
    this.ctx.ui.pop(`+${r.refund}코인`, FX + p.c * TILE + TILE / 2, FY + p.r * TILE, 'coin');
    this.drawPlaced();
    this.startMode({ kind: 'pick' });
  }

  // ---------- 손님 ----------

  /** 손님 한 명을 길로 이어진 매점으로 보냄 */
  private spawnGuest() {
    const s = this.ctx.state;
    const stalls = shopsOf(s)
      .map((p) => ({ p, route: routeTo(s, p) }))
      .filter((x): x is { p: Placed; route: { c: number; r: number }[] } => !!x.route);
    if (!stalls.length) return;
    // 줄이 가장 짧은 매점
    const pick = stalls.sort((a, b) => this.queue(a.p.uid).length - this.queue(b.p.uid).length)[0];
    const pool = customerPool(s);
    // 첫 손님은 꼬마 (이야기에서 지나가던 그 아이)
    const who: Customer = !s.hearts.kid && pool.some((c) => c.id === 'kid') ? customer('kid') : pool[Math.floor(Math.random() * pool.length)];
    const path = [{ x: GATE.x, y: GAME_H - BOTTOM_BAR_H + 30 }, { x: GATE.x, y: EXIT_Y + 20 }, ...pick.route.map((x) => stand(x.c, x.r))];
    const g = new Guest(this, who, path, pick.p.uid);
    // 장식을 산 적이 있으면 가끔 꾸민 걸 알아봐 줌
    const line = decorLine(s, Math.random(), Math.random());
    if (line) {
      g.say = line;
      g.sayT = 3;
    }
    this.guests.push(g);
  }

  private queue(stallUid: string) {
    return this.guests.filter((g) => g.stall === stallUid && (g.state === 'in' || g.state === 'wait' || g.state === 'serve'));
  }

  private updateGuests(dt: number) {
    const s = this.ctx.state;
    const ui = this.ctx.ui;
    this.spawnT += dt;
    const vb = visitBonus(s); // 분수대: 더 자주, 더 많이
    if (this.spawnT >= start.customerEverySeconds * vb.factor) {
      this.spawnT = 0;
      if (this.guests.length < start.maxCustomers + vb.extra) this.spawnGuest();
    }
    for (const g of this.guests) {
      const stall = s.placed.find((p) => p.uid === g.stall);
      // 매점이 사라졌거나 옮겨져 길이 끊겼으면 돌아감
      if (!stall && g.state !== 'out') g.leave();
      g.update(dt);
      // 매점은 한 명씩, 카페는 여러 명을 한꺼번에
      const atOnce = stall ? (building(stall.id).serveAtOnce ?? 1) : 1;
      if (g.state === 'wait' && stall && this.guests.filter((o) => o.stall === g.stall && o.state === 'serve').length < atOnce) {
        g.state = 'serve';
        g.serveT = 0;
      }
      if (g.state === 'serve' && stall) {
        g.serveT += dt;
        if (g.serveT >= start.serveSeconds) {
          const r = serve(s, g.who, g.waited, waitFactorAt(s, stall), charmMultAt(s, stall));
          if (r.bought) {
            ui.pop(`+${r.price}코인`, g.x, g.y - 50, 'coin');
            if (r.tip) this.time.delayedCall(350, () => ui.pop(`팁 +${r.tip}`, g.x + 14, g.y - 64, 'coin'));
            this.ctx.sfx('coin');
            if (r.heart)
              this.time.delayedCall(500, () => {
                ui.pop('', g.x, g.y - 46, 'heart');
                this.ctx.sfx('heart');
              });
            g.say = r.liked ? '좋아하는 맛이다!' : productName(r.key);
            this.ctx.emit('serve');
          } else g.say = r.reason === 'none' ? '우유가 다 떨어졌네…' : '너무 비싸다…';
          g.sayT = 2;
          g.leave();
        }
      }
      // 줄 선 사람은 매점 앞에 겹치지 않게 조금씩 옆으로
      if (g.state === 'wait') {
        const i = this.queue(g.stall).filter((o) => o.state === 'wait').indexOf(g);
        g.img.x = g.x - i * 12;
      }
      if (g.sayT > 0) ui.label(`${g.id}-say`, g.say, g.x, g.y - 46, 'bubble');
      else ui.removeLabel(`${g.id}-say`);
      ui.label(`${g.id}-name`, g.who.name, g.x, g.y + 12, 'tag small');
    }
    for (const g of this.guests.filter((x) => x.state === 'gone')) {
      ui.removeLabel(`${g.id}-say`);
      ui.removeLabel(`${g.id}-name`);
      g.destroy();
    }
    this.guests = this.guests.filter((x) => x.state !== 'gone');
  }

  /** 이야기: 동네 꼬마가 울타리 밖을 지나가며 한마디 */
  private updateKid(dt: number) {
    if (this.ctx.storyScene() === 'kidPasses' && !this.kid) {
      // 울타리 밖 길을 통통 튀며 지나감 (발 위치가 y)
      this.kid = { obj: hd(this.add.image(-20, EXIT_Y + 26, 'kid_side').setOrigin(0.5, 1).setDepth(2000)), said: false, t: 0 };
    }
    if (!this.kid || this.ctx.busy) return;
    const k = this.kid.obj;
    k.x += 40 * dt;
    this.kid.t += dt;
    k.y = EXIT_Y + 26 - Math.round(Math.abs(Math.sin(this.kid.t * 9)) * 3);
    const ui = this.ctx.ui;
    if (k.x > GATE.x - 60 && k.x < GATE.x + 70) {
      ui.removeLabel('kid'); // 말하는 동안은 이름표 대신 말풍선
      ui.label('kid-say', customer('kid').line, k.x, EXIT_Y - 14, 'bubble');
      this.kid.said = true;
    } else {
      ui.removeLabel('kid-say');
      ui.label('kid', customer('kid').name, k.x, EXIT_Y + 40, 'tag small');
    }
    if (k.x > GAME_W + 20) {
      ui.removeLabel('kid');
      k.destroy();
      this.kid = null;
      this.ctx.emit('kidGone');
    }
  }

  update(_time: number, delta: number) {
    const dt = this.ctx.step(delta);
    const ui = this.ctx.ui;
    if (!this.ctx.busy) this.player.update(delta);
    // 주인공 그림이 아직 없으면 네모 아래에 이름
    if (heroMissing(this, this.ctx.state.hero)) this.ctx.ui.label('me', hero(this.ctx.state.hero).name, this.player.x, this.player.y + 14, 'tag small');
    this.updatePress(delta / 1000);
    for (const cv of this.cows) {
      cv.update(this.ctx.clock.held ? 0 : delta);
      ui.label(`name-${cv.animal.uid}`, cv.animal.name, cv.x, cv.footY + 12, 'tag small');
      // 다 되면 머리 위에 '우유 짜기' 말풍선. 이걸 누르면 바로 짬 (젖소를 누르면 정보 창)
      if (cv.animal.ready && !cv.carried)
        ui.label(`ready-${cv.animal.uid}`, `${animalKind(cv.animal.kind).product} 짜기`, cv.x, cv.footY - 58, 'bubble ready', () => this.milkCow(cv));
      else ui.removeLabel(`ready-${cv.animal.uid}`);
    }
    this.updateKid(this.ctx.clock.held ? 0 : delta / 1000);
    this.updateGuests(dt);

    // 시설 그림과 이름표 (밭은 자라는 모습: 흙 → 새싹 → 꽃 → 딸기)
    for (const p of this.ctx.state.placed) {
      const img = this.views.get(p.uid);
      if (!img) continue;
      const b = building(p.id);
      if (b.grows) {
        const key = this.textureOf(p);
        if (img.texture.key !== key) img.setTexture(key);
        ui.label(`b-${p.uid}`, p.ready ? `${b.name} · 수확!` : b.name, img.x, FY + (p.r + b.h) * TILE + 10, p.ready ? 'tag ready' : 'tag');
      } else if (b.capacity || b.sells || b.lab || p.id === 'crate' || !this.textures.exists(b.sprite ?? '')) {
        ui.label(`b-${p.uid}`, b.label ?? b.name, img.x, FY + p.r * TILE + (b.h > 1 ? 22 : 12));
      }
    }
    ui.label('exit', '마을 가는 길 ↓', GATE.x, GAME_H - BOTTOM_BAR_H - 4, 'tag sign');
    const g = this.ctx.guideHere();
    const cow = this.cows[0];
    const crate = this.ctx.state.placed.find((p) => p.id === 'crate');
    ui.pulseMenu(g === 'build' && !this.mode ? 'build' : null);
    ui.guide(
      this.mode ? null
      : g === 'exit' ? { x: GATE.x, y: GAME_H - BOTTOM_BAR_H - 26 }
      : g === 'crate' && crate ? { x: FX + crate.c * TILE + TILE / 2, y: FY + crate.r * TILE - 8 }
      : g === 'cow' && cow ? { x: cow.x, y: cow.footY - (cow.animal.ready ? 84 : 58) }
      : null,
    );

    // 마을로 나가기
    if (!this.mode && this.player.y > EXIT_Y && Math.abs(this.player.x - GATE.x) < GATE.w / 2 + 6) {
      this.ctx.go('town', { townX: 70 });
    }
  }
}
