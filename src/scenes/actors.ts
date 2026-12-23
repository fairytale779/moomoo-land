import Phaser from 'phaser';
import type { Animal } from '../core/state';
import { COW_H, COW_W, HAT_BOTTOM, HAT_X, type Facing, hatKey, hd, heroFrames } from './art';

export interface Bounds {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** 들 때 손가락이 잡는 곳: 그림 위에서 이만큼 아래 (등) */
const GRAB = 10;


/** 주인공. 바닥을 누르거나 방향키로 걸음 */
export class Player {
  obj: Phaser.GameObjects.Sprite;
  private target: { x: number; y: number } | null = null;
  private onArrive: (() => void) | null = null;
  private keys: Phaser.Types.Input.Keyboard.CursorKeys | undefined;
  speed = 90;
  moving = false;
  private t = 0;
  private facing: Facing = 'front';
  private frames: Record<Facing, string[]>;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    public bounds: Bounds,
    heroId: string,
  ) {
    this.frames = heroFrames(scene, heroId);
    this.obj = hd(scene.add.sprite(x, y, this.frames.front[0]).setOrigin(0.5, 1));
    this.keys = scene.input.keyboard?.createCursorKeys();
  }

  get x() {
    return this.obj.x;
  }
  get y() {
    return this.obj.y;
  }

  /** 다른 곳을 보게 함 (장면 시작할 때) */
  face(f: Facing, left = false) {
    this.facing = f;
    this.obj.setFlipX(left);
    this.obj.setTexture(this.frames[f][0]);
  }

  walkTo(x: number, y: number, onArrive?: () => void) {
    this.steer = null;
    this.target = { x: clamp(x, this.bounds.x1, this.bounds.x2), y: clamp(y, this.bounds.y1, this.bounds.y2) };
    this.onArrive = onArrive ?? null;
  }

  /** 바닥을 꾹 누르고 있으면 손가락을 따라 계속 걸음. 떼면 마지막 자리까지 감 */
  private steer: Phaser.Input.Pointer | null = null;
  steerBy(p: Phaser.Input.Pointer) {
    this.walkTo(p.worldX, p.worldY);
    this.steer = p;
  }

  stop() {
    this.steer = null;
    this.target = null;
    this.onArrive = null;
  }

  update(dtMs: number) {
    const dt = dtMs / 1000;
    let vx = 0;
    let vy = 0;
    let maxStep = Infinity;
    if (this.steer) {
      if (!this.steer.isDown) this.steer = null;
      else {
        // 화면이 좌우로 움직여도(마을) 손가락 아래 자리를 따라가게 매번 다시 계산
        const w = this.steer.positionToCamera(this.obj.scene.cameras.main) as Phaser.Math.Vector2;
        this.target = { x: clamp(w.x, this.bounds.x1, this.bounds.x2), y: clamp(w.y, this.bounds.y1, this.bounds.y2) };
      }
    }
    const k = this.keys;
    if (k && (k.left.isDown || k.right.isDown || k.up.isDown || k.down.isDown)) {
      this.stop();
      vx = (k.right.isDown ? 1 : 0) - (k.left.isDown ? 1 : 0);
      vy = (k.down.isDown ? 1 : 0) - (k.up.isDown ? 1 : 0);
      const len = Math.hypot(vx, vy) || 1;
      vx /= len;
      vy /= len;
    } else if (this.target) {
      const dx = this.target.x - this.obj.x;
      const dy = this.target.y - this.obj.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 2) {
        // 꾹 누르는 중이면 손가락 아래에 서서 기다림
        if (!this.steer) {
          const cb = this.onArrive;
          this.stop();
          cb?.();
        }
      } else {
        vx = dx / dist;
        vy = dy / dist;
        maxStep = dist; // 지나쳐서 왔다 갔다 하지 않게
      }
    }
    this.moving = vx !== 0 || vy !== 0;
    if (this.moving) {
      const st = Math.min(this.speed * dt, maxStep);
      this.obj.x = clamp(this.obj.x + vx * st, this.bounds.x1, this.bounds.x2);
      this.obj.y = clamp(this.obj.y + vy * st, this.bounds.y1, this.bounds.y2);
      // 더 많이 움직이는 쪽을 봄
      if (Math.abs(vx) > Math.abs(vy)) {
        this.facing = 'side';
        this.obj.setFlipX(vx < 0);
      } else {
        this.facing = vy < 0 ? 'back' : 'front';
        this.obj.setFlipX(false);
      }
      this.t += dt;
    } else this.t = 0;
    const frames = this.frames[this.facing];
    // 걷는 중이면 0.16초마다 발을 바꿈. 서 있으면 첫 그림
    const walk = frames.length > 2 ? frames.slice(1) : frames;
    const tex = this.moving ? walk[Math.floor(this.t / 0.16) % walk.length] : frames[0];
    if (this.obj.texture.key !== tex) this.obj.setTexture(tex);
    this.obj.setDepth(this.obj.y);
  }
}

/** 젖소. cow-<맛> 그림 + 머리 장식. 돌아다니거나 따라옴 */
export class CowView {
  obj: Phaser.GameObjects.Container;
  private inner: Phaser.GameObjects.Container;
  /** 누를 수 있는 그림 */
  img: Phaser.GameObjects.Image;
  private hat: Phaser.GameObjects.Image | null = null;
  private flavor = '';
  private t = Math.random() * 10;
  private target: { x: number; y: number } | null = null;
  private wait = 1 + Math.random() * 2;
  private hiccupT = 0;
  moving = false;

  constructor(
    private scene: Phaser.Scene,
    public animal: Animal,
    x: number,
    y: number,
    public bounds: Bounds | null,
  ) {
    this.img = scene.add.image(0, 0, `cow-${animal.flavor}`).setOrigin(0, 0);
    this.inner = scene.add.container(-COW_W / 2, -COW_H, [this.img]);
    this.obj = scene.add.container(x, y, [this.inner]);
    this.img.setInteractive();
    this.syncLook();
  }

  get x() {
    return this.obj.x;
  }
  get y() {
    return this.obj.y;
  }

  /** 발 위치 (들려 있으면 손가락 아래로 매달린 발) */
  get footY() {
    return this.carried ? this.obj.y + COW_H - GRAB : this.obj.y;
  }

  // ---------- 들었다 내려놓기 ----------
  /** 손가락으로 들고 있는 중 */
  carried = false;
  private swing = 0;
  private swingV = 0;
  private lastX = 0;
  private dropT = 0;

  /** 등을 잡아 들어 올림. 손가락 자리가 잡은 곳 */
  lift() {
    this.carried = true;
    this.target = null;
    this.hiccupT = 0;
    this.lastX = this.obj.x;
    this.obj.y -= COW_H - GRAB;
    this.swing = 0;
    this.swingV = 0;
  }

  /** 들고 움직이기. 옆으로 움직인 만큼 대롱대롱 흔들림 (dt: 실제 초) */
  carryTo(x: number, y: number, dt: number) {
    const vx = dt > 0 ? (x - this.lastX) / dt : 0;
    this.lastX = x;
    this.obj.x = x;
    this.obj.y = y;
    if (dt <= 0) return;
    // 추처럼: 제자리로 돌아오려는 힘 + 느려지는 힘 + 움직인 반대쪽으로 밀림
    this.swingV += (-38 * this.swing - 2.6 * this.swingV - vx * 0.05) * dt;
    this.swing = clamp(this.swing + this.swingV * dt, -0.9, 0.9);
  }

  /** 내려놓기. 땅에 닿으며 살짝 통 튐 */
  drop(area: Bounds) {
    this.carried = false;
    this.obj.x = clamp(this.obj.x, area.x1, area.x2);
    this.obj.y = clamp(this.obj.y + COW_H - GRAB, area.y1, area.y2);
    this.obj.rotation = 0;
    this.dropT = 0.4;
    this.wait = 1.5;
  }

  /** 먹은 간식에 맞춰 색과 머리 장식을 바꿈 */
  syncLook() {
    if (this.flavor === this.animal.flavor) return;
    this.flavor = this.animal.flavor;
    this.img.setTexture(`cow-${this.flavor}`);
    this.hat?.destroy();
    this.hat = null;
    const key = hatKey(this.flavor);
    if (key) {
      this.hat = this.scene.add.image(HAT_X, HAT_BOTTOM, key).setOrigin(0, 1);
      this.inner.add(this.hat);
    }
  }

  hiccup() {
    this.hiccupT = 1.6;
  }

  lookAt(x: number) {
    this.inner.scaleX = x < this.obj.x ? -1 : 1;
    this.inner.x = this.inner.scaleX < 0 ? COW_W / 2 : -COW_W / 2;
  }

  /** 주인공 뒤를 뒤뚱뒤뚱 따라감 */
  follow(x: number, y: number, gap: number) {
    const dx = x - this.obj.x;
    const dy = y - this.obj.y;
    const d = Math.hypot(dx, dy);
    this.target = d > gap ? { x: x - (dx / d) * gap, y: y - (dy / d) * gap } : null;
  }

  update(dtMs: number) {
    const dt = dtMs / 1000;
    this.t += dt;
    this.syncLook();
    if (this.carried) {
      // 매달린 채 다리를 버둥버둥 (조금씩 들썩임)
      this.inner.y = -GRAB + Math.round(Math.sin(this.t * 14) * 1);
      this.obj.rotation = this.swing + Math.sin(this.t * 5) * 0.04;
      this.obj.setDepth(5000);
      return;
    }
    // 돌아다니기
    if (this.bounds && !this.target) {
      this.wait -= dt;
      if (this.wait <= 0) {
        const b = this.bounds;
        this.target = { x: Phaser.Math.Between(b.x1, b.x2), y: Phaser.Math.Between(b.y1, b.y2) };
        this.wait = 2 + Math.random() * 4;
      }
    }
    this.moving = false;
    if (this.target && this.hiccupT <= 0) {
      const dx = this.target.x - this.obj.x;
      const dy = this.target.y - this.obj.y;
      const d = Math.hypot(dx, dy);
      const speed = this.bounds ? 16 : 80;
      if (d < 1.5) this.target = null;
      else {
        const step = Math.min(d, speed * dt);
        this.obj.x += (dx / d) * step;
        this.obj.y += (dy / d) * step;
        this.moving = true;
        if (Math.abs(dx) > 1) this.lookAt(this.target.x);
      }
    }
    // 뒤뚱뒤뚱, 딸꾹
    let off = 0;
    let rot = 0;
    if (this.dropT > 0) {
      // 내려놓으면 통! 한 번 튐
      this.dropT -= dt;
      off = Math.sin((Math.max(0, this.dropT) / 0.4) * Math.PI) * 6;
    } else if (this.hiccupT > 0) {
      this.hiccupT -= dt;
      off = Math.abs(Math.sin(this.t * 9)) * 5;
    } else if (this.moving) {
      off = Math.abs(Math.sin(this.t * 7)) * 2;
      rot = Math.sin(this.t * 7) * 0.05;
    }
    this.inner.y = -COW_H - Math.round(off);
    this.obj.rotation = rot;
    this.obj.setDepth(this.obj.y);
  }

  destroy() {
    this.obj.destroy();
  }
}
