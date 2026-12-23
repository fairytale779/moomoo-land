import Phaser from 'phaser';
import { animalKind, animals, isOpen, snacks } from '../core/data';
import { buyCost } from '../core/rules';
import { barnCapacity } from '../core/farm';
import { PERSONALITIES, makeAnimal } from '../core/state';
import { inStory } from '../core/story';
import { COW_H, COW_W, HAT_HUES, hd, setupCamera } from './art';
import type { Ctx } from './ctx';
import { GAME_H, GAME_W, TOP_BAR_H } from './layout';

type Item = { type: 'snack' | 'animal'; id: string };

// 가게 안 그림(shop_inside, 360×324)에 맞춘 자리
const IMG_Y = TOP_BAR_H;
const SHELF_X = [38, 89]; // 선반 두 줄의 가운데
const SHELF_FLOOR = [110, 138, 166, 195, 222].map((y) => IMG_Y + y); // 선반 칸 바닥
const COUNTER = { x: 170, top: IMG_Y + 188 }; // 계산대 윗면 (산 물건이 쌓이는 곳, 분홍 천 바로 위 선)
const OWNER = { x: 190, bottom: IMG_Y + 208 }; // 주인은 계산대 뒤에 서 있음
const PEN = { x: 308, ground: IMG_Y + 238, rail: IMG_Y + 226 }; // 울타리 안 풀밭, 앞 울타리 윗선
const FLOOR_COLOR = 0xb76758;
const NAMES = ['무무', '딸기', '몽실', '얼룩', '보리', '구름'];

/** 수상한 상점 안. 목록이 아니라 진짜 가게 (GAME_SPEC 6-6) */
export class ShopScene extends Phaser.Scene {
  private cart: Item[] = [];
  private cartIcons: Phaser.GameObjects.GameObject[] = [];
  private owner!: Phaser.GameObjects.Image;
  private hatT = 0;
  private hat = 0;
  private penCows: { img: Phaser.GameObjects.Image; t: number; look: number }[] = [];
  private checkoutEl: HTMLElement | null = null;

  constructor(private ctx: Ctx) {
    super('shop');
  }

  create() {
    // 앞 장소의 이름표가 남지 않게 (장소 이동은 앞 장면이 한 번 더 그린 뒤에 일어남)
    this.ctx.ui.clearLabels();
    this.cart = [];
    this.cartIcons = [];
    this.penCows = [];
    setupCamera(this);
    this.add.rectangle(0, 0, GAME_W, GAME_H, FLOOR_COLOR).setOrigin(0, 0).setDepth(-1001);
    hd(this.add.image(0, IMG_Y, 'shop_inside').setOrigin(0, 0).setDepth(-1000));

    this.makeShelf();
    this.makePen();
    // 계산대 뒤의 주인: 계산대 윗면 아래는 가려지게 잘라 보여줌
    this.owner = hd(this.add.image(OWNER.x, OWNER.bottom, `shopkeeper-${HAT_HUES[0]}`).setOrigin(0.5, 1).setDepth(1));
    this.cropOwner();

    this.makeHtml();
    this.events.once('shutdown', () => this.checkoutEl?.remove());
    this.ctx.ui.toast('딸랑~', 900);
    this.ctx.sfx('bell');
    this.ctx.ready('shop');
    this.ctx.runStory();
  }

  private cropOwner() {
    const o = this.owner;
    const visible = COUNTER.top - (OWNER.bottom - o.displayHeight);
    o.setCrop(0, 0, o.width, Math.round(visible / o.scaleY));
  }

  private makeShelf() {
    const list = snacks.filter((s) => s.cost > 0);
    list.forEach((s, i) => {
      const x = SHELF_X[i % 2];
      const y = SHELF_FLOOR[Math.floor(i / 2)];
      if (y === undefined) return;
      const open = isOpen(s);
      const jar = this.add.container(x, y);
      if (open) {
        jar.add(hd(this.add.image(0, 0, 'jar_empty').setOrigin(0.5, 1)));
        if (s.icon && this.textures.exists(s.icon)) jar.add(this.add.image(0, -9, s.icon).setOrigin(0.5, 0.5));
      } else {
        // 아직 안 열린 간식은 천으로 덮여 있음
        jar.add(hd(this.add.image(0, 0, 'jar_covered').setOrigin(0.5, 1)));
      }
      // 병 그림을 누르면 병째로 달그락
      const hit = (jar.list[0] as Phaser.GameObjects.Image).setInteractive();
      hit.on('pointerdown', () => {
        if (this.ctx.busy) return;
        this.tweens.add({ targets: jar, angle: { from: -8, to: 8 }, duration: 60, yoyo: true, repeat: 2, onComplete: () => jar.setAngle(0) });
        if (!open) return this.ctx.ui.toast('천으로 덮여 있다. 아직 안 파는 것 같다.');
        const stats = Object.entries(s.stats)
          .map(([k, v]) => `${{ taste: '맛', yield: '양', charm: '매력', mood: '기분' }[k]} ${v > 0 ? '+' : ''}${v}`)
          .join(', ');
        this.ctx.ui.panel(
          s.name,
          `<p>${s.cost}코인<br/><span class="muted">먹이면 이 색이 돼요</span> <span class="swatch" style="background:${s.body};border-color:${s.patch}"></span><br/><span class="muted">능력치: ${stats}</span></p>`,
          [{ label: '계산대에 올리기', primary: true, onClick: () => this.addToCart({ type: 'snack', id: s.id }) }],
        );
      });
    });
  }

  private makePen() {
    animals.filter(isOpen).forEach((k, i) => {
      if (!k.sprite) return;
      const img = this.add.image(PEN.x + i * 10, PEN.ground, 'cow-hay').setOrigin(0.5, 1).setDepth(1);
      img.setInteractive().on('pointerdown', () => this.tapPenAnimal(k.id, img));
      this.penCows.push({ img, t: Math.random() * 5, look: 0 });
      this.ctx.ui.label(`pen-${k.id}`, `${k.name} ${k.price}코인`, PEN.x, PEN.ground - COW_H - 6, 'tag small');
    });
  }

  private tapPenAnimal(kindId: string, img: Phaser.GameObjects.Image) {
    if (this.ctx.busy) return;
    const pc = this.penCows.find((p) => p.img === img);
    if (pc) pc.look = 1.5; // 쳐다봄
    img.setFlipX(true);
    const k = animalKind(kindId);
    this.ctx.ui.panel(
      k.name,
      `<p>${k.price}코인<br/><span class="muted">먹은 간식에 따라 색과 ${k.product} 맛이 바뀌어요.<br/>축사에 ${barnCapacity(this.ctx.state)}마리까지 살 수 있어요.</span></p>`,
      [{ label: '계산대에 올리기', primary: true, onClick: () => this.addToCart({ type: 'animal', id: kindId }) }],
    );
  }

  private addToCart(item: Item) {
    if (item.type === 'animal') {
      const owned = this.ctx.state.animals.length + this.cart.filter((c) => c.type === 'animal').length;
      if (owned >= barnCapacity(this.ctx.state)) {
        this.ctx.ui.toast(`축사가 꽉 찼어요 (${barnCapacity(this.ctx.state)}마리)`);
        return;
      }
    }
    this.cart.push(item);
    this.drawCart();
  }

  private drawCart() {
    this.cartIcons.forEach((o) => o.destroy());
    this.cartIcons = [];
    this.cart.forEach((it, i) => {
      const x = COUNTER.x + (i % 5) * 13;
      const y = COUNTER.top + 1 - Math.floor(i / 5) * 9;
      const key = it.type === 'snack' ? snacks.find((s) => s.id === it.id)?.icon : null;
      const o = key
        ? this.add.image(x, y, key).setOrigin(0.5, 1).setDepth(4)
        : this.add.image(x + 20, y, 'cow-hay').setOrigin(0.5, 1).setScale(0.5).setDepth(4);
      this.cartIcons.push(o);
    });
    const total = buyCost(this.cart);
    if (this.checkoutEl) {
      this.checkoutEl.querySelector<HTMLButtonElement>('.pay')!.textContent = this.cart.length ? `계산하기 · ${total}코인` : '계산대가 비었어요';
      this.checkoutEl.querySelector<HTMLButtonElement>('.pay')!.disabled = !this.cart.length;
      this.checkoutEl.querySelector<HTMLButtonElement>('.clear')!.style.display = this.cart.length ? '' : 'none';
    }
  }

  private makeHtml() {
    const el = document.createElement('div');
    el.className = 'shop-ui';
    el.innerHTML = `
      <button class="btn primary pay" disabled>계산대가 비었어요</button>
      <button class="btn clear" style="display:none">비우기</button>
      <button class="btn door">← 나가기</button>`;
    el.querySelector('.pay')!.addEventListener('click', () => this.checkout());
    el.querySelector('.clear')!.addEventListener('click', () => {
      this.cart = [];
      this.drawCart();
    });
    el.querySelector('.door')!.addEventListener('click', () => {
      if (this.ctx.busy) return;
      if (inStory(this.ctx.state, 'shop') && !this.ctx.state.animals.length) {
        this.ctx.ui.toast('뭐라도 하나 데려가고 싶다…');
        return;
      }
      this.ctx.go('town');
    });
    document.getElementById('ui')!.appendChild(el);
    this.checkoutEl = el;
  }

  private async checkout() {
    if (this.ctx.busy || !this.cart.length) return;
    const s = this.ctx.state;
    const total = buyCost(this.cart);
    if (s.coins < total) {
      this.ctx.ui.toast(`코인이 모자라요 (${total - s.coins}코인 부족)`);
      return;
    }
    s.coins -= total;
    s.ledger.spent += total;
    const bought = this.cart;
    this.cart = [];
    this.drawCart();
    this.ctx.ui.toast('짤랑!', 800);
    this.ctx.sfx('coin');
    let gotAnimal = false;
    for (const it of bought) {
      if (it.type === 'snack') s.snacks[it.id] = (s.snacks[it.id] ?? 0) + 1;
      else {
        const suggestion = NAMES[s.animals.length % NAMES.length];
        const name = await this.ctx.ui.askName(`${animalKind(it.id).name} 이름을 지어주세요`, suggestion);
        const personality = PERSONALITIES[Math.floor(Math.random() * PERSONALITIES.length)];
        s.animals.push(makeAnimal(s, it.id, name, personality));
        gotAnimal = true;
      }
    }
    if (gotAnimal) this.ctx.emit('buy:cow');
    if (bought.some((it) => it.type === 'snack')) this.ctx.emit('buy:snack');
  }

  update(_time: number, delta: number) {
    this.ctx.step(delta);
    const dt = delta / 1000;
    const ui = this.ctx.ui;
    // 주인 모자 색이 가끔 바뀜
    this.hatT += dt;
    if (this.hatT > 6) {
      this.hatT = 0;
      this.hat = (this.hat + 1) % HAT_HUES.length;
      this.owner.setTexture(`shopkeeper-${HAT_HUES[this.hat]}`);
      this.cropOwner();
    }
    // 울타리 안 동물이 꼬물거림
    for (const p of this.penCows) {
      p.t += dt;
      if (p.look > 0) {
        p.look -= dt;
        if (p.look <= 0) p.img.setFlipX(false);
      } else {
        p.img.x = PEN.x + Math.round(Math.sin(p.t * 0.8) * 12);
        p.img.setFlipX(Math.cos(p.t * 0.8) < 0);
      }
      p.img.y = PEN.ground - Math.round(Math.abs(Math.sin(p.t * 6)) * 1.5);
      // 앞 울타리 뒤에 있는 것처럼 아래를 가림
      p.img.setCrop(0, 0, COW_W, Math.round(PEN.rail - (p.img.y - COW_H)));
    }
    ui.label('owner', '상점 주인', OWNER.x, OWNER.bottom - this.owner.displayHeight - 2, 'tag');
    // 안내 화살표: 물건을 올렸으면 계산 버튼, 아니면 울타리나 선반, 나갈 때는 문
    const g = this.ctx.guideHere();
    const toPay = this.cart.length > 0 && (g === 'pen' || g === 'shelf');
    this.checkoutEl?.querySelector('.pay')?.classList.toggle('guide-on', toPay);
    this.checkoutEl?.querySelector('.door')?.classList.toggle('guide-on', g === 'door');
    ui.guide(
      toPay ? null
      : g === 'pen' ? { x: PEN.x, y: PEN.ground - COW_H - 28 }
      : null,
    );
    // 선반은 위가 할 일 줄에 가려서 옆에서 가리킴
    if (g === 'shelf' && !toPay) ui.label('guide-side', '◀', SHELF_X[1] + 30, SHELF_FLOOR[1] + 4, 'guide side');
    else ui.removeLabel('guide-side');
  }
}

