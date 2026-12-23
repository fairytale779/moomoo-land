import Phaser from 'phaser';
import { hero } from '../core/data';
import { CowView, Player } from './actors';
import { hd, hdTile, setupCamera, tapShape, heroMissing } from './art';
import type { Ctx } from './ctx';
import { BOTTOM_BAR_H, GAME_H, GAME_W } from './layout';
import type { TownBuilding } from './places';
import { TOWN_BUILDINGS, TOWN_W } from './places';

const GROUND_Y = 372; // 건물 아랫변
const DOOR_Y = 396; // 건물 앞에 서는 자리
const SKY_W = 400;
const SKY_H = 340;

/** 마을 거리. 좌우로 걸어다님 (GAME_SPEC 6-6) */
export class TownScene extends Phaser.Scene {
  private player!: Player;
  private followers: CowView[] = [];
  private houses: { b: TownBuilding; img: Phaser.GameObjects.Image }[] = [];

  constructor(private ctx: Ctx) {
    super('town');
  }

  create() {
    // 앞 장소의 이름표가 남지 않게 (장소 이동은 앞 장면이 한 번 더 그린 뒤에 일어남)
    this.ctx.ui.clearLabels();
    this.followers = [];
    this.houses = [];
    setupCamera(this);

    // 하늘: 이음매가 안 보이게 한 장씩 좌우를 뒤집어 이어 붙임
    this.add.rectangle(0, 0, TOWN_W, GROUND_Y, 0x4facfc).setOrigin(0, 0).setDepth(-1002);
    for (let i = 0; i * SKY_W < TOWN_W; i++) {
      hd(this.add.image(i * SKY_W, GROUND_Y + 6, 'town_sky').setOrigin(0, 1).setFlipX(i % 2 === 1).setDepth(-1001));
    }
    hdTile(this, 0, GROUND_Y, TOWN_W, GAME_H - GROUND_Y, 'town_road').setDepth(-1000);
    // 건물이 서 있는 잔디 띠. 하늘 그림 아래 언덕과 길 사이를 이어줌
    hdTile(this, 0, GROUND_Y - 22, TOWN_W, 40, 'tile_grass_b').setDepth(-999);
    this.add.rectangle(0, GROUND_Y + 18, TOWN_W, 3, 0x8a5432, 0.35).setOrigin(0, 0).setDepth(-999);

    for (const b of TOWN_BUILDINGS) {
      const img = hd(this.add.image(b.x, GROUND_Y + 10 + (b.dy ?? 0), b.closed && b.wip ? b.wip : b.sprite).setOrigin(0.5, 1));
      img.setDepth(GROUND_Y);
      tapShape(img).on('pointerdown', () => this.tapBuilding(b));
      this.houses.push({ b, img });
      // 바닥 그림자
      this.add.ellipse(b.x, GROUND_Y + 9, img.displayWidth * 0.85, 10, 0x2e1b12, 0.22).setDepth(GROUND_Y - 1);
    }
    // 건물 사이를 나무 울타리로 이음
    for (let i = 0; i + 1 < this.houses.length; i++) {
      const a = this.houses[i].img;
      const c = this.houses[i + 1].img;
      const x1 = a.x + a.displayWidth / 2 - 6;
      const x2 = c.x - c.displayWidth / 2 + 6;
      if (x2 - x1 > 12) hdTile(this, x1, GROUND_Y + 12 - 29, x2 - x1, 29, 'fence_h').setDepth(GROUND_Y - 2);
    }

    const s = this.ctx.state;
    this.player = new Player(this, s.townX, DOOR_Y + 30, {
      x1: 16,
      y1: DOOR_Y,
      x2: TOWN_W - 16,
      y2: GAME_H - BOTTOM_BAR_H - 8,
    }, this.ctx.state.hero);
    // 아직 농장에 안 간 동물은 주인공을 따라옴
    s.animals
      .filter((a) => !a.onFarm)
      .forEach((a, i) => this.followers.push(new CowView(this, a, s.townX + 40 + i * 30, DOOR_Y + 40, null)));

    this.followCamera(true);

    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (over.length || this.ctx.busy) return;
      if (p.downElement && p.downElement !== this.game.canvas) return; // 위에 얹은 버튼을 누른 건 무시
      this.player.steerBy(p); // 꾹 누르고 있으면 손가락을 따라 걸음
    });
    this.ctx.ready('town');
    this.ctx.runStory();
  }

  /** 주인공이 화면 가운데 오게 좌우로 따라감 */
  private followCamera(snap = false) {
    const cam = this.cameras.main;
    const want = Phaser.Math.Clamp(this.player.x - GAME_W / 2, 0, TOWN_W - GAME_W);
    cam.scrollX = snap ? want : cam.scrollX + (want - cam.scrollX) * 0.2;
    cam.scrollY = 0;
  }

  private tapBuilding(b: TownBuilding) {
    if (this.ctx.busy) return;
    this.player.walkTo(b.x, DOOR_Y + 6, () => this.enter(b));
  }

  private enter(b: TownBuilding) {
    const ui = this.ctx.ui;
    this.ctx.state.townX = b.x;
    if (b.closed) return ui.toast(`${b.name}: ${b.closed}`);
    switch (b.id) {
      case 'farmgate':
        return this.ctx.go('farm');
      case 'shop':
        return this.ctx.go('shop');
      case 'board':
        return void ui.panel('광장 게시판', '<p>아직 아무것도 안 붙어 있다.<br/>압정만 잔뜩 꽂혀 있다.</p>');
      case 'bus':
        return ui.toast('버스 정류장: 아직 버스가 안 다녀요');
    }
  }

  update(_time: number, delta: number) {
    this.ctx.step(delta);
    const ui = this.ctx.ui;
    const cam = this.cameras.main;
    if (!this.ctx.busy) this.player.update(delta);
    // 주인공 그림이 아직 없으면 네모 아래에 이름
    if (heroMissing(this, this.ctx.state.hero)) this.ctx.ui.label('me', hero(this.ctx.state.hero).name, this.player.x - this.cameras.main.scrollX, this.player.y + 14, 'tag small');
    this.ctx.state.townX = this.player.x;
    this.followCamera();

    let lead = { x: this.player.x, y: this.player.y };
    for (const cv of this.followers) {
      cv.follow(lead.x, lead.y, 34);
      cv.update(this.ctx.busy ? 0 : delta);
      lead = { x: cv.x, y: cv.y };
      ui.label(`f-${cv.animal.uid}`, cv.animal.name, cv.x - cam.scrollX, cv.y + 12, 'tag small');
    }

    // 가야 할 건물 위에 화살표. 화면 밖이면 그쪽 끝에 옆 화살표
    const want = this.ctx.guideHere();
    let guideAt: { x: number; y: number } | null = null;
    const goal = this.houses.find((h) => h.b.id === want);
    let side = '';
    if (goal) {
      const gx = goal.b.x - cam.scrollX;
      if (gx < 10) side = '◀';
      else if (gx > GAME_W - 10) side = '▶';
    }
    if (side) ui.label('guide-side', side, side === '◀' ? 18 : GAME_W - 18, GROUND_Y + 60, 'guide side');
    else ui.removeLabel('guide-side');
    for (const { b, img } of this.houses) {
      const sx = b.x - cam.scrollX;
      if (sx < -100 || sx > GAME_W + 100) {
        ui.removeLabel(`b-${b.id}`);
        continue;
      }
      const top = GROUND_Y + 10 + (b.dy ?? 0) - img.displayHeight;
      ui.label(`b-${b.id}`, b.closed ? `${b.name} (${b.closed})` : b.name, sx, top + 2, b.id === 'shop' ? 'tag sign' : 'tag');
      if (b.id === want) guideAt = { x: sx, y: top - 20 };
      if (Math.abs(this.player.x - b.x) < img.displayWidth / 2 && !b.closed) this.ctx.visit(b.id);
    }
    ui.guide(guideAt);
  }
}
