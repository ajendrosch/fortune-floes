import type { GameState, PlayerState } from "./types";

export const BASE_SALARY = 300;
export const PROMOTION_BONUS_PER_LEVEL = 200;
export const SHOP_BONUS_DIVISOR = 8;

export function shopTotalValue(state: GameState, player: PlayerState): number {
  let total = 0;
  for (const shop of Object.values(state.shops)) {
    if (shop.ownerId === player.id) total += shop.value;
  }
  return total;
}

/** Called when a player lands on the bank holding all four suit tokens. */
export function computeSalary(state: GameState, player: PlayerState): number {
  const shopBonus = Math.round(shopTotalValue(state, player) / SHOP_BONUS_DIVISOR);
  const promotionBonus = PROMOTION_BONUS_PER_LEVEL * (player.level + 1);
  return BASE_SALARY + promotionBonus + shopBonus;
}
