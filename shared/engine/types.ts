// Core shared types for Fortune Floes.
// Used identically by the PartyKit server (authoritative) and the React client (render-only mirror).

export type SuitToken = "fish" | "shell" | "snowflake" | "star";
export const ALL_SUITS: SuitToken[] = ["fish", "shell", "snowflake", "star"];

export type SquareType = "bank" | "shop" | "chance" | "suit";

export interface StaticSquare {
  id: number;
  type: SquareType;
  /** Only for type === "suit" */
  suit?: SuitToken;
  /** Only for type === "shop" */
  shopDefaults?: {
    baseValue: number;
    basePrice: number;
    maxCapital: number;
  };
  /** Render position on the SVG board (0..1 normalized) */
  pos: { x: number; y: number };
  label: string;
  /** Which of the 4 colour-coded districts this square belongs to (0-3) — owning every
   * shop in a district gives a bonus, and the colour makes it obvious at a glance which
   * shops are grouped together. */
  district: number;
}

export interface ShopState {
  squareId: number;
  ownerId: string | null;
  value: number;
  price: number;
  maxCapital: number;
  invested: number;
}

export interface PlayerState {
  id: string;
  name: string;
  characterId: string;
  seat: number;
  cash: number;
  position: number;
  suits: SuitToken[];
  level: number;
  connected: boolean;
  bankrupt: boolean;
  shopsClosedForOneRound: boolean;
  lastActionAt: number;
}

export type TurnPhase =
  | "awaiting-roll"
  | "awaiting-shop-decision"
  | "awaiting-debt-settlement"
  | "turn-end";

export interface PendingShopDecision {
  squareId: number;
  kind: "buy" | "invest";
}

export interface CardDraw {
  cardId: string;
  name: string;
  flavor: string;
  resultLog: string;
}

export interface GameSettings {
  targetNetWorth: number;
  maxPlayers: number;
}

export type GamePhase = "lobby" | "playing" | "ended";

export interface LogEntry {
  id: number;
  text: string;
  at: number;
}

export interface GameState {
  phase: GamePhase;
  settings: GameSettings;
  players: PlayerState[];
  shops: Record<number, ShopState>;
  currentPlayerIndex: number;
  turnPhase: TurnPhase;
  lastRoll: number | null;
  pendingDecision: PendingShopDecision | null;
  lastCardDraw: CardDraw | null;
  winnerId: string | null;
  log: LogEntry[];
  rngState: number;
  nextLogId: number;
}

export type ClientAction =
  | { type: "JOIN"; name: string; characterId: string }
  | { type: "START_GAME" }
  | { type: "ROLL_DICE" }
  | { type: "BUY_SHOP"; accept: boolean }
  | { type: "INVEST_SHOP"; accept: boolean; amount: number }
  | { type: "SELL_SHOP"; squareId: number }
  | { type: "SET_TARGET_NET_WORTH"; amount: number };

/** Selling a shop back to the bank to cover a cash shortfall only pays this fraction of its value. */
export const FORCED_SALE_FRACTION = 0.75;

export function netWorth(state: GameState, player: PlayerState): number {
  let total = player.cash;
  for (const shop of Object.values(state.shops)) {
    if (shop.ownerId === player.id) total += shop.value;
  }
  return total;
}
