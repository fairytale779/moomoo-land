// 목장 레벨: 시간과 판매로 쌓이는 경험치. 숫자는 data/levels.json.
import { levels } from './data';
import type { GameState } from './state';

/** 이 레벨에서 다음 레벨까지 필요한 경험치 */
export function xpToNext(level: number): number {
  return levels.need.base + levels.need.step * (level - 1);
}

export type LevelReward = { ideas: number } | { snack: string; amount: number } | { coins: number };

/** 이 레벨이 되면 받는 선물 (아이디어 → 간식 → 코인 순으로 돎) */
export function rewardFor(level: number): LevelReward {
  const r = levels.rewards;
  const turn = (level - 2) % 3;
  if (turn === 0) return { ideas: r.ideas.base + Math.floor(level / r.ideas.perLevels) };
  if (turn === 1) return { snack: r.snack.snacks[Math.floor((level - 2) / 3) % r.snack.snacks.length], amount: r.snack.amount };
  return { coins: r.coins.perLevel * level };
}

/** 경험치를 더하고, 오른 레벨들을 돌려줌 (선물은 바로 받음) */
export function gainXp(state: GameState, n: number): number[] {
  const ups: number[] = [];
  if (n <= 0) return ups;
  state.xp += n;
  while (state.level < levels.maxLevel && state.xp >= xpToNext(state.level)) {
    state.xp -= xpToNext(state.level);
    state.level++;
    ups.push(state.level);
    const r = rewardFor(state.level);
    if ('ideas' in r) state.ideas += r.ideas;
    else if ('snack' in r) state.snacks[r.snack] = (state.snacks[r.snack] ?? 0) + r.amount;
    else state.coins += r.coins;
  }
  return ups;
}

/** 번 코인: 등급 조건(earned)에 쌓이고 경험치도 됨 */
export function addEarned(state: GameState, coins: number) {
  state.earned += coins;
  state.coinXp += coins;
  const xp = Math.floor(state.coinXp / levels.xp.coinsPerXp);
  state.coinXp -= xp * levels.xp.coinsPerXp;
  gainXp(state, xp);
}
