// 시작 장면 진행. 대사는 data/story.json.
import type { StoryLine, StoryStep } from './data';
import { start, story } from './data';
import type { GameState } from './state';

export function currentStep(state: GameState): StoryStep {
  return story.steps[Math.min(state.story.step, story.steps.length - 1)];
}

/** 무슨 일이 일어났다고 알림. 지금 단계의 조건이면 다음 단계로 넘어가고 true */
export function storyEvent(state: GameState, event: string): boolean {
  if (currentStep(state).until !== event) return false;
  if (state.story.step >= story.steps.length - 1) return false;
  state.story.step++;
  state.story.linesShown = false;
  for (const [id, n] of Object.entries(currentStep(state).give ?? {})) state.snacks[id] = (state.snacks[id] ?? 0) + n;
  return true;
}

/** 아직 다 안 본 대사. 끝까지 보면 markLinesShown을 부른다 (중간에 새로고침하면 다시 나옴) */
export function pendingLines(state: GameState): StoryLine[] {
  if (state.story.linesShown) return [];
  return currentStep(state).lines.map((l) => ({ ...l, text: fill(state, l.text) }));
}

export function markLinesShown(state: GameState) {
  state.story.linesShown = true;
}

export function goalText(state: GameState): string {
  return fill(state, currentStep(state).goal);
}

export function inStory(state: GameState, id: string): boolean {
  return currentStep(state).id === id;
}

function fill(state: GameState, text: string): string {
  const cow = state.animals[0]?.name ?? '젖소';
  return text
    .replaceAll('{cow}', cow)
    .replaceAll('{coins}', String(state.coins))
    .replaceAll('{plenty}', String(start.plentyMilk))
    .replaceAll('{stock}', String(milkStock(state)));
}

/** 이야기 단계 번호 (없으면 끝 번호 + 1, 즉 영영 안 옴) */
export function stepIndex(id: string): number {
  const i = story.steps.findIndex((s) => s.id === id);
  return i < 0 ? story.steps.length : i;
}

/** 축사 창고에 있는 상품 수 (모든 맛 합) */
export function milkStock(state: GameState): number {
  return Object.values(state.products).reduce((a, n) => a + n, 0);
}
