import '@fontsource/jua/korean-400.css';
import '@fontsource/jua/latin-400.css';
import Phaser from 'phaser';
import './ui/style.css';
import { Clock } from './core/clock';
import { clearSave, loadGame, saveGame } from './core/save';
import { building } from './core/data';
import { hasLab } from './core/farm';
import { BootScene } from './scenes/BootScene';
import { Ctx } from './scenes/ctx';
import { FarmScene } from './scenes/FarmScene';
import { GAME_H, GAME_W, ZOOM } from './scenes/layout';
import { MAP_SPOTS } from './scenes/places';
import { ShopScene } from './scenes/ShopScene';
import { TownScene } from './scenes/TownScene';
import { openAnimalList, openAnimalPanel, openMap } from './ui/screens';
import { Music } from './ui/music';
import { openGoals } from './ui/goals';
import { openMenuLab } from './ui/menu';
import { stepIndex } from './core/story';
import { Ui } from './ui/ui';

const stage = document.getElementById('stage')!;
const uiRoot = document.getElementById('ui')!;

// 360×640 비율을 유지한 채 창에 맞춘다. 남는 곳은 배경색.
function fitStage() {
  const scale = Math.min(window.innerWidth / GAME_W, window.innerHeight / GAME_H);
  stage.style.width = `${Math.floor(GAME_W * scale)}px`;
  stage.style.height = `${Math.floor(GAME_H * scale)}px`;
  uiRoot.style.transform = `scale(${scale})`;
}
fitStage();
window.addEventListener('resize', fitStage);

// 저장된 게임 이어하기
const state = loadGame(localStorage);
const clock = new Clock(state.elapsed);
const ui = new Ui(uiRoot, clock, state);
const ctx = new Ctx(clock, state, ui);
const music = new Music(); // 화면을 처음 누르면 시작
ctx.sound = music;
music.setTrack(state.place === 'shop' ? 'shop' : 'farm');

// 자동 저장
let resetting = false;
const save = () => {
  if (!resetting) saveGame(localStorage, state);
};
window.setInterval(save, 3000);
window.addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => document.hidden && save());

// 아래 버튼 5개. 짓기는 이야기에서 매점 차례에 열림, 메뉴와 직원은 아직 (GAME_SPEC 7번 표)
ui.setLocked(ctx.locked());
// 이야기가 끝나면 할 일 줄을 눌러 목표(엽서 숙제, 대회)를 봄
ui.onGoal = () => {
  if (!ctx.busy && state.story.step >= stepIndex('free')) openGoals(ctx);
};
ui.onMenu = (id) => {
  if (ctx.busy) return;
  switch (id) {
    case 'animal':
      return openAnimalList(ctx, (a) => openAnimalPanel(ctx, a));
    case 'town':
      return openMap(ctx, MAP_SPOTS, () => {
        resetting = true;
        clearSave(localStorage);
        location.reload();
      }, music);
    case 'build': {
      if (ctx.locked().includes('build')) return ui.toast('짓기: 이야기를 조금 더 진행하면 열려요');
      // 짓기는 내 농장에서만
      if (state.place !== 'farm') {
        ctx.wantBuild = true;
        return ctx.go('farm');
      }
      return (ctx.game.scene.getScene('farm') as FarmScene).openBuild();
    }
    case 'menu':
      if (!state.pig) return ui.toast('메뉴 개발: 1년 차 4월에 열려요');
      if (!hasLab(state)) return ui.toast(`꿀꿀 인턴의 연구실을 먼저 지어요 (짓기 → 연구실 ${building('lab').cost}코인)`, 2400);
      ui.pulseMenu(null);
      return openMenuLab(ctx);
    case 'staff':
      return ui.toast('직원: 2년 차에 열려요');
  }
};

// 장소를 여러 번 다시 열어도 안 되면: 저장하고 새로고침
ctx.onStuck = () => {
  save();
  // 새로고침해도 또 막히면 계속 새로고침하지 않게 (1분에 한 번만)
  const last = Number(sessionStorage.getItem('moomooland.reload') ?? 0);
  if (Date.now() - last < 60_000) return ui.loading(null);
  sessionStorage.setItem('moomooland.reload', String(Date.now()));
  location.reload();
};

// 한 프레임에서 오류가 나도 게임 전체가 멈추지 않게 (Phaser는 오류가 나면 다음 프레임을 안 부름).
// 오류 글을 바로 띄우지 않고, 오류가 이어지면 '다시 불러오는 중…'을 덮고 지금 장소를 다시 그림
let badFrames = 0;
const step = Phaser.Game.prototype.step;
Phaser.Game.prototype.step = function (time: number, delta: number) {
  try {
    step.call(this, time, delta);
    badFrames = 0;
  } catch (e) {
    console.error(e);
    if (++badFrames >= 10) {
      badFrames = 0;
      ctx.reopen();
    }
  }
};

ctx.game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_W * ZOOM,
  height: GAME_H * ZOOM,
  pixelArt: true,
  // 손가락 하나가 '눌린 채'로 남아도 다른 터치는 먹게 여유를 둠
  input: { activePointers: 3 },
  backgroundColor: '#9fcf73',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [new BootScene(ctx), new FarmScene(ctx), new TownScene(ctx), new ShopScene(ctx)],
});

// 개발 중 확인용
if (import.meta.env.DEV) Object.assign(window, { moo: ctx });
