// 아래 버튼 5개의 작은 픽셀 아이콘 (16×16). 한 글자 = 한 픽셀.
// 실행: node scripts/icons.mjs  → assets/sprites/ui_*.png (2배 크기로 저장)
import sharp from 'sharp';

const PAL = {
  '.': null,
  k: '#4a2c1d', // 외곽선
  w: '#fffaf0', // 흰색
  s: '#e8dcc8', // 흰색 그늘
  n: '#8a5a44', // 갈색 얼룩
  p: '#f7a8b8', // 분홍
  P: '#e8788e', // 진한 분홍
  y: '#ffd866', // 노랑
  Y: '#e8a93a', // 진한 노랑
  b: '#d39a68', // 나무
  B: '#a8693f', // 진한 나무
  g: '#c9c4d8', // 쇠
  G: '#8f87a6', // 진한 쇠
  r: '#f07a6a', // 빨간 지붕
  R: '#c9524a',
  u: '#9ed0f0', // 하늘색
  U: '#6aa8d8',
  l: '#9fd36a', // 잎
};

const ICONS = {
  // 짓기: 망치
  build: [
    '................',
    '...kkkkkkkk.....',
    '..kggggggggkk...',
    '..kgwggggggkGk..',
    '..kggggggggkGk..',
    '..kGGGGGGGGkk...',
    '...kkkkbkkkk....',
    '......kbk.......',
    '......kbk.......',
    '......kbBk......',
    '......kbBk......',
    '......kbBk......',
    '......kbBk......',
    '......kBBk......',
    '.......kk.......',
    '................',
  ],
  // 동물: 젖소 얼굴
  animal: [
    '................',
    '..kk........kk..',
    '..kyk......kyk..',
    '.kkykkkkkkkkykk.',
    'kpkwwwwwwnnnwkpk',
    'kppkwwwwnnnnkppk',
    '.kkwwkwwwnknwkk.',
    '...kwwwwwwnnwk..',
    '...kwwwwwwwwwk..',
    '..kpppppppppppk.',
    '..kppkpppppkppk.',
    '..kpppppppppppk.',
    '...kkkkkkkkkkk..',
    '................',
    '................',
    '................',
  ],
  // 메뉴: 빨대 꽂은 딸기우유 컵
  menu: [
    '................',
    '..........kk....',
    '.........kPk....',
    '........kPk.....',
    '....kkkkkPkkk...',
    '...kwwwwkPwwwk..',
    '...kkkkkkkkkkk..',
    '....kppppppppk..',
    '....kpwpppppPk..',
    '....kpwpppppPk..',
    '....kppppppPPk..',
    '.....kppppPPk...',
    '.....kppppPPk...',
    '......kkkkkk....',
    '................',
    '................',
  ],
  // 직원: 돼지 얼굴
  staff: [
    '................',
    '..kk........kk..',
    '..kPk......kPk..',
    '..kPpkkkkkkpPk..',
    '..kpppppppppPk..',
    '.kpppppppppppPk.',
    '.kppkppppppkpPk.',
    '.kppppppppppppk.',
    '.kpppkkkkkkppPk.',
    '.kppkPPkkPPkpPk.',
    '.kpppkkkkkkppPk.',
    '..kpppppppppPk..',
    '...kkkkkkkkkk...',
    '................',
    '................',
    '................',
  ],
  // 마을: 빨간 지붕 작은 집
  town: [
    '................',
    '.......kk.......',
    '......krrk......',
    '.....krrrrk.....',
    '....krrrrrrk....',
    '...krrrrrrrRk...',
    '..kkkkkkkkkkkk..',
    '...kwwwwwwwwk...',
    '...kwkkwwkkwk...',
    '...kwkuwwkukk...',
    '...kwkkwwkkwk...',
    '...kwwwkkwwwk...',
    '.l.kwwwkbkwwk.l.',
    'lllkwwwkbkwwklll',
    '.kkkkkkkkkkkkkk.',
    '................',
  ],
};

const SCALE = 2; // 게임은 2배 해상도
for (const [name, rows] of Object.entries(ICONS)) {
  const W = 16;
  const H = rows.length;
  const buf = Buffer.alloc(W * H * 4);
  rows.forEach((row, y) => {
    if (row.length !== W) throw new Error(`${name} ${y}번째 줄 길이 ${row.length}`);
    [...row].forEach((ch, x) => {
      if (!(ch in PAL)) throw new Error(`${name}: 모르는 색 '${ch}'`);
      const hex = PAL[ch];
      if (!hex) return;
      const i = (y * W + x) * 4;
      buf[i] = parseInt(hex.slice(1, 3), 16);
      buf[i + 1] = parseInt(hex.slice(3, 5), 16);
      buf[i + 2] = parseInt(hex.slice(5, 7), 16);
      buf[i + 3] = 255;
    });
  });
  await sharp(buf, { raw: { width: W, height: H, channels: 4 } })
    .resize(W * SCALE, H * SCALE, { kernel: 'nearest' })
    .png()
    .toFile(`assets/sprites/ui_${name}.png`);
  console.log(`ui_${name}`);
}
