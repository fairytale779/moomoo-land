// images/ 의 원본 그림을 게임 크기로 정리해서 assets/sprites/ 에 저장한다.
// 실행: npm run art
// - 흰 배경은 바깥에서부터 지워 투명하게 만든다 (안쪽 흰색은 남음)
// - 빈 곳을 잘라내고, 정한 크기 안에 맞춰 줄인다
// - 반투명 테두리는 없앤다 (픽셀 그림이라 완전히 보이거나 안 보이거나)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SRC = 'images';
/** 게임은 2배 해상도로 그림 (src/scenes/layout.ts 의 HD). 아래 크기는 게임 안 크기이고, 파일은 이 배수로 저장 */
const HD = 2;
const OUT = 'assets/sprites';

/**
 * name: 저장할 파일 이름
 * src: images/ 안의 원본
 * w, h: 이 크기 안에 맞춤 (비율 유지)
 * bg: 'white' 면 흰 배경 지우기, 'sky' 면 위쪽 하늘과 구름 지우기, 'none' 이면 그대로 (이미 투명하거나 꽉 찬 그림)
 * part: 한 장에 여러 개가 있으면 [열 수, 행 수, 몇 번째] (왼쪽 위부터 0)
 * pieces: 흰 틈으로 나뉜 조각 중 몇 번째 (왼쪽부터 0)
 * inset: 가장자리를 이만큼(비율) 잘라냄 (바닥 타일 테두리 없애기)
 * box: [캔버스 w, h] 로 바닥 가운데 맞춤 (걷기 그림 발 위치 맞추기)
 * kernel: 'nearest' 는 큰 픽셀 그림용, 기본은 부드럽게 줄임
 * allWhite: 테두리에 갇힌 흰색까지 전부 지움 (울타리 사이 틈)
 * noGray: 회색 얼룩을 지움 (회색이 없는 그림만)
 * main: 큰 덩어리만 남김 (한 장을 칸으로 자를 때 옆 그림 조각 지우기)
 * dir: 저장할 폴더 (기본 assets/sprites)
 */
const H = { w: 40, h: 44, bg: 'white', box: [40, 44], noGray: true };
const LIST = [
  // 주인공 (앞, 뒤, 옆)
  { name: 'hero_front_0', src: '픽셀 아트 꼬마 농부.png', ...H },
  { name: 'hero_front_1', src: '거꾸로 걷는 픽셀 농부.png', ...H },
  { name: 'hero_front_2', src: '걷는 귀여운 농부 픽셀 아트.png', ...H },
  { name: 'hero_back_0', src: '밀짚모자 농부의 뒷모습.png', ...H },
  { name: 'hero_back_1', src: '밀짚모자 농부의 뒷모습 걷기.png', ...H },
  { name: 'hero_back_2', src: '픽셀 농부의 뒷모습 걷기.png', ...H },
  { name: 'hero_side_0', src: '픽셀 아트 꼬마 농부 캐릭터.png', ...H },
  { name: 'hero_side_1', src: '오른쪽으로 걷는 픽셀 농부 아이 (1).png', ...H },
  // 여자아이 (걷기는 한 장에 두 걸음이 나란히 있음)
  { name: 'girl_front_0', src: '밀짚모자 소녀 픽셀 아트 (1).png', ...H },
  ...[0, 1].map((i) => ({ name: `girl_front_${i + 1}`, src: '걷는 쌍둥이 포즈 픽셀 소녀.png', pieces: i, ...H })),
  { name: 'girl_back_0', src: '밀짚모자 뒤태의 소녀.png', ...H },
  ...[0, 1].map((i) => ({ name: `girl_back_${i + 1}`, src: '노란 밀짚모자 소녀 걷기 스프라이트.png', pieces: i, ...H })),
  { name: 'girl_side_0', src: '밀짚모자 소녀의 옆모습 픽셀아트.png', ...H },
  ...[0, 1].map((i) => ({ name: `girl_side_${i + 1}`, src: '픽셀풍 소녀의 걷기 애니메이션.png', pieces: i, ...H })),

  // 농장
  { name: 'barn_old', src: '빈티지 픽셀 아트 농장 헛간.png', w: 104, h: 104, bg: 'white' },
  { name: 'crate', src: '우유병 엠블럼이 있는 건초 상자.png', w: 46, h: 46, bg: 'white' },
  ...[0, 1, 2, 3].map((i) => ({ name: `berryfield_${i}`, src: '딸기밭 성장 단계 스프라이트 시트.png', part: [2, 2, i], w: 100, h: 56, bg: 'white' })),
  ...['grass_a', 'grass_b', 'dirt'].map((t, i) => ({ name: `tile_${t}`, src: '레트로 픽셀 아트 타일 시트.png', pieces: i, inset: 0.12, w: 48, h: 48, bg: 'white', fill: true })),
  { name: 'fence_h', src: '픽셀 아트 나무 울타리 세트.png', pieces: 0, w: 72, h: 30, bg: 'white', allWhite: true },
  { name: 'fence_post', src: '픽셀 아트 나무 울타리 세트.png', pieces: 1, w: 16, h: 34, bg: 'white' },
  { name: 'fence_stump', src: '픽셀 아트 나무 울타리 세트.png', pieces: 2, w: 16, h: 16, bg: 'white' },

  // 마을
  { name: 'town_sky', src: '푸른 하늘과 픽셀 언덕-1.png', w: 400, h: 340, bg: 'none', fill: true },
  { name: 'town_road', src: '잔디가 돋은 모래 흙길 타일-2.png', w: 128, h: 128, bg: 'none', fill: true },
  { name: 'town_farmgate', src: '픽셀 아트 농장 입구 풍경.png', w: 170, h: 154, bg: 'sky' },
  { name: 'town_shop', src: '마법 물약 상점과 무지개 연기.png', w: 170, h: 196, bg: 'none' },
  { name: 'town_board', src: '꽃과 압정의 마을 게시판.png', w: 120, h: 112, bg: 'none' },
  { name: 'town_clothes', src: '파스텔 핑크 모자 boutique 상점가.png', w: 150, h: 174, bg: 'none' },
  { name: 'town_clothes_wip', src: '분홍 부티크 리모델링 현장.png', w: 150, h: 174, bg: 'none' },
  { name: 'town_contest', src: '화려한 픽셀 아트 경연 무대.png', w: 164, h: 188, bg: 'none' },
  { name: 'town_contest_wip', src: '공사 중인 축제 무대 텐트.png', w: 164, h: 188, bg: 'none' },
  { name: 'town_bus', src: '목가적인 아늑한 시골 버스정류장.png', w: 116, h: 130, bg: 'none' },

  // 수상한 상점 안
  { name: 'shop_inside', src: '아늑한 마법 상점 내부.png', w: 360, h: 500, bg: 'none' },
  { name: 'shopkeeper', src: '보랏빛 마녀 상점 주인 sprites.png', w: 56, h: 76, bg: 'none' },
  { name: 'jar_empty', src: '반짝이는 빈 유리 물약병 아이콘.png', w: 22, h: 25, bg: 'none' },
  // 돼지 인턴 (지금은 '직원' 버튼 아이콘). 원본은 프로젝트 폴더에 있음
  { name: 'pig', src: '../따뜻한 빛 속 귀여운 픽셀 돼지.png', w: 48, h: 40, bg: 'none' },
  { name: 'jar_covered', src: '보라색 천으로 감싼 달빛 포션 병.png', w: 22, h: 25, bg: 'none' },

  // 동네 꼬마 (걷는 그림 1장. 게임에서 통통 튀며 걸음)
  { name: 'kid_side', src: '리본 모자를 쓴 사탕 막대 소년.png', w: 30, h: 36, bg: 'none', box: [30, 36] },
  { name: 'kid_front', src: '정면 픽셀 아트 소녀와 분홍 롤리팝.png', w: 30, h: 36, bg: 'none', box: [30, 36] },
  // 4단계 손님 (앞모습 1장 + 옆모습 1장, 통통 튀며 걸음)
  { name: 'granny_front', src: '꽃무늬 스카프를 쓴 픽셀 할머니-1.png', w: 38, h: 44, bg: 'none', box: [38, 44] },
  { name: 'granny_side', src: '꽃무늬 스카프의 장바구니 할머니-2.png', w: 38, h: 44, bg: 'none', box: [38, 44] },
  { name: 'worker_front', src: '피곤한 사무직원의 픽셀 아트 sprite-1.png', w: 36, h: 52, bg: 'none', box: [36, 52] },
  { name: 'worker_side', src: '피곤한 출근길 직장인 픽셀 아트-2.png', w: 36, h: 52, bg: 'none', box: [36, 52] },
  // 4단계 시설 (한 칸 = 48)
  { name: 'stall', src: '귀여운 픽셀 우유 판매대.png', w: 96, h: 64, bg: 'white', box: [96, 64] },
  { name: 'path', src: '픽셀 아트 흙길 타일 텍스처.png', w: 48, h: 48, bg: 'none', fill: true },
  { name: 'bench', src: '하트 장식 정원 벤치-1.png', w: 46, h: 40, bg: 'white', box: [48, 40] },
  { name: 'flowerbed', src: '파스텔 꽃밭 울타리 픽셀 아트-2.png', w: 46, h: 40, bg: 'white', box: [48, 40] },
  // 등급 시설, 연구실 (2×2칸 = 96×96, 위로 조금 넘쳐도 됨)
  { name: 'barn_new', src: '아늑한 농장 헛간과 풍향계.png', w: 104, h: 104, bg: 'white' },
  { name: 'lab', src: '분홍 지붕의 아늑한 포션 상점.png', w: 100, h: 100, bg: 'white' },
  { name: 'windmill', src: '파스텔 하트 풍차와 딸기 바구니.png', w: 100, h: 120, bg: 'white' },
  { name: 'fountain', src: '우유 하트 분수와 귀여운 얼룩소.png', w: 96, h: 100, bg: 'white' },
  { name: 'photozone', src: '귀여운 픽셀 카우 포토프레임.png', w: 48, h: 50, bg: 'white' },
  { name: 'cafe', src: '우유와 디저트가 있는 아늑한 픽셀 카페.png', w: 148, h: 104, bg: 'white' },
  // 꿀꿀 인턴 표정 (메뉴 개발 창, 같은 칸 크기)
  ...[['pig_yay', '반짝이는 앞치마 돼지-1.png'], ['pig_hmm', '앞치마를 입은 호기심 많은 아기 돼지-2.png'], ['pig_faint', '기절한 앞치마 돼지와 별들-3.png']].map(([name, src]) => ({ name, src, w: 56, h: 48, bg: 'white', box: [56, 48] })),
  // 꾸미기 장식 (한 장에 2줄 5칸, 1칸짜리)
  ...['tree', 'pot', 'lamp', 'scarecrow', 'milkcan', 'haybale', 'birdhouse', 'pinwheel', 'mailbox', 'signpost'].map((n, i) => ({ name: `decor_${n}`, src: '귀여운 농장 장식 픽셀 스티커 시트.png', part: [5, 2, i], w: 44, h: 46, bg: 'white', main: true, box: [48, 48] })),
  // 작은 아이콘 (금화, 우유병, 하트). HTML 글자 옆에 씀
  ...['coin', 'milk', 'heart'].map((n, i) => ({ name: `icon_${n}`, src: '귀여운 복고풍 소 아이콘 세트.png', pieces: i, w: 16, h: 16, bg: 'white', box: [16, 16] })),

  // 이야기 그림 (assets/story/, 대사 창 위 액자 320×200). 이름 끝 _girl / _boy 는 그 주인공일 때만 나옴
  ...[
    ['story_bus_boy', '벚꽃길 버스정류장의 작은 여행자-2.png'],
    ['story_bus_girl', '벚꽃길을 떠나는 버스와 소녀-1.png'],
    ['story_letter', '따뜻한 픽셀 농장 풍경.png'],
    ['story_note', '딸기와 꽃봉인 편지의 아늑한 책상 풍경.png'],
    ['story_postcard', '햇살 가득한 우체통과 엽서.png'],
  ].map(([name, src]) => ({ name, src, w: 320, h: 200, bg: 'none', fill: true, dir: 'assets/story' })),
  { name: 'story_pig', src: '한밤중 우유 소동.png', w: 320, h: 200, bg: 'none', fill: true, dir: 'assets/story' },
  { name: 'story_grandma', src: '꽃무늬 두건 할머니와 채소 바구니.png', w: 140, h: 176, bg: 'white', dir: 'assets/story' },
];

/** 하늘(파랑)과 구름(흰색) */
const isSky = (d, i) => (d[i + 2] > 170 && d[i + 2] > d[i] + 35 && d[i + 2] > d[i + 1] + 5) || (d[i] > 205 && d[i + 1] > 215 && d[i + 2] > 225);

const near = (d, i) => d[i] > 205 && d[i + 1] > 205 && d[i + 2] > 205;

/** 바깥에서부터 이어진 흰색만 투명하게 */
function clearWhite(d, W, Hh, test = near, fromBottom = true) {
  const seen = new Uint8Array(W * Hh);
  const stack = [];
  const push = (x, y) => {
    const p = y * W + x;
    if (seen[p]) return;
    seen[p] = 1;
    if (d[p * 4 + 3] < 20 || test(d, p * 4)) stack.push(p);
  };
  for (let x = 0; x < W; x++) {
    push(x, 0);
    if (fromBottom) push(x, Hh - 1);
  }
  for (let y = 0; y < (fromBottom ? Hh : Hh / 2); y++) push(0, y), push(W - 1, y);
  while (stack.length) {
    const p = stack.pop();
    d[p * 4 + 3] = 0;
    const x = p % W;
    const y = (p / W) | 0;
    if (x > 0) push(x - 1, y);
    if (x < W - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < Hh - 1) push(x, y + 1);
  }
}

/** 투명한 세로 틈으로 나뉜 조각들의 [시작, 끝] 열 */
function columnPieces(d, W, Hh) {
  const filled = [];
  for (let x = 0; x < W; x++) {
    let n = 0;
    for (let y = 0; y < Hh; y++) if (d[(y * W + x) * 4 + 3] > 20) n++;
    filled.push(n > 2);
  }
  const out = [];
  let start = -1;
  for (let x = 0; x <= W; x++) {
    if (x < W && filled[x]) {
      if (start < 0) start = x;
    } else if (start >= 0) {
      if (x - start > 20) out.push([start, x - 1]);
      start = -1;
    }
  }
  return out;
}

function bbox(d, W, Hh) {
  let x1 = W, y1 = Hh, x2 = -1, y2 = -1;
  for (let y = 0; y < Hh; y++)
    for (let x = 0; x < W; x++)
      if (d[(y * W + x) * 4 + 3] > 20) {
        if (x < x1) x1 = x;
        if (x > x2) x2 = x;
        if (y < y1) y1 = y;
        if (y > y2) y2 = y;
      }
  return { left: x1, top: y1, width: x2 - x1 + 1, height: y2 - y1 + 1 };
}

async function raw(img) {
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { d: data, W: info.width, H: info.height };
}
const fromRaw = (d, W, Hh) => sharp(d, { raw: { width: W, height: Hh, channels: 4 } });

/** 큰 덩어리만 남기고, 옆 그림에서 넘어온 작은 조각은 지움 (main: true) */
function keepMain(d, W, Hh) {
  const lab = new Int32Array(W * Hh).fill(-1);
  const sizes = [];
  for (let s0 = 0; s0 < W * Hh; s0++) {
    if (lab[s0] !== -1 || d[s0 * 4 + 3] === 0) continue;
    const id = sizes.length;
    let n = 0;
    const st = [s0];
    lab[s0] = id;
    while (st.length) {
      const p = st.pop();
      n++;
      const x = p % W, y = (p - x) / W;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= Hh) continue;
          const q = ny * W + nx;
          if (lab[q] === -1 && d[q * 4 + 3] !== 0) { lab[q] = id; st.push(q); }
        }
    }
    sizes.push(n);
  }
  const big = Math.max(0, ...sizes);
  for (let p = 0; p < W * Hh; p++) if (lab[p] !== -1 && sizes[lab[p]] < big * 0.05) d[p * 4 + 3] = 0;
}

async function build(e) {
  let img = sharp(path.join(SRC, e.src));
  if (e.part) {
    const m = await img.metadata();
    const [cols, rows, i] = e.part;
    const cw = Math.floor(m.width / cols);
    const ch = Math.floor(m.height / rows);
    img = sharp(await img.extract({ left: (i % cols) * cw, top: Math.floor(i / cols) * ch, width: cw, height: ch }).png().toBuffer());
  }
  let { d, W, H: Hh } = await raw(img);
  if (e.bg === 'white') clearWhite(d, W, Hh);
  if (e.bg === 'sky') {
    clearWhite(d, W, Hh, isSky, false);
    // 아치 안쪽처럼 갇힌 하늘도 위쪽 절반에서는 지움
    for (let i = 0; i < (W * Hh * 4) / 2; i += 4) if (isSky(d, i)) d[i + 3] = 0;
  }
  if (e.main) keepMain(d, W, Hh);
  if (e.allWhite) for (let i = 0; i < d.length; i += 4) if (near(d, i)) d[i + 3] = 0;
  if (e.pieces !== undefined) {
    const [a, b] = columnPieces(d, W, Hh)[e.pieces];
    ({ d, W, H: Hh } = await raw(fromRaw(d, W, Hh).extract({ left: a, top: 0, width: b - a + 1, height: Hh })));
  }
  const bb = bbox(d, W, Hh);
  let cut = fromRaw(d, W, Hh).extract(bb);
  if (e.inset) {
    const ix = Math.round(bb.width * e.inset);
    const iy = Math.round(bb.height * e.inset);
    ({ d, W, H: Hh } = await raw(cut));
    cut = fromRaw(d, W, Hh).extract({ left: ix, top: iy, width: W - ix * 2, height: Hh - iy * 2 });
  }
  const resized = await cut
    .resize(e.w * HD, e.h * HD, { fit: e.fill ? 'cover' : 'inside', kernel: e.kernel ?? 'lanczos3' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = resized.data;
  for (let i = 3; i < out.length; i += 4) out[i] = out[i] < 128 ? 0 : 255;
  if (e.noGray)
    for (let i = 0; i < out.length; i += 4) {
      const mx = Math.max(out[i], out[i + 1], out[i + 2]);
      const mn = Math.min(out[i], out[i + 1], out[i + 2]);
      if (mx - mn < 28 && mx > 100 && mx < 230) out[i + 3] = 0;
    }
  let final = sharp(out, { raw: { width: resized.info.width, height: resized.info.height, channels: 4 } });
  if (e.box) {
    const [bw, bh] = e.box.map((v) => v * HD);
    const left = Math.floor((bw - resized.info.width) / 2);
    const top = bh - resized.info.height;
    final = final.extend({ left, right: bw - resized.info.width - left, top, bottom: 0, background: { r: 0, g: 0, b: 0, alpha: 0 } });
  }
  fs.mkdirSync(e.dir ?? OUT, { recursive: true });
  const file = path.join(e.dir ?? OUT, `${e.name}.png`);
  await final.png().toFile(file);
  const m = await sharp(file).metadata();
  console.log(`${e.name.padEnd(18)} ${m.width}x${m.height}  <- ${e.src}`);
}

fs.mkdirSync(OUT, { recursive: true });
const only = process.argv[2];
for (const e of LIST) if (!only || e.name.startsWith(only)) await build(e);
