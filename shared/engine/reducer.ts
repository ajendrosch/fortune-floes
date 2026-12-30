import { BOARD, BOARD_LENGTH, shopSquaresInDistrict, squareAt } from "./board";
import { CARDS, type CardDefinition } from "./cards";
import { computeSalary } from "./salary";
import { nextRandom, pickIndex, rollDie } from "./rng";
import {
  ALL_SUITS,
  FORCED_SALE_FRACTION,
  type ClientAction,
  type GameState,
  type LogEntry,
  type PlayerState,
  type ShopState,
  netWorth,
} from "./types";

export const STARTING_CASH = 1500;
export const DEFAULT_TARGET_NET_WORTH = 10000;
export const MAX_PLAYERS = 4;
export const INVEST_STEP = 100;
const CONNECTION_BONUS_PER_SHOP = 0.08;

export function createInitialState(seed: number): GameState {
  const shops: Record<number, ShopState> = {};
  for (const square of BOARD) {
    if (square.type === "shop" && square.shopDefaults) {
      shops[square.id] = {
        squareId: square.id,
        ownerId: null,
        value: square.shopDefaults.baseValue,
        price: square.shopDefaults.basePrice,
        maxCapital: square.shopDefaults.maxCapital,
        invested: 0,
      };
    }
  }
  return {
    phase: "lobby",
    settings: { targetNetWorth: DEFAULT_TARGET_NET_WORTH, maxPlayers: MAX_PLAYERS },
    players: [],
    shops,
    currentPlayerIndex: 0,
    turnPhase: "awaiting-roll",
    lastRoll: null,
    pendingDecision: null,
    lastCardDraw: null,
    winnerId: null,
    log: [],
    rngState: seed,
    nextLogId: 1,
  };
}

function pushLog(state: GameState, text: string): GameState {
  const entry: LogEntry = { id: state.nextLogId, text, at: Date.now() };
  return { ...state, log: [...state.log.slice(-49), entry], nextLogId: state.nextLogId + 1 };
}

function currentPlayer(state: GameState): PlayerState {
  const p = state.players[state.currentPlayerIndex];
  if (!p) throw new Error("No current player");
  return p;
}

function updatePlayer(state: GameState, playerId: string, fn: (p: PlayerState) => PlayerState): GameState {
  return { ...state, players: state.players.map((p) => (p.id === playerId ? fn(p) : p)) };
}

function updateShop(state: GameState, squareId: number, fn: (s: ShopState) => ShopState): GameState {
  const shop = state.shops[squareId];
  if (!shop) return state;
  return { ...state, shops: { ...state.shops, [squareId]: fn(shop) } };
}

/** Deducts cash — can go negative on purpose; resolveCashState() handles what happens next
 * (forcing a shop sale to cover the shortfall, or declaring bankruptcy if that's not possible). */
function debitCash(state: GameState, playerId: string, amount: number): GameState {
  return updatePlayer(state, playerId, (p) => ({ ...p, cash: p.cash - amount }));
}

function ownedShops(state: GameState, playerId: string): ShopState[] {
  return Object.values(state.shops).filter((sh) => sh.ownerId === playerId);
}

/** Sells a shop back to the bank for a fraction of its value — used both when a player
 * chooses to sell to cover a debt, and for the automatic cheapest-first liquidation applied
 * to a bystander who goes into debt from someone else's turn (e.g. a "pay everyone" card). */
function executeShopSale(state: GameState, playerId: string, squareId: number): GameState {
  let s = state;
  const shop = s.shops[squareId];
  const square = squareAt(squareId);
  if (!shop || shop.ownerId !== playerId || !square.shopDefaults) return s;
  const saleValue = Math.round(shop.value * FORCED_SALE_FRACTION);
  const player = s.players.find((p) => p.id === playerId)!;
  s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash + saleValue }));
  s = updateShop(s, squareId, (sh) => ({
    ...sh,
    ownerId: null,
    invested: 0,
    value: square.shopDefaults!.baseValue,
    price: square.shopDefaults!.basePrice,
    maxCapital: square.shopDefaults!.maxCapital,
  }));
  // The seller's remaining shops in this district just lost a neighbour — their bonus shrinks too.
  s = recalcDistrictPricing(s, playerId, square.district);
  return pushLog(s, `${player.name} sells ${square.label} back to the bank for ${saleValue} coins.`);
}

function declareBankrupt(state: GameState, playerId: string): GameState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.bankrupt) return state;
  let s = updatePlayer(state, playerId, (p) => ({ ...p, bankrupt: true, cash: 0 }));
  for (const shop of ownedShops(s, playerId)) {
    const square = squareAt(shop.squareId);
    if (!square.shopDefaults) continue;
    s = updateShop(s, shop.squareId, (sh) => ({
      ...sh,
      ownerId: null,
      invested: 0,
      value: square.shopDefaults!.baseValue,
      price: square.shopDefaults!.basePrice,
      maxCapital: square.shopDefaults!.maxCapital,
    }));
  }
  return pushLog(s, `${player.name} couldn't cover their debts even after selling everything, and has gone bankrupt.`);
}

/**
 * Called after any debit that might have pushed a player's cash negative.
 * - If it's the current player's own turn, they get an interactive "sell a shop to cover this"
 *   prompt (awaiting-debt-settlement) instead of being auto-bankrupted.
 * - If it's a bystander who went into debt from someone else's effect, we auto-sell their
 *   cheapest shops first (there's no clean way to interrupt someone else's turn to ask them).
 * - Either way, if there's nothing left to sell and cash is still negative, they go bankrupt.
 */
function resolveCashState(state: GameState, playerId: string): GameState {
  let s = state;
  let player = s.players.find((p) => p.id === playerId);
  if (!player || player.cash >= 0 || player.bankrupt) return s;

  const isCurrentActor = s.players[s.currentPlayerIndex]?.id === playerId;

  if (isCurrentActor) {
    if (ownedShops(s, playerId).length > 0) {
      return { ...s, turnPhase: "awaiting-debt-settlement" };
    }
    return declareBankrupt(s, playerId);
  }

  while (player!.cash < 0) {
    const shops = ownedShops(s, playerId);
    if (shops.length === 0) break;
    const cheapest = shops.reduce((a, b) => (a.value <= b.value ? a : b));
    s = executeShopSale(s, playerId, cheapest.squareId);
    player = s.players.find((p) => p.id === playerId);
  }
  if (player!.cash < 0) {
    s = declareBankrupt(s, playerId);
  }
  return s;
}

const DISTRICT_DOMINATION_BONUS = 1.5;

/** Shops in the same colour-coded district boost each other — the more of a district a
 * player owns, the bigger the boost, with a large extra bonus for owning every shop in it. */
function connectionMultiplier(state: GameState, playerId: string, squareId: number): number {
  const square = squareAt(squareId);
  const districtShops = shopSquaresInDistrict(square.district);
  const ownedInDistrict = districtShops.filter((sq) => state.shops[sq.id]?.ownerId === playerId).length;
  const base = 1 + (ownedInDistrict - 1) * CONNECTION_BONUS_PER_SHOP;
  const fullyOwned = ownedInDistrict > 0 && ownedInDistrict === districtShops.length;
  return fullyOwned ? base * DISTRICT_DOMINATION_BONUS : base;
}

function recalcShopPricing(state: GameState, squareId: number): GameState {
  const shop = state.shops[squareId];
  const square = squareAt(squareId);
  if (!shop || !square.shopDefaults || !shop.ownerId) return state;
  const mult = connectionMultiplier(state, shop.ownerId, squareId);
  const baseValue = square.shopDefaults.baseValue + shop.invested;
  return updateShop(state, squareId, (s) => ({
    ...s,
    value: Math.round(baseValue * mult),
    price: Math.round(square.shopDefaults!.basePrice * (baseValue / square.shopDefaults!.baseValue) * mult),
    maxCapital: Math.round(square.shopDefaults!.maxCapital * mult),
  }));
}

/** Whenever a player's shop count *within a district* changes (buying or selling a shop
 * there), every other shop they own in that same district needs its bonus re-applied too —
 * not just the one that was just bought/sold. */
function recalcDistrictPricing(state: GameState, playerId: string, district: number): GameState {
  let s = state;
  for (const sq of shopSquaresInDistrict(district)) {
    if (s.shops[sq.id]?.ownerId === playerId) {
      s = recalcShopPricing(s, sq.id);
    }
  }
  return s;
}

function endTurnAndAdvance(state: GameState): GameState {
  let s: GameState = { ...state, turnPhase: "awaiting-roll", pendingDecision: null, lastRoll: null };
  if (s.winnerId) return s;
  const alive = s.players.filter((p) => !p.bankrupt);
  if (alive.length <= 1 && s.players.length > 1) {
    s = { ...s, phase: "ended", winnerId: alive[0]?.id ?? null };
    return pushLog(s, alive[0] ? `${alive[0].name} wins — everyone else went bankrupt!` : "The game has ended.");
  }
  let next = (s.currentPlayerIndex + 1) % s.players.length;
  let guard = 0;
  while (s.players[next].bankrupt && guard < s.players.length) {
    next = (next + 1) % s.players.length;
    guard++;
  }
  return { ...s, currentPlayerIndex: next };
}

function applyCard(state: GameState, playerId: string, card: CardDefinition): GameState {
  let s = state;
  const player = () => s.players.find((p) => p.id === playerId)!;
  const effect = card.effect;
  switch (effect.kind) {
    case "MOVE_AGAIN": {
      const { roll, nextSeed } = rollDie(s.rngState);
      s = { ...s, rngState: nextSeed };
      s = movePlayer(s, playerId, roll);
      s = pushLog(s, `${player().name} rolled again and moved ${roll}.`);
      break;
    }
    case "MOVE_FORWARD":
      s = movePlayer(s, playerId, effect.squares);
      break;
    case "TELEPORT_TO_BANK":
      s = updatePlayer(s, playerId, (p) => ({ ...p, position: 0 }));
      s = resolveBankLanding(s, playerId);
      break;
    case "SHOP_VALUE_PERCENT": {
      for (const shop of Object.values(s.shops)) {
        if (shop.ownerId === playerId) {
          const square = squareAt(shop.squareId);
          if (!square.shopDefaults) continue;
          const newInvested = Math.max(0, shop.invested + Math.round(square.shopDefaults.baseValue * (effect.percent / 100)));
          s = updateShop(s, shop.squareId, (sh) => ({ ...sh, invested: newInvested }));
          s = recalcShopPricing(s, shop.squareId);
        }
      }
      break;
    }
    case "GAIN_FROM_BANK_TIMES_ROLL": {
      const { roll, nextSeed } = rollDie(s.rngState);
      s = { ...s, rngState: nextSeed };
      const amount = roll * effect.multiplier;
      s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash + amount }));
      s = pushLog(s, `${player().name} rolled ${roll} and earned ${amount} coins from the bank.`);
      break;
    }
    case "GAIN_FLAT":
      s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash + effect.amount }));
      break;
    case "PAY_FLAT":
      s = debitCash(s, playerId, effect.amount);
      s = resolveCashState(s, playerId);
      break;
    case "GAIN_FROM_EACH_PLAYER": {
      for (const other of s.players) {
        if (other.id === playerId || other.bankrupt) continue;
        s = debitCash(s, other.id, effect.amount);
        s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash + effect.amount }));
        s = resolveCashState(s, other.id);
      }
      break;
    }
    case "PAY_EACH_PLAYER": {
      for (const other of s.players) {
        if (other.id === playerId || other.bankrupt) continue;
        s = debitCash(s, playerId, effect.amount);
        s = updatePlayer(s, other.id, (p) => ({ ...p, cash: p.cash + effect.amount }));
      }
      s = resolveCashState(s, playerId);
      break;
    }
    case "GAIN_PER_SHOP": {
      const shopCount = Object.values(s.shops).filter((sh) => sh.ownerId === playerId).length;
      s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash + shopCount * effect.amount }));
      break;
    }
    case "GAIN_RANDOM_SUIT_OR_CASH": {
      const held = player().suits;
      const missing = ALL_SUITS.filter((su) => !held.includes(su));
      if (missing.length === 0) {
        s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash + effect.cashIfFull }));
      } else {
        const { index, nextSeed } = pickIndex(s.rngState, missing.length);
        s = { ...s, rngState: nextSeed };
        const suit = missing[index];
        s = updatePlayer(s, playerId, (p) => ({ ...p, suits: [...p.suits, suit] }));
      }
      break;
    }
    case "LOSE_ALL_SUITS":
      s = updatePlayer(s, playerId, (p) => ({ ...p, suits: [] }));
      break;
    case "GAIN_ALL_SUITS":
      s = updatePlayer(s, playerId, (p) => ({ ...p, suits: [...ALL_SUITS] }));
      break;
    case "SWAP_WITH_RANDOM_PLAYER": {
      const others = s.players.filter((p) => p.id !== playerId && !p.bankrupt);
      if (others.length > 0) {
        const { index, nextSeed } = pickIndex(s.rngState, others.length);
        s = { ...s, rngState: nextSeed };
        const other = others[index];
        const myPos = player().position;
        const otherPos = other.position;
        s = updatePlayer(s, playerId, (p) => ({ ...p, position: otherPos }));
        s = updatePlayer(s, other.id, (p) => ({ ...p, position: myPos }));
      }
      break;
    }
    case "CLOSE_OWN_SHOPS_ONE_ROUND":
      s = updatePlayer(s, playerId, (p) => ({ ...p, shopsClosedForOneRound: true }));
      break;
    case "RICHEST_PAYS_YOU_PERCENT": {
      const richest = [...s.players].filter((p) => !p.bankrupt).sort((a, b) => netWorth(s, b) - netWorth(s, a))[0];
      if (richest && richest.id !== playerId) {
        const amount = Math.max(0, Math.round(richest.cash * (effect.percent / 100)));
        s = debitCash(s, richest.id, amount);
        s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash + amount }));
        s = resolveCashState(s, richest.id);
      }
      break;
    }
    case "PAY_LAST_PLACE_PERCENT": {
      const last = [...s.players].filter((p) => !p.bankrupt).sort((a, b) => netWorth(s, a) - netWorth(s, b))[0];
      if (last && last.id !== playerId) {
        const amount = Math.max(0, Math.round(player().cash * (effect.percent / 100)));
        s = debitCash(s, playerId, amount);
        s = updatePlayer(s, last.id, (p) => ({ ...p, cash: p.cash + amount }));
        s = resolveCashState(s, playerId);
      }
      break;
    }
  }
  return s;
}

function movePlayer(state: GameState, playerId: string, steps: number): GameState {
  let s = state;
  const player = s.players.find((p) => p.id === playerId)!;
  const from = player.position;
  const to = (from + steps) % BOARD_LENGTH;
  // Collect suit tokens for every suit square passed over or landed on.
  let collected: typeof player.suits = [];
  for (let i = 1; i <= steps; i++) {
    const sq = squareAt(from + i);
    if (sq.type === "suit" && sq.suit && !player.suits.includes(sq.suit) && !collected.includes(sq.suit)) {
      collected.push(sq.suit);
    }
  }
  s = updatePlayer(s, playerId, (p) => ({ ...p, position: to, suits: [...p.suits, ...collected] }));
  if (collected.length > 0) {
    s = pushLog(s, `${player.name} picked up ${collected.join(", ")} on the way.`);
  }
  return resolveLanding(s, playerId, to);
}

function resolveBankLanding(state: GameState, playerId: string): GameState {
  let s = state;
  const player = s.players.find((p) => p.id === playerId)!;
  if (player.suits.length === ALL_SUITS.length) {
    const salary = computeSalary(s, player);
    s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash + salary, suits: [], level: p.level + 1 }));
    s = pushLog(s, `${player.name} delivered a full set of tokens and earned ${salary} coins (level ${player.level + 1})!`);
  }
  const updated = s.players.find((p) => p.id === playerId)!;
  if (netWorth(s, updated) >= s.settings.targetNetWorth) {
    s = { ...s, phase: "ended", winnerId: playerId };
    s = pushLog(s, `${updated.name} reached ${s.settings.targetNetWorth} net worth and wins the game!`);
  }
  return s;
}

function resolveLanding(state: GameState, playerId: string, squareId: number): GameState {
  let s = state;
  const square = squareAt(squareId);
  const player = s.players.find((p) => p.id === playerId)!;

  if (square.type === "bank") {
    s = resolveBankLanding(s, playerId);
    s = { ...s, turnPhase: "turn-end" };
    return s;
  }

  if (square.type === "chance") {
    const { index, nextSeed } = pickIndex(s.rngState, CARDS.length);
    s = { ...s, rngState: nextSeed };
    const card = CARDS[index];
    s = { ...s, lastCardDraw: { cardId: card.id, name: card.name, flavor: card.flavor, resultLog: "" } };
    s = pushLog(s, `${player.name} drew "${card.name}": ${card.flavor}`);
    s = applyCard(s, playerId, card);
    // A card may have landed the player on a shop needing a buy/invest decision (via
    // MOVE_AGAIN/MOVE_FORWARD/TELEPORT_TO_BANK), or put them into debt needing a forced
    // sale (via a pay-out effect) — don't clobber either of those with "turn-end".
    if (s.turnPhase !== "awaiting-shop-decision" && s.turnPhase !== "awaiting-debt-settlement") {
      s = { ...s, turnPhase: "turn-end" };
    }
    return s;
  }

  if (square.type === "suit") {
    // Suit was already collected in movePlayer's pass-over loop (landing counts as passing over too).
    s = { ...s, turnPhase: "turn-end" };
    return s;
  }

  if (square.type === "shop") {
    const shop = s.shops[squareId];
    if (!shop) return { ...s, turnPhase: "turn-end" };
    if (shop.ownerId === null) {
      return { ...s, turnPhase: "awaiting-shop-decision", pendingDecision: { squareId, kind: "buy" } };
    }
    if (shop.ownerId === playerId) {
      return { ...s, turnPhase: "awaiting-shop-decision", pendingDecision: { squareId, kind: "invest" } };
    }
    const owner = s.players.find((p) => p.id === shop.ownerId);
    if (owner && !owner.shopsClosedForOneRound) {
      s = debitCash(s, playerId, shop.price);
      s = updatePlayer(s, shop.ownerId, (p) => ({ ...p, cash: p.cash + shop.price }));
      s = pushLog(s, `${player.name} paid ${shop.price} coins to shop at ${square.label} (owned by ${owner.name}).`);
      s = resolveCashState(s, playerId);
    } else if (owner) {
      s = pushLog(s, `${square.label} is closed today — ${player.name} shops for free.`);
    }
    if (s.turnPhase !== "awaiting-debt-settlement") {
      s = { ...s, turnPhase: "turn-end" };
    }
    return s;
  }

  return { ...s, turnPhase: "turn-end" };
}

function clearShopsClosedFlagFor(state: GameState, playerId: string): GameState {
  return updatePlayer(state, playerId, (p) => ({ ...p, shopsClosedForOneRound: false }));
}

export function applyAction(state: GameState, playerId: string, action: ClientAction): GameState {
  let s = state;

  if (action.type === "JOIN") {
    if (s.phase !== "lobby") return s;
    if (s.players.some((p) => p.id === playerId)) return s;
    if (s.players.length >= s.settings.maxPlayers) return s;
    const seat = s.players.length;
    const newPlayer: PlayerState = {
      id: playerId,
      name: action.name.slice(0, 24) || `Player ${seat + 1}`,
      characterId: action.characterId,
      seat,
      cash: STARTING_CASH,
      position: 0,
      suits: [],
      level: 0,
      connected: true,
      bankrupt: false,
      shopsClosedForOneRound: false,
      lastActionAt: Date.now(),
    };
    s = { ...s, players: [...s.players, newPlayer] };
    return pushLog(s, `${newPlayer.name} joined the harbour.`);
  }

  if (action.type === "SET_TARGET_NET_WORTH") {
    if (s.phase !== "lobby") return s;
    const amount = Math.max(2000, Math.min(200000, Math.round(action.amount)));
    return { ...s, settings: { ...s.settings, targetNetWorth: amount } };
  }

  if (action.type === "START_GAME") {
    if (s.phase !== "lobby" || s.players.length < 2) return s;
    s = pushLog({ ...s, phase: "playing" }, "The game has begun — good luck!");
    return touchCurrentPlayerClock(s);
  }

  if (s.phase !== "playing") return s;
  const player = s.players.find((p) => p.id === playerId);
  if (!player || player.bankrupt) return s;
  const isCurrent = currentPlayer(s).id === playerId;

  if (action.type === "ROLL_DICE") {
    if (!isCurrent || s.turnPhase !== "awaiting-roll") return s;
    s = clearShopsClosedFlagFor(s, playerId);
    const { roll, nextSeed } = rollDie(s.rngState);
    s = { ...s, rngState: nextSeed, lastRoll: roll };
    s = pushLog(s, `${player.name} rolled a ${roll}.`);
    s = movePlayer(s, playerId, roll);
    if (s.turnPhase === "turn-end") {
      s = checkWinByPhaseEnd(s);
      if (s.phase !== "ended") s = endTurnAndAdvance(s);
    }
    return touchCurrentPlayerClock(s);
  }

  if (action.type === "BUY_SHOP") {
    if (!isCurrent || s.turnPhase !== "awaiting-shop-decision" || s.pendingDecision?.kind !== "buy") return s;
    const squareId = s.pendingDecision.squareId;
    const shop = s.shops[squareId];
    const square = squareAt(squareId);
    if (action.accept && shop && player.cash >= shop.value) {
      s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash - shop.value }));
      s = updateShop(s, squareId, (sh) => ({ ...sh, ownerId: playerId }));
      s = recalcDistrictPricing(s, playerId, square.district);
      s = pushLog(s, `${player.name} bought ${square.label} for ${shop.value} coins.`);
    }
    s = { ...s, turnPhase: "turn-end", pendingDecision: null };
    s = checkWinByPhaseEnd(s);
    if (s.phase !== "ended") s = endTurnAndAdvance(s);
    return touchCurrentPlayerClock(s);
  }

  if (action.type === "INVEST_SHOP") {
    if (!isCurrent || s.turnPhase !== "awaiting-shop-decision" || s.pendingDecision?.kind !== "invest") return s;
    const squareId = s.pendingDecision.squareId;
    const shop = s.shops[squareId];
    if (action.accept && shop) {
      const amount = Math.max(0, Math.min(INVEST_STEP * 9, Math.round(action.amount)));
      const room = shop.maxCapital - shop.invested;
      const spend = Math.min(amount, room, player.cash);
      if (spend > 0) {
        s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash - spend }));
        s = updateShop(s, squareId, (sh) => ({ ...sh, invested: sh.invested + spend }));
        s = recalcShopPricing(s, squareId);
        s = pushLog(s, `${player.name} invested ${spend} coins in ${squareAt(squareId).label}.`);
      }
    }
    s = { ...s, turnPhase: "turn-end", pendingDecision: null };
    s = checkWinByPhaseEnd(s);
    if (s.phase !== "ended") s = endTurnAndAdvance(s);
    return touchCurrentPlayerClock(s);
  }

  if (action.type === "SELL_SHOP") {
    if (!isCurrent || s.turnPhase !== "awaiting-debt-settlement") return s;
    const shop = s.shops[action.squareId];
    if (!shop || shop.ownerId !== playerId) return s;
    s = executeShopSale(s, playerId, action.squareId);
    const updated = s.players.find((p) => p.id === playerId)!;
    if (updated.cash >= 0) {
      s = { ...s, turnPhase: "turn-end" };
    } else if (ownedShops(s, playerId).length === 0) {
      s = declareBankrupt(s, playerId);
      s = { ...s, turnPhase: "turn-end" };
    }
    // else: still negative but more shops to sell — stay in awaiting-debt-settlement
    if (s.turnPhase === "turn-end") {
      s = checkWinByPhaseEnd(s);
      if (s.phase !== "ended") s = endTurnAndAdvance(s);
    }
    return touchCurrentPlayerClock(s);
  }

  return s;
}

function touchCurrentPlayerClock(state: GameState): GameState {
  if (state.phase !== "playing" || state.players.length === 0) return state;
  const current = state.players[state.currentPlayerIndex];
  if (!current) return state;
  return updatePlayer(state, current.id, (p) => ({ ...p, lastActionAt: Date.now() }));
}

function checkWinByPhaseEnd(state: GameState): GameState {
  // Win condition is actually resolved at the moment of landing on the bank (resolveBankLanding),
  // this is just a safety net in case phase already flipped to ended elsewhere.
  return state;
}

export function touchPlayerSeen(state: GameState, playerId: string, connected: boolean): GameState {
  return updatePlayer(state, playerId, (p) => ({ ...p, connected, lastActionAt: Date.now() }));
}

export { nextRandom };

// Exported for focused unit testing — not part of the client/server message protocol.
export {
  movePlayer,
  resolveLanding,
  applyCard,
  resolveCashState,
  declareBankrupt,
  executeShopSale,
  ownedShops,
  endTurnAndAdvance,
  connectionMultiplier,
  recalcShopPricing,
};
