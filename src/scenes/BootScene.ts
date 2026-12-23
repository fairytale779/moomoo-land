import Phaser from 'phaser';
import { heroes } from '../core/data';
import { heroPreview, makeCowTextures, makeShopkeeperTextures, preloadArt } from './art';
import type { Ctx } from './ctx';

/** 그림을 불러오고, 저장된 장소에서 시작 */
export class BootScene extends Phaser.Scene {
  constructor(private ctx: Ctx) {
    super('boot');
  }

  preload() {
    this.ctx.ui.loading('무무랜드 불러오는 중…');
    preloadArt(this);
  }

  async create() {
    this.ctx.ui.loading(null);
    makeCowTextures(this);
    makeShopkeeperTextures(this);
    const s = this.ctx.state;
    // 새 게임이면 먼저 주인공을 고름 (GAME_SPEC 3번)
    if (!s.hero) s.hero = await this.ctx.ui.chooseHero(heroes.map((h) => ({ ...h, img: heroPreview(this, h.id) })));
    this.ctx.go(s.place);
    this.scene.stop();
  }
}
