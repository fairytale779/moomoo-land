// 그림 불러오기와 젖소 색 바꾸기. 맛별 그림은 따로 없고 cow_base.png 한 장을 칠해 쓴다.
import Phaser from 'phaser';
import { hero, isOpen, snacks } from '../core/data';
import { HD, ZOOM } from './layout';

// assets/sprites 안의 그림은 전부 파일 이름(확장자 빼고)으로 불러온다
const sprites = import.meta.glob('../../assets/sprites/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** cow_base.png에서 바꿀 원래 색 (CLAUDE.md) */
const BASE_PATCH = '#6a5c5e';
const BASE_BODY = '#fdf9f3';

/** 젖소 그림 크기와 머리 장식 자리 (CLAUDE.md: x=20, 장식 아랫변이 y=14) */
export const COW_W = 62;
export const COW_H = 56;
export const HAT_X = 20;
export const HAT_BOTTOM = 14;

export function preloadArt(scene: Phaser.Scene) {
  for (const [path, url] of Object.entries(sprites)) {
    const key = path.split('/').pop()!.replace('.png', '');
    scene.load.image(key, url);
  }
}

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** 간식마다 'cow-<간식id>' 그림을 만든다 */
export function makeCowTextures(scene: Phaser.Scene) {
  const src = scene.textures.get('cow_base').getSourceImage() as HTMLImageElement;
  const [pr, pg, pb] = hex(BASE_PATCH);
  const [br, bg, bb] = hex(BASE_BODY);
  for (const s of snacks.filter(isOpen)) {
    const key = `cow-${s.id}`;
    if (scene.textures.exists(key)) continue;
    const canvas = document.createElement('canvas');
    canvas.width = COW_W;
    canvas.height = COW_H;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    if (!c) continue; // 폰 메모리가 모자라면 색 바꾸기를 건너뜀 (멈추는 것보다 나음)
    c.drawImage(src, 0, 0);
    const img = c.getImageData(0, 0, COW_W, COW_H);
    const d = img.data;
    const [nr, ng, nb] = hex(s.patch);
    const [mr, mg, mb] = hex(s.body);
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] === pr && d[i + 1] === pg && d[i + 2] === pb) [d[i], d[i + 1], d[i + 2]] = [nr, ng, nb];
      else if (d[i] === br && d[i + 1] === bg && d[i + 2] === bb) [d[i], d[i + 1], d[i + 2]] = [mr, mg, mb];
    }
    c.putImageData(img, 0, 0);
    scene.textures.addCanvas(key, canvas);
  }
}

/** 건초(공짜 간식)는 머리 장식 없음 */
export function hatKey(snackId: string): string | null {
  const s = snacks.find((x) => x.id === snackId);
  return s && s.cost > 0 && s.icon ? s.icon : null;
}

/** 없는 그림 자리: 단색 네모 (+ 이름은 HTML 이름표로) */
export function placeholder(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  color: number,
): Phaser.GameObjects.Rectangle {
  return scene.add.rectangle(x, y, w, h, color).setOrigin(0, 0).setStrokeStyle(2, 0x37241d);
}

/** 상점 주인 모자 색 (GAME_SPEC 3번: 가끔 모자 색이 바뀜). 보라 모자의 색상만 돌린다 */
export const HAT_HUES = [0, 150, 200, 320];
export function makeShopkeeperTextures(scene: Phaser.Scene) {
  if (!scene.textures.exists('shopkeeper')) return;
  const src = scene.textures.get('shopkeeper').getSourceImage() as HTMLImageElement;
  for (const deg of HAT_HUES) {
    const key = `shopkeeper-${deg}`;
    if (scene.textures.exists(key)) continue;
    const canvas = document.createElement('canvas');
    canvas.width = src.width;
    canvas.height = src.height;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    if (!c) continue;
    c.drawImage(src, 0, 0);
    const img = c.getImageData(0, 0, src.width, src.height);
    const d = img.data;
    const hatRows = Math.floor(src.height * 0.5); // 모자는 그림 위쪽 절반
    for (let i = 0; i < hatRows * src.width * 4; i += 4) {
      if (!d[i + 3]) continue;
      const [h, sat, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
      if (sat < 0.15 || h < 240 || h > 320) continue; // 보라색만
      [d[i], d[i + 1], d[i + 2]] = hslToRgb((h + deg) % 360, sat, l);
    }
    c.putImageData(img, 0, 0);
    scene.textures.addCanvas(key, canvas);
  }
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

/** 2배로 저장된 그림을 게임 크기로 보이게 함 */
export function hd<T extends { setScale(s: number): unknown }>(o: T): T {
  o.setScale(1 / HD);
  return o;
}

/** 2배로 저장된 그림으로 바닥을 깔기 */
export function hdTile(scene: Phaser.Scene, x: number, y: number, w: number, h: number, key: string) {
  return scene.add.tileSprite(x, y, w, h, key).setOrigin(0, 0).setTileScale(1 / HD);
}

/** 장면 카메라: 360×640 좌표를 2배로 보여줌. 왼쪽 위가 기준 */
export function setupCamera(scene: Phaser.Scene) {
  const cam = scene.cameras.main;
  cam.setOrigin(0, 0).setZoom(ZOOM);
  return cam;
}

// 그림의 투명한 곳은 눌러도 반응하지 않게. 그림마다 한 번만 읽어 둔다.
// (Phaser의 pixelPerfect는 손가락이 움직일 때마다 그림을 다시 읽어서 화면이 버벅임)
const alphaMasks = new Map<string, { w: number; h: number; a: Uint8Array }>();

function alphaMask(scene: Phaser.Scene, key: string) {
  let m = alphaMasks.get(key);
  if (m) return m;
  const src = scene.textures.get(key).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  const canvas = document.createElement('canvas');
  try {
    canvas.width = src.width;
    canvas.height = src.height;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    if (!c) return null;
    c.drawImage(src, 0, 0);
    const d = c.getImageData(0, 0, src.width, src.height).data;
    const a = new Uint8Array(src.width * src.height);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
    m = { w: src.width, h: src.height, a };
    alphaMasks.set(key, m);
    return m;
  } catch {
    return null; // 폰에서 그림을 못 읽으면 네모 모양으로 누르게
  } finally {
    // 다 읽은 캔버스는 바로 비워서 폰 메모리를 돌려줌
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** 그림 모양대로 누를 수 있게 */
export function tapShape(img: Phaser.GameObjects.Image) {
  const m = alphaMask(img.scene, img.texture.key);
  if (!m) return img.setInteractive();
  return img.setInteractive(new Phaser.Geom.Rectangle(0, 0, m.w, m.h), (_r: unknown, x: number, y: number) => {
    if (x < 0 || y < 0 || x >= m.w || y >= m.h) return false;
    return m.a[Math.floor(y) * m.w + Math.floor(x)] > 20;
  });
}

// ---------- 주인공 그림 ----------
// 방향마다 최대 3장 [서기, 걷기1, 걷기2]. 걷기는 1장만 있어도 됨
const HERO_POSES = { front: 3, back: 3, side: 3 } as const;
export type Facing = keyof typeof HERO_POSES;

/** 주인공 걷기 그림: 방향마다 [서기, 걷기...]. 그림이 없으면 단색 네모 (CLAUDE.md) */
export function heroFrames(scene: Phaser.Scene, heroId: string): Record<Facing, string[]> {
  const h = hero(heroId);
  const missing = `hero-missing-${h.id}`;
  const out = {} as Record<Facing, string[]>;
  for (const [pose, n] of Object.entries(HERO_POSES) as [Facing, number][]) {
    out[pose] = [];
    for (let i = 0; i < n; i++) {
      const key = `${h.sprite}_${pose}_${i}`;
      if (scene.textures.exists(key)) out[pose].push(key);
      else if (i > 0) continue;
      else {
        if (!scene.textures.exists(missing)) makeBox(scene, missing, 40 * HD, 44 * HD, h.color);
        out[pose].push(missing);
      }
    }
  }
  return out;
}

/** 주인공 그림이 아직 없는지 */
export function heroMissing(scene: Phaser.Scene, heroId: string) {
  return !scene.textures.exists(`${hero(heroId).sprite}_front_0`);
}

/** 고르기 화면에 보여줄 앞모습 그림 주소 (없으면 null) */
export function heroPreview(scene: Phaser.Scene, heroId: string): string | null {
  const key = `${hero(heroId).sprite}_front_0`;
  if (!scene.textures.exists(key)) return null;
  return sprites[`../../assets/sprites/${key}.png`] ?? null;
}

export function makeBox(scene: Phaser.Scene, key: string, w: number, h: number, color: string) {
  const t = scene.textures.createCanvas(key, w, h)!;
  const c = t.getContext();
  c.fillStyle = '#37241d';
  c.fillRect(0, 0, w, h);
  c.fillStyle = color;
  c.fillRect(4, 4, w - 8, h - 8);
  t.refresh();
}
