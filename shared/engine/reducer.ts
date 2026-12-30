import { BOARD, BOARD_LENGTH, DISTRICT_NAMES, shopSquaresInDistrict, squareAt } from "./board";
import { CARDS, type CardDefinition } from "./cards";
import { computeSalary } from "./salary";
import { nextRandom, pickIndex, rollDie } from "./rng";
import {
  ALL_SUITS,
  FORCED_SALE_FRACTION,
  type ClientAction,
  type DistrictMarket,
  type GameState,
  type LogEntry,
  type PlayerState,
  type ShopState,
  netWorth,
  stockHoldingsValue,
} from "./types";

export const STARTING_CASH = 1500;
export const DEFAULT_TARGET_NET_WORTH = 10000;
export const MAX_PLAYERS = 4;
export const INVEST_STEP = 100;
export const DISTRICT_COUNT = 4;
export const BASE_SHARE_PRICE = 20;
export const SHARE_PRICE_PER_DISTRICT_VALUE = 0.05;
export const MAX_SHARES_PER_TRANSACTION = 50;
export const SUIT_CONSOLATION_CASH = 50;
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
  const districtMarkets: DistrictMarket[] = Array.from({ length: DISTRICT_COUNT }, (_, district) => ({
    district,
    sharePrice: BASE_SHARE_PRICE,
    holders: {},
  }));
  return {
    phase: "lobby",
    settings: { targetNetWorth: DEFAULT_TARGET_NET_WORTH, maxPlayers: MAX_PLAYERS },
    players: [],
    shops,
    districtMarkets,
    pendingTrade: null,
    nextTradeId: 1,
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
  // The district's total shop value just changed, which moves its stock price regardless of
  // whether the seller has any shops left there — recalc unconditionally, not just via siblings.
  s = recalcDistrictMarket(s, square.district);
  return pushLog(s, `${player.name} sells ${square.label} back to the bank for ${saleValue} coins.`);
}

/** Sells off just enough shares (any district, largest holdings first) to raise at least
 * `amountNeeded` in cash — used so a purchase can draw on stock holdings automatically
 * instead of failing just because the cash on hand alone isn't quite enough. */
function liquidateStocksForCash(state: GameState, playerId: string, amountNeeded: number): GameState {
  let s = state;
  let remaining = amountNeeded;
  const byHoldingsDesc = [...s.districtMarkets].sort(
    (a, b) => (b.holders[playerId] ?? 0) * b.sharePrice - (a.holders[playerId] ?? 0) * a.sharePrice
  );
  for (const market of byHoldingsDesc) {
    if (remaining <= 0) break;
    const owned = market.holders[playerId] ?? 0;
    if (owned <= 0 || market.sharePrice <= 0) continue;
    const sharesToSell = Math.min(owned, Math.ceil(remaining / market.sharePrice));
    const proceeds = sharesToSell * market.sharePrice;
    s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash + proceeds }));
    s = {
      ...s,
      districtMarkets: s.districtMarkets.map((m) =>
        m.district === market.district ? { ...m, holders: { ...m.holders, [playerId]: owned - sharesToSell } } : m
      ),
    };
    const name = s.players.find((p) => p.id === playerId)!.name;
    s = pushLog(s, `${name} sells ${sharesToSell} shares in ${DISTRICT_NAMES[market.district]} for ${proceeds} coins to help cover the purchase.`);
    remaining -= proceeds;
  }
  return s;
}

function declareBankrupt(state: GameState, playerId: string): GameState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.bankrupt) return state;
  let s = updatePlayer(state, playerId, (p) => ({ ...p, bankrupt: true, cash: 0 }));
  const affectedDistricts = new Set<number>();
  for (const shop of ownedShops(s, playerId)) {
    const square = squareAt(shop.squareId);
    if (!square.shopDefaults) continue;
    affectedDistricts.add(square.district);
    s = updateShop(s, shop.squareId, (sh) => ({
      ...sh,
      ownerId: null,
      invested: 0,
      value: square.shopDefaults!.baseValue,
      price: square.shopDefaults!.basePrice,
      maxCapital: square.shopDefaults!.maxCapital,
    }));
  }
  for (const district of affectedDistricts) {
    s = recalcDistrictMarket(s, district);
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

function totalShopValueInDistrict(state: GameState, district: number): number {
  return shopSquaresInDistrict(district).reduce((sum, sq) => sum + (state.shops[sq.id]?.value ?? 0), 0);
}

/** A district's stock price tracks the combined value of every shop in it — the busier and
 * more developed a district gets (regardless of who owns what), the more its stock is worth. */
function recalcDistrictMarket(state: GameState, district: number): GameState {
  const sharePrice = Math.max(1, Math.round(BASE_SHARE_PRICE + totalShopValueInDistrict(state, district) * SHARE_PRICE_PER_DISTRICT_VALUE));
  return {
    ...state,
    districtMarkets: state.districtMarkets.map((m) => (m.district === district ? { ...m, sharePrice } : m)),
  };
}

function recalcShopPricing(state: GameState, squareId: number): GameState {
  const shop = state.shops[squareId];
  const square = squareAt(squareId);
  if (!shop || !square.shopDefaults) return state;
  if (!shop.ownerId) {
    return recalcDistrictMarket(state, square.district);
  }
  const mult = connectionMultiplier(state, shop.ownerId, squareId);
  const baseValue = square.shopDefaults.baseValue + shop.invested;
  let s = updateShop(state, squareId, (sh) => ({
    ...sh,
    value: Math.round(baseValue * mult),
    price: Math.round(square.shopDefaults!.basePrice * (baseValue / square.shopDefaults!.baseValue) * mult),
    maxCapital: Math.round(square.shopDefaults!.maxCapital * mult),
  }));
  return recalcDistrictMarket(s, square.district);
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
    case "MOVE_BACKWARD":
      s = moveBackward(s, playerId, effect.squares);
      break;
    case "STOCK_PRICE_PERCENT_RANDOM_DISTRICT": {
      const { index, nextSeed } = pickIndex(s.rngState, s.districtMarkets.length);
      s = { ...s, rngState: nextSeed };
      s = applyStockPricePercent(s, index, effect.percent);
      s = pushLog(
        s,
        `${DISTRICT_NAMES[index]}'s stock price ${effect.percent >= 0 ? "rose" : "fell"} by ${Math.abs(effect.percent)}% — now ${s.districtMarkets[index].sharePrice}g/share.`
      );
      break;
    }
    case "STOCK_PRICE_PERCENT_ALL_DISTRICTS": {
      for (const market of s.districtMarkets) {
        s = applyStockPricePercent(s, market.district, effect.percent);
      }
      s = pushLog(s, `Every district's stock price ${effect.percent >= 0 ? "rose" : "fell"} by ${Math.abs(effect.percent)}%.`);
      break;
    }
    case "GAIN_RANDOM_SHARES": {
      const { index, nextSeed } = pickIndex(s.rngState, s.districtMarkets.length);
      s = { ...s, rngState: nextSeed };
      s = {
        ...s,
        districtMarkets: s.districtMarkets.map((m) =>
          m.district === index ? { ...m, holders: { ...m.holders, [playerId]: (m.holders[playerId] ?? 0) + effect.shares } } : m
        ),
      };
      s = pushLog(s, `${player().name} receives ${effect.shares} free shares in ${DISTRICT_NAMES[index]}.`);
      break;
    }
    case "GAIN_DIVIDEND_PERCENT": {
      const dividend = Math.round(stockHoldingsValue(s, playerId) * (effect.percent / 100));
      if (dividend > 0) {
        s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash + dividend }));
        s = pushLog(s, `${player().name} earns a ${dividend}-coin dividend on their shares.`);
      } else {
        s = pushLog(s, `${player().name} doesn't own any shares, so there's no dividend to collect.`);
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
  // Collect suit tokens for every suit square passed over or landed on. If the player
  // already holds that token, they get a small consolation payout instead of nothing —
  // otherwise a suit square you've already cleared looks like it does nothing at all.
  let collected: typeof player.suits = [];
  let consolationCash = 0;
  for (let i = 1; i <= steps; i++) {
    const sq = squareAt(from + i);
    if (sq.type === "suit" && sq.suit) {
      if (!player.suits.includes(sq.suit) && !collected.includes(sq.suit)) {
        collected.push(sq.suit);
      } else {
        consolationCash += SUIT_CONSOLATION_CASH;
      }
    }
  }
  s = updatePlayer(s, playerId, (p) => ({
    ...p,
    position: to,
    suits: [...p.suits, ...collected],
    cash: p.cash + consolationCash,
  }));
  if (collected.length > 0) {
    s = pushLog(s, `${player.name} picked up ${collected.join(", ")} on the way.`);
  }
  if (consolationCash > 0) {
    s = pushLog(s, `${player.name} already had that token — grabbed ${consolationCash} coins instead.`);
  }
  return resolveLanding(s, playerId, to);
}

/** Unlike forward movement, moving backward doesn't pick up suit tokens along the way —
 * it's a setback, not a scenic detour. */
function moveBackward(state: GameState, playerId: string, steps: number): GameState {
  let s = state;
  const player = s.players.find((p) => p.id === playerId)!;
  const to = ((player.position - steps) % BOARD_LENGTH + BOARD_LENGTH) % BOARD_LENGTH;
  s = updatePlayer(s, playerId, (p) => ({ ...p, position: to }));
  return resolveLanding(s, playerId, to);
}

function applyStockPricePercent(state: GameState, district: number, percent: number): GameState {
  return {
    ...state,
    districtMarkets: state.districtMarkets.map((m) =>
      m.district === district ? { ...m, sharePrice: Math.max(1, Math.round(m.sharePrice * (1 + percent / 100))) } : m
    ),
  };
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
    s = {
      ...s,
      lastCardDraw: { cardId: card.id, name: card.name, flavor: card.flavor, drawnBy: player.name, squareLabel: square.label },
    };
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
    if (action.accept && shop) {
      // If cash alone isn't enough but cash + stock holdings covers it, automatically sell
      // just enough shares first — you shouldn't have to pre-sell stock in a separate step
      // before a purchase dialog you can't back out of.
      if (player.cash < shop.value) {
        s = liquidateStocksForCash(s, playerId, shop.value - player.cash);
      }
      const buyer = s.players.find((p) => p.id === playerId)!;
      if (buyer.cash >= shop.value) {
        s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash - shop.value }));
        s = updateShop(s, squareId, (sh) => ({ ...sh, ownerId: playerId }));
        s = recalcDistrictPricing(s, playerId, square.district);
        s = pushLog(s, `${player.name} bought ${square.label} for ${shop.value} coins.`);
      }
    }
    s = { ...s, turnPhase: "turn-end", pendingDecision: null };
    s = checkWinByPhaseEnd(s);
    if (s.phase !== "ended") s = endTurnAndAdvance(s);
    return touchCurrentPlayerClock(s);
  }

  if (action.type === "INVEST_SHOP") {
    if (!isCurrent || s.turnPhase !== "awaiting-shop-decision" || s.pendingDecision?.kind !== "invest") return s;
    // You can invest in any shop you own, not just the one you landed on.
    const shop = s.shops[action.squareId];
    if (action.accept && shop && shop.ownerId === playerId) {
      const amount = Math.max(0, Math.min(INVEST_STEP * 9, Math.round(action.amount)));
      const room = shop.maxCapital - shop.invested;
      const spend = Math.min(amount, room, player.cash);
      if (spend > 0) {
        s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash - spend }));
        s = updateShop(s, action.squareId, (sh) => ({ ...sh, invested: sh.invested + spend }));
        s = recalcShopPricing(s, action.squareId);
        s = pushLog(s, `${player.name} invested ${spend} coins in ${squareAt(action.squareId).label}.`);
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

  if (action.type === "BUY_STOCK") {
    // Deliberately not gated to "your turn" — the stock market is always open, like a real
    // exchange, so you can react to a district taking off at any moment, not just before you roll.
    const market = s.districtMarkets[action.district];
    if (!market) return s;
    const affordable = Math.floor(player.cash / market.sharePrice);
    const shares = Math.max(0, Math.min(MAX_SHARES_PER_TRANSACTION, affordable, Math.round(action.shares)));
    const cost = shares * market.sharePrice;
    if (shares <= 0) return s;
    s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash - cost }));
    s = {
      ...s,
      districtMarkets: s.districtMarkets.map((m) =>
        m.district === action.district
          ? { ...m, holders: { ...m.holders, [playerId]: (m.holders[playerId] ?? 0) + shares } }
          : m
      ),
    };
    return pushLog(s, `${player.name} buys ${shares} shares in ${DISTRICT_NAMES[action.district]} for ${cost} coins.`);
  }

  if (action.type === "SELL_STOCK") {
    const market = s.districtMarkets[action.district];
    if (!market) return s;
    const owned = market.holders[playerId] ?? 0;
    const shares = Math.max(0, Math.min(owned, Math.round(action.shares)));
    if (shares <= 0) return s;
    const proceeds = shares * market.sharePrice;
    s = updatePlayer(s, playerId, (p) => ({ ...p, cash: p.cash + proceeds }));
    s = {
      ...s,
      districtMarkets: s.districtMarkets.map((m) =>
        m.district === action.district ? { ...m, holders: { ...m.holders, [playerId]: owned - shares } } : m
      ),
    };
    return pushLog(s, `${player.name} sells ${shares} shares in ${DISTRICT_NAMES[action.district]} for ${proceeds} coins.`);
  }

  if (action.type === "PROPOSE_TRADE") {
    if (s.pendingTrade || playerId === action.toId) return s;
    const target = s.players.find((p) => p.id === action.toId);
    if (!target || target.bankrupt) return s;
    if (action.offerSquareId !== null && s.shops[action.offerSquareId]?.ownerId !== playerId) return s;
    if (action.requestSquareId !== null && s.shops[action.requestSquareId]?.ownerId !== action.toId) return s;
    if (action.offerSquareId === null && action.requestSquareId === null) return s;
    const trade = {
      id: s.nextTradeId,
      fromId: playerId,
      toId: action.toId,
      offerSquareId: action.offerSquareId,
      requestSquareId: action.requestSquareId,
      cashAdjustment: Math.round(action.cashAdjustment),
    };
    s = { ...s, pendingTrade: trade, nextTradeId: s.nextTradeId + 1 };
    return pushLog(s, `${player.name} proposes a trade to ${target.name}.`);
  }

  if (action.type === "RESPOND_TRADE") {
    const trade = s.pendingTrade;
    if (!trade || trade.toId !== playerId) return s;
    const fromPlayer = s.players.find((p) => p.id === trade.fromId);
    const toPlayer = s.players.find((p) => p.id === trade.toId);
    if (!action.accept || !fromPlayer || !toPlayer) {
      s = { ...s, pendingTrade: null };
      return pushLog(s, `${player.name} declines the trade.`);
    }
    const offerOk = trade.offerSquareId === null || s.shops[trade.offerSquareId]?.ownerId === trade.fromId;
    const requestOk = trade.requestSquareId === null || s.shops[trade.requestSquareId]?.ownerId === trade.toId;
    const payerId = trade.cashAdjustment >= 0 ? trade.fromId : trade.toId;
    const payAmount = Math.abs(trade.cashAdjustment);
    const payerCash = s.players.find((p) => p.id === payerId)!.cash;
    if (!offerOk || !requestOk || payerCash < payAmount) {
      s = { ...s, pendingTrade: null };
      return pushLog(s, "The trade fell through — something changed since it was proposed.");
    }
    const affectedDistricts = new Set<number>();
    if (trade.offerSquareId !== null) {
      affectedDistricts.add(squareAt(trade.offerSquareId).district);
      s = updateShop(s, trade.offerSquareId, (sh) => ({ ...sh, ownerId: trade.toId }));
    }
    if (trade.requestSquareId !== null) {
      affectedDistricts.add(squareAt(trade.requestSquareId).district);
      s = updateShop(s, trade.requestSquareId, (sh) => ({ ...sh, ownerId: trade.fromId }));
    }
    if (trade.cashAdjustment !== 0) {
      s = updatePlayer(s, trade.fromId, (p) => ({ ...p, cash: p.cash - trade.cashAdjustment }));
      s = updatePlayer(s, trade.toId, (p) => ({ ...p, cash: p.cash + trade.cashAdjustment }));
    }
    for (const district of affectedDistricts) {
      s = recalcDistrictPricing(s, trade.fromId, district);
      s = recalcDistrictPricing(s, trade.toId, district);
    }
    s = { ...s, pendingTrade: null };
    return pushLog(s, `${fromPlayer.name} and ${toPlayer.name} complete a trade!`);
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
  liquidateStocksForCash,
  ownedShops,
  endTurnAndAdvance,
  connectionMultiplier,
  recalcShopPricing,
};
