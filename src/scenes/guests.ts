// 농장에 오는 손님: 입구에서 길을 따라 매점까지 걸어와 사고 돌아감.
import Phaser from 'phaser';
import type { Customer } from '../core/data';
import { hd } from './art';

export interface Point {
  x: number;
  y: number;
}

export type GuestState = 'in' | 'wait' | 'serve' | 'out' | 'gone';

let nextId = 1;

export class Guest {
  readonly id = `guest-${nextId++}`;
  img: Phaser.GameObjects.Image;
  state: GuestState = 'in';
  /** 줄 서서 기다린 게임 초 */
  waited = 0;
  serveT = 0;
  /** 잠깐 띄울 말 */
  say = '';
  sayT = 0;
  private path: Point[];
  private back: Point[];
  private t = Math.random() * 3;
  speed = 34;

  constructor(
    scene: Phaser.Scene,
    readonly who: Customer,
    /** 입구 밖 → 매점 앞까지 */
    path: Point[],
    readonly stall: string,
  ) {
    this.path = path.slice(1);
    this.back = [...path].reverse().slice(1);
    this.x = path[0].x;
    this.y = path[0].y;
    this.img = hd(scene.add.image(this.x, this.y, `${who.sprite}_front`).setOrigin(0.5, 1));
  }

  /** 발 위치 */
  x: number;
  y: number;

  leave() {
    this.state = 'out';
  }

  /** dt: 게임 초 */
  update(dt: number) {
    if (this.sayT > 0) this.sayT -= dt;
    const route = this.state === 'in' ? this.path : this.state === 'out' ? this.back : null;
    if (!route) {
      this.img.setTexture(`${this.who.sprite}_front`).setFlipX(false).setPosition(this.x, this.y).setDepth(this.y);
      if (this.state === 'wait') this.waited += dt;
      return;
    }
    const to = route[0];
    if (!to) {
      this.state = this.state === 'in' ? 'wait' : 'gone';
      return;
    }
    const dx = to.x - this.x;
    const dy = to.y - this.y;
    const d = Math.hypot(dx, dy);
    const step = this.speed * dt;
    if (d <= step) {
      this.x = to.x;
      this.y = to.y;
      route.shift();
    } else {
      this.x += (dx / d) * step;
      this.y += (dy / d) * step;
    }
    const side = Math.abs(dx) > Math.abs(dy);
    this.img.setTexture(`${this.who.sprite}_${side ? 'side' : 'front'}`).setFlipX(side && dx < 0);
    this.t += dt;
    // 통통 튀며 걸음 (그림만 살짝 위로, 깊이는 발 기준)
    this.img.setPosition(this.x, this.y - Math.round(Math.abs(Math.sin(this.t * 9)) * 2)).setDepth(this.y);
  }

  destroy() {
    this.img.destroy();
  }
}
