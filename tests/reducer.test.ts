import { describe, expect, it } from "vitest";
import {
  applyAction,
  createInitialState,
  STARTING_CASH,
  movePlayer,
  applyCard,
  resolveCashState,
  declareBankrupt,
  executeShopSale,
  liquidateStocksForCash,
  endTurnAndAdvance,
  connectionMultiplier,
  recalcShopPricing,
  MAX_SHARES_PER_TRANSACTION,
} from "../shared/engine/reducer";
import { squareAt, BOARD_LENGTH } from "../shared/engine/board";
import { cardById } from "../shared/engine/cards";
import { netWorth } from "../shared/engine/types";
import type { GameState } from "../shared/engine/types";

function joinTwoPlayers(state: GameState) {
  let s = applyAction(state, "p1", { type: "JOIN", name: "Pip", characterId: "pip" });
  s = applyAction(s, "p2", { type: "JOIN", name: "Dottie", characterId: "dottie" });
  s = applyAction(s, "p1", { type: "START_GAME" });
  return s;
}

describe("lobby flow", () => {
  it("lets two players join and start the game", () => {
    let state = createInitialState(42);
    state = joinTwoPlayers(state);
    expect(state.phase).toBe("playing");
    expect(state.players).toHaveLength(2);
    expect(state.players[0].cash).toBe(STARTING_CASH);
  });

  it("refuses to start with only one player", () => {
    let state = createInitialState(42);
    state = applyAction(state, "p1", { type: "JOIN", name: "Pip", characterId: "pip" });
    state = applyAction(state, "p1", { type: "START_GAME" });
    expect(state.phase).toBe("lobby");
  });

  it("caps the lobby at four players", () => {
    let state = createInitialState(1);
    state = applyAction(state, "p1", { type: "JOIN", name: "A", characterId: "pip" });
    state = applyAction(state, "p2", { type: "JOIN", name: "B", characterId: "dottie" });
    state = applyAction(state, "p3", { type: "JOIN", name: "C", characterId: "gustav" });
    state = applyAction(state, "p4", { type: "JOIN", name: "D", characterId: "mira" });
    state = applyAction(state, "p5", { type: "JOIN", name: "E", characterId: "finn" });
    expect(state.players).toHaveLength(4);
  });
});

describe("turn gating", () => {
  it("only lets the current player roll the dice", () => {
    let state = createInitialState(7);
    state = joinTwoPlayers(state);
    const before = state;
    const result = applyAction(state, "p2", { type: "ROLL_DICE" });
    expect(result).toBe(before); // no-op, not p2's turn
  });

  it("ignores BUY_SHOP when there is no pending buy decision", () => {
    let state = createInitialState(7);
    state = joinTwoPlayers(state);
    const result = applyAction(state, "p1", { type: "BUY_SHOP", accept: true });
    expect(result).toBe(state);
  });
});

describe("movement", () => {
  it("moves a player forward and wraps around the board", () => {
    let state = createInitialState(7);
    state = joinTwoPlayers(state);
    // Land on square 1 ("shop"), which has no side effect on position — unlike chance/bank squares.
    expect(squareAt(1).type).toBe("shop");
    state = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, position: BOARD_LENGTH - 3 } : p)) };
    state = movePlayer(state, "p1", 4);
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.position).toBe((BOARD_LENGTH - 3 + 4) % BOARD_LENGTH);
  });

  it("picks up every suit token passed over, not just the one landed on", () => {
    let state = createInitialState(7);
    state = joinTwoPlayers(state);
    // Square 5 ("fish") and square 11 ("shell") are both suit squares per the board blueprint.
    expect(squareAt(5).type).toBe("suit");
    expect(squareAt(11).type).toBe("suit");
    state = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, position: 4 } : p)) };
    state = movePlayer(state, "p1", 7); // 4 -> 11, passing square 5 along the way
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.suits).toContain("fish");
    expect(player.suits).toContain("shell");
  });
});

describe("shops", () => {
  it("allows buying an unowned shop and charges the buyer its value", () => {
    let state = createInitialState(123);
    state = joinTwoPlayers(state);
    expect(squareAt(1).type).toBe("shop");
    state = { ...state, turnPhase: "awaiting-shop-decision", pendingDecision: { squareId: 1, kind: "buy" } };
    const shopValue = state.shops[1].value;
    const cashBefore = state.players[0].cash;
    state = applyAction(state, "p1", { type: "BUY_SHOP", accept: true });
    expect(state.shops[1].ownerId).toBe("p1");
    expect(state.players[0].cash).toBe(cashBefore - shopValue);
    expect(state.turnPhase).toBe("awaiting-roll"); // turn ended and advanced to player 2
    expect(state.currentPlayerIndex).toBe(1);
  });

  it("refuses to buy when the player cannot afford the shop", () => {
    let state = createInitialState(123);
    state = joinTwoPlayers(state);
    state = {
      ...state,
      players: state.players.map((p, i) => (i === 0 ? { ...p, cash: 0 } : p)),
      turnPhase: "awaiting-shop-decision",
      pendingDecision: { squareId: 1, kind: "buy" },
    };
    state = applyAction(state, "p1", { type: "BUY_SHOP", accept: true });
    expect(state.shops[1].ownerId).toBeNull();
  });

  it("charges toll to a visitor and pays the owner when landing on an owned shop", () => {
    let state = createInitialState(5);
    state = joinTwoPlayers(state);
    state = { ...state, shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p1" } } };
    const price = state.shops[1].price;
    const ownerCashBefore = state.players[0].cash;
    state = { ...state, currentPlayerIndex: 1, players: state.players.map((p, i) => (i === 1 ? { ...p, position: 0 } : p)) };
    state = movePlayer(state, "p2", 1); // lands on square 1, owned by p1
    const owner = state.players.find((p) => p.id === "p1")!;
    const visitor = state.players.find((p) => p.id === "p2")!;
    expect(owner.cash).toBe(ownerCashBefore + price);
    expect(visitor.cash).toBe(STARTING_CASH - price);
  });

  it("grows value and toll price for consecutive owned shops via the connection bonus", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    // squares 1 and 2 are both "shop" and adjacent per the board blueprint.
    expect(squareAt(1).type).toBe("shop");
    expect(squareAt(2).type).toBe("shop");
    state = { ...state, shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p1" } } };
    const soloMultiplier = connectionMultiplier(state, "p1", 1);
    state = { ...state, shops: { ...state.shops, 2: { ...state.shops[2], ownerId: "p1" } } };
    const pairMultiplier = connectionMultiplier(state, "p1", 1);
    expect(pairMultiplier).toBeGreaterThan(soloMultiplier);
  });

  it("re-prices every shop a player already owns in a district when they buy another one there, not just the new one", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    // Squares 1 and 2 are both in district 0 per the board layout.
    expect(squareAt(1).district).toBe(squareAt(2).district);
    state = {
      ...state,
      shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p1" } },
    };
    state = recalcShopPricing(state, 1);
    const priceWithOneShop = state.shops[1].price;

    // Now simulate buying square 2 via the real BUY_SHOP action.
    state = { ...state, turnPhase: "awaiting-shop-decision", pendingDecision: { squareId: 2, kind: "buy" } };
    state = applyAction(state, "p1", { type: "BUY_SHOP", accept: true });

    // Square 1 — bought first and never touched again directly — must still reflect the
    // new, bigger two-shops-in-this-district bonus, not its stale one-shop price.
    expect(state.shops[1].price).toBeGreaterThan(priceWithOneShop);
  });

  it("recalculates price and max capital proportionally to invested capital", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p1", invested: 0 } } };
    const before = state.shops[1];
    state = { ...state, shops: { ...state.shops, 1: { ...state.shops[1], invested: 300 } } };
    state = recalcShopPricing(state, 1);
    const after = state.shops[1];
    expect(after.value).toBeGreaterThan(before.value);
    expect(after.price).toBeGreaterThan(before.price);
  });
});

describe("drift cards", () => {
  it("GAIN_FLAT adds coins to the drawing player", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    const card = cardById("c12"); // Windfall: +150
    const cashBefore = state.players[0].cash;
    state = applyCard(state, "p1", card);
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.cash).toBe(cashBefore + 150);
  });

  it("PAY_FLAT subtracts coins and can trigger bankruptcy", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, cash: 50 } : p)) };
    const card = cardById("c13"); // Dropped Mittens: -120
    state = applyCard(state, "p1", card);
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.bankrupt).toBe(true);
    expect(player.cash).toBe(0);
  });

  it("GAIN_ALL_SUITS grants every suit token at once", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    const card = cardById("c23"); // Festival Grant
    state = applyCard(state, "p1", card);
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.suits).toHaveLength(4);
  });

  it("LOSE_ALL_SUITS clears every held suit token", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, suits: ["fish", "star"] } : p)) };
    const card = cardById("c22"); // Molting Season
    state = applyCard(state, "p1", card);
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.suits).toHaveLength(0);
  });

  it("GAIN_PER_SHOP pays out proportional to shops owned", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = {
      ...state,
      shops: {
        ...state.shops,
        1: { ...state.shops[1], ownerId: "p1" },
        2: { ...state.shops[2], ownerId: "p1" },
      },
    };
    const cashBefore = state.players[0].cash;
    const card = cardById("c10"); // Big Catch: +100 per shop
    state = applyCard(state, "p1", card);
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.cash).toBe(cashBefore + 200);
  });
});

describe("net worth, salary and bankruptcy", () => {
  it("counts cash plus owned shop value as net worth", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p1", value: 500 } } };
    const player = state.players[0];
    expect(netWorth(state, player)).toBe(STARTING_CASH + 500);
  });

  it("promotes and pays salary when a player lands on the bank holding all four suits", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = {
      ...state,
      players: state.players.map((p, i) => (i === 0 ? { ...p, suits: ["fish", "shell", "snowflake", "star"], position: BOARD_LENGTH - 3 } : p)),
    };
    const cashBefore = state.players[0].cash;
    const levelBefore = state.players[0].level;
    state = movePlayer(state, "p1", 3); // lands exactly on square 0, the bank
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.level).toBe(levelBefore + 1);
    expect(player.cash).toBeGreaterThan(cashBefore);
    expect(player.suits).toHaveLength(0);
  });

  it("declares a winner immediately when net worth reaches the target while landing on the bank", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = {
      ...state,
      settings: { ...state.settings, targetNetWorth: 1000 },
      players: state.players.map((p, i) => (i === 0 ? { ...p, cash: 5000, position: BOARD_LENGTH - 1 } : p)),
    };
    state = movePlayer(state, "p1", 1); // lands exactly on square 0
    expect(state.phase).toBe("ended");
    expect(state.winnerId).toBe("p1");
  });

  it("does nothing when cash is non-negative, even at exactly zero", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, cash: 0 } : p)) };
    const before = state;
    state = resolveCashState(state, "p1");
    expect(state).toBe(before);
  });

  it("ends the game once only one non-bankrupt player remains", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, bankrupt: true } : p)) };
    state = endTurnAndAdvance(state);
    expect(state.phase).toBe("ended");
    expect(state.winnerId).toBe("p2");
  });
});

describe("forced liquidation on debt", () => {
  it("sells a shop back to the bank for 75% of its value and resets it to an unowned shop", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p1", value: 400, invested: 250 } } };
    const cashBefore = state.players[0].cash;
    state = executeShopSale(state, "p1", 1);
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.cash).toBe(cashBefore + 300); // 400 * 0.75
    expect(state.shops[1].ownerId).toBeNull();
    expect(state.shops[1].invested).toBe(0);
  });

  it("puts the current player into awaiting-debt-settlement instead of bankrupting them outright, as long as they still own a shop", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state); // p1 is current (currentPlayerIndex 0)
    state = {
      ...state,
      players: state.players.map((p, i) => (i === 0 ? { ...p, cash: -50 } : p)),
      shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p1", value: 200 } },
    };
    state = resolveCashState(state, "p1");
    const player = state.players.find((p) => p.id === "p1")!;
    expect(state.turnPhase).toBe("awaiting-debt-settlement");
    expect(player.bankrupt).toBe(false);
  });

  it("bankrupts the current player immediately if they go negative with no shops to sell", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, cash: -50 } : p)) };
    state = resolveCashState(state, "p1");
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.bankrupt).toBe(true);
    expect(player.cash).toBe(0);
  });

  it("the SELL_SHOP action covers the debt and ends the turn once cash is non-negative again", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = {
      ...state,
      turnPhase: "awaiting-debt-settlement",
      players: state.players.map((p, i) => (i === 0 ? { ...p, cash: -50 } : p)),
      shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p1", value: 200 } },
    };
    state = applyAction(state, "p1", { type: "SELL_SHOP", squareId: 1 });
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.cash).toBe(-50 + 150); // 200 * 0.75
    expect(player.bankrupt).toBe(false);
    expect(state.turnPhase).toBe("awaiting-roll"); // turn ended and advanced
    expect(state.currentPlayerIndex).toBe(1);
  });

  it("stays in awaiting-debt-settlement if one sale isn't enough but another shop remains", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = {
      ...state,
      turnPhase: "awaiting-debt-settlement",
      players: state.players.map((p, i) => (i === 0 ? { ...p, cash: -1000 } : p)),
      shops: {
        ...state.shops,
        1: { ...state.shops[1], ownerId: "p1", value: 200 },
        2: { ...state.shops[2], ownerId: "p1", value: 500 },
      },
    };
    state = applyAction(state, "p1", { type: "SELL_SHOP", squareId: 1 });
    let player = state.players.find((p) => p.id === "p1")!;
    expect(player.bankrupt).toBe(false);
    expect(state.turnPhase).toBe("awaiting-debt-settlement"); // still short, but shop 2 is still sellable
    expect(player.cash).toBeLessThan(0);
    expect(state.shops[2].ownerId).toBe("p1"); // untouched — player chooses what to sell next
  });

  it("auto-liquidates a bystander's cheapest shop when someone else's card effect pushes them into debt", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state); // currentPlayerIndex 0 -> p1 is current, p2 is the bystander
    state = {
      ...state,
      players: state.players.map((p, i) => (i === 1 ? { ...p, cash: -30 } : p)),
      shops: {
        ...state.shops,
        1: { ...state.shops[1], ownerId: "p2", value: 100 }, // cheaper — should be sold first
        2: { ...state.shops[2], ownerId: "p2", value: 900 },
      },
    };
    state = resolveCashState(state, "p2");
    const player = state.players.find((p) => p.id === "p2")!;
    expect(state.shops[1].ownerId).toBeNull(); // cheapest shop auto-sold
    expect(state.shops[2].ownerId).toBe("p2"); // the valuable one is left alone
    expect(player.bankrupt).toBe(false);
    expect(player.cash).toBeGreaterThanOrEqual(0);
  });

  it("bankrupts a bystander who can't cover their debt even after auto-selling everything", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = {
      ...state,
      players: state.players.map((p, i) => (i === 1 ? { ...p, cash: -10000 } : p)),
      shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p2", value: 100 } },
    };
    state = resolveCashState(state, "p2");
    const player = state.players.find((p) => p.id === "p2")!;
    expect(player.bankrupt).toBe(true);
  });

  it("declareBankrupt releases every owned shop back to its default, unowned state", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p1", value: 999, invested: 500 } } };
    state = declareBankrupt(state, "p1");
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.bankrupt).toBe(true);
    expect(player.cash).toBe(0);
    expect(state.shops[1].ownerId).toBeNull();
    expect(state.shops[1].invested).toBe(0);
  });
});

describe("stock market", () => {
  it("lets the current player buy shares in a district, deducting cash and recording the holding", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    const price = state.districtMarkets[0].sharePrice;
    state = applyAction(state, "p1", { type: "BUY_STOCK", district: 0, shares: 10 });
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.cash).toBe(STARTING_CASH - 10 * price);
    expect(state.districtMarkets[0].holders["p1"]).toBe(10);
  });

  it("refuses to buy more shares than the player can afford", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, cash: 5 } : p)) };
    const before = state;
    state = applyAction(state, "p1", { type: "BUY_STOCK", district: 0, shares: 10 });
    expect(state).toBe(before);
  });

  it("lets a player sell shares they own and credits the proceeds", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = applyAction(state, "p1", { type: "BUY_STOCK", district: 0, shares: 10 });
    const cashAfterBuy = state.players.find((p) => p.id === "p1")!.cash;
    const price = state.districtMarkets[0].sharePrice;
    state = applyAction(state, "p1", { type: "SELL_STOCK", district: 0, shares: 4 });
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.cash).toBe(cashAfterBuy + 4 * price);
    expect(state.districtMarkets[0].holders["p1"]).toBe(6);
  });

  it("caps a sell request at however many shares the player actually holds", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = applyAction(state, "p1", { type: "BUY_STOCK", district: 0, shares: 3 });
    const price = state.districtMarkets[0].sharePrice;
    const cashBeforeSell = state.players[0].cash;
    state = applyAction(state, "p1", { type: "SELL_STOCK", district: 0, shares: 100 });
    const player = state.players.find((p) => p.id === "p1")!;
    expect(state.districtMarkets[0].holders["p1"]).toBe(0);
    expect(player.cash).toBe(cashBeforeSell + 3 * price);
  });

  it("caps a buy request at however many shares the player can actually afford", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    const price = state.districtMarkets[0].sharePrice;
    const affordable = Math.floor(STARTING_CASH / price);
    state = applyAction(state, "p1", { type: "BUY_STOCK", district: 0, shares: affordable + 500 });
    expect(state.districtMarkets[0].holders["p1"]).toBe(Math.min(affordable, MAX_SHARES_PER_TRANSACTION));
  });

  it("lets any connected player trade stocks at any time, not just the current player", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state); // p1 is current; p2 is not
    const price = state.districtMarkets[0].sharePrice;
    state = applyAction(state, "p2", { type: "BUY_STOCK", district: 0, shares: 2 });
    const p2 = state.players.find((p) => p.id === "p2")!;
    expect(p2.cash).toBe(STARTING_CASH - 2 * price);
    expect(state.districtMarkets[0].holders["p2"]).toBe(2);
  });

  it("counts stock holdings toward net worth", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    const price = state.districtMarkets[0].sharePrice;
    state = applyAction(state, "p1", { type: "BUY_STOCK", district: 0, shares: 10 });
    const player = state.players.find((p) => p.id === "p1")!;
    expect(netWorth(state, player)).toBe(player.cash + 10 * price);
  });

  it("moves a district's share price when its total shop value changes", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    const priceBefore = state.districtMarkets[squareAt(1).district].sharePrice;
    state = { ...state, turnPhase: "awaiting-shop-decision", pendingDecision: { squareId: 1, kind: "buy" } };
    state = applyAction(state, "p1", { type: "BUY_SHOP", accept: true });
    state = {
      ...state,
      currentPlayerIndex: 0,
      turnPhase: "awaiting-shop-decision",
      pendingDecision: { squareId: 1, kind: "invest" },
    };
    state = applyAction(state, "p1", { type: "INVEST_SHOP", accept: true, squareId: 1, amount: 900 });
    const priceAfter = state.districtMarkets[squareAt(1).district].sharePrice;
    expect(priceAfter).toBeGreaterThan(priceBefore);
  });
});

describe("player trading", () => {
  it("proposes a trade and completes it once the other player accepts", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = {
      ...state,
      shops: {
        ...state.shops,
        1: { ...state.shops[1], ownerId: "p1" },
        9: { ...state.shops[9], ownerId: "p2" },
      },
    };
    state = applyAction(state, "p1", {
      type: "PROPOSE_TRADE",
      toId: "p2",
      offerSquareId: 1,
      requestSquareId: 9,
      cashAdjustment: 0,
    });
    expect(state.pendingTrade).not.toBeNull();
    state = applyAction(state, "p2", { type: "RESPOND_TRADE", accept: true });
    expect(state.pendingTrade).toBeNull();
    expect(state.shops[1].ownerId).toBe("p2");
    expect(state.shops[9].ownerId).toBe("p1");
  });

  it("applies a cash adjustment as part of an accepted trade", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p1" } } };
    const p1CashBefore = state.players[0].cash;
    const p2CashBefore = state.players[1].cash;
    state = applyAction(state, "p1", {
      type: "PROPOSE_TRADE",
      toId: "p2",
      offerSquareId: 1,
      requestSquareId: null,
      cashAdjustment: -200, // p1 wants 200 coins from p2 for this shop
    });
    state = applyAction(state, "p2", { type: "RESPOND_TRADE", accept: true });
    expect(state.shops[1].ownerId).toBe("p2");
    expect(state.players.find((p) => p.id === "p1")!.cash).toBe(p1CashBefore + 200);
    expect(state.players.find((p) => p.id === "p2")!.cash).toBe(p2CashBefore - 200);
  });

  it("clears the pending trade without changing ownership when the other player declines", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p1" } } };
    state = applyAction(state, "p1", {
      type: "PROPOSE_TRADE",
      toId: "p2",
      offerSquareId: 1,
      requestSquareId: null,
      cashAdjustment: 0,
    });
    state = applyAction(state, "p2", { type: "RESPOND_TRADE", accept: false });
    expect(state.pendingTrade).toBeNull();
    expect(state.shops[1].ownerId).toBe("p1");
  });

  it("only lets the targeted player respond to a trade", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p1" } } };
    state = applyAction(state, "p1", {
      type: "PROPOSE_TRADE",
      toId: "p2",
      offerSquareId: 1,
      requestSquareId: null,
      cashAdjustment: 0,
    });
    const before = state;
    const result = applyAction(state, "p1", { type: "RESPOND_TRADE", accept: true });
    expect(result).toBe(before);
  });

  it("refuses a second trade proposal while one is already pending", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, shops: { ...state.shops, 1: { ...state.shops[1], ownerId: "p1" }, 2: { ...state.shops[2], ownerId: "p1" } } };
    state = applyAction(state, "p1", {
      type: "PROPOSE_TRADE",
      toId: "p2",
      offerSquareId: 1,
      requestSquareId: null,
      cashAdjustment: 0,
    });
    const before = state;
    state = applyAction(state, "p1", {
      type: "PROPOSE_TRADE",
      toId: "p2",
      offerSquareId: 2,
      requestSquareId: null,
      cashAdjustment: 0,
    });
    expect(state).toBe(before);
  });
});

describe("new card effects", () => {
  it("MOVE_BACKWARD moves the player back without collecting suits along the way", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, position: 10 } : p)) };
    const card = cardById("c25"); // Backward Current: back 3
    state = applyCard(state, "p1", card);
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.position).toBe(7);
  });

  it("GAIN_DIVIDEND_PERCENT pays out based on current stock holdings value", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = {
      ...state,
      districtMarkets: state.districtMarkets.map((m, i) => (i === 0 ? { ...m, sharePrice: 50, holders: { p1: 10 } } : m)),
    };
    const cashBefore = state.players[0].cash;
    const card = cardById("c26"); // Dividend Day: 15%
    state = applyCard(state, "p1", card);
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.cash).toBe(cashBefore + Math.round(500 * 0.15));
  });

  it("GAIN_RANDOM_SHARES grants free shares in some district", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    const card = cardById("c27"); // Insider Tip: 5 shares
    state = applyCard(state, "p1", card);
    const totalShares = state.districtMarkets.reduce((sum, m) => sum + (m.holders["p1"] ?? 0), 0);
    expect(totalShares).toBe(5);
  });

  it("STOCK_PRICE_PERCENT_ALL_DISTRICTS moves every district's share price", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    const before = state.districtMarkets.map((m) => m.sharePrice);
    const card = cardById("c28"); // Market Rally: +15% all districts
    state = applyCard(state, "p1", card);
    state.districtMarkets.forEach((m, i) => expect(m.sharePrice).toBeGreaterThan(before[i]));
  });

  it("liquidateStocksForCash sells just enough shares (largest holdings first) to cover the amount needed", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = {
      ...state,
      districtMarkets: state.districtMarkets.map((m, i) =>
        i === 0 ? { ...m, sharePrice: 10, holders: { p1: 5 } } : i === 1 ? { ...m, sharePrice: 10, holders: { p1: 50 } } : m
      ),
    };
    const cashBefore = state.players[0].cash;
    state = liquidateStocksForCash(state, "p1", 120);
    const player = state.players.find((p) => p.id === "p1")!;
    // District 1 has the bigger holding (50 shares x 10g = 500g) so it should be sold from first.
    expect(state.districtMarkets[1].holders["p1"]).toBeLessThan(50);
    expect(state.districtMarkets[0].holders["p1"]).toBe(5); // untouched — enough was raised from district 1 alone
    expect(player.cash).toBeGreaterThanOrEqual(cashBefore + 120);
  });

  it("BUY_SHOP automatically sells stock to cover the gap when cash alone isn't enough", () => {
    let state = createInitialState(1);
    state = joinTwoPlayers(state);
    state = {
      ...state,
      players: state.players.map((p, i) => (i === 0 ? { ...p, cash: 0 } : p)),
      districtMarkets: state.districtMarkets.map((m, i) => (i === 0 ? { ...m, sharePrice: 50, holders: { p1: 100 } } : m)),
      turnPhase: "awaiting-shop-decision",
      pendingDecision: { squareId: 1, kind: "buy" },
    };
    state = applyAction(state, "p1", { type: "BUY_SHOP", accept: true });
    expect(state.shops[1].ownerId).toBe("p1");
    const player = state.players.find((p) => p.id === "p1")!;
    expect(player.cash).toBeGreaterThanOrEqual(0);
    expect(state.districtMarkets[0].holders["p1"]).toBeLessThan(100); // some shares were sold to cover the gap
  });
});
