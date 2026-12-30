// Drift Cards: 24 original "chance card" effects for v1.
// Mechanically inspired by classic roll-and-move economy board games (own balancing, own names/flavor).

export type CardEffect =
  | { kind: "MOVE_AGAIN" }
  | { kind: "MOVE_FORWARD"; squares: number }
  | { kind: "TELEPORT_TO_BANK" }
  | { kind: "SHOP_VALUE_PERCENT"; percent: number }
  | { kind: "GAIN_FROM_BANK_TIMES_ROLL"; multiplier: number }
  | { kind: "GAIN_FLAT"; amount: number }
  | { kind: "PAY_FLAT"; amount: number }
  | { kind: "GAIN_FROM_EACH_PLAYER"; amount: number }
  | { kind: "PAY_EACH_PLAYER"; amount: number }
  | { kind: "GAIN_PER_SHOP"; amount: number }
  | { kind: "GAIN_RANDOM_SUIT_OR_CASH"; cashIfFull: number }
  | { kind: "LOSE_ALL_SUITS" }
  | { kind: "GAIN_ALL_SUITS" }
  | { kind: "SWAP_WITH_RANDOM_PLAYER" }
  | { kind: "CLOSE_OWN_SHOPS_ONE_ROUND" }
  | { kind: "RICHEST_PAYS_YOU_PERCENT"; percent: number }
  | { kind: "PAY_LAST_PLACE_PERCENT"; percent: number };

export interface CardDefinition {
  id: string;
  name: string;
  flavor: string;
  effect: CardEffect;
}

export const CARDS: CardDefinition[] = [
  { id: "c01", name: "Tailwind", flavor: "A gust off the glacier sends you gliding onward!", effect: { kind: "MOVE_AGAIN" } },
  { id: "c02", name: "Shortcut Floe", flavor: "A passing ice floe drifts you straight home.", effect: { kind: "TELEPORT_TO_BANK" } },
  { id: "c03", name: "Fish Market Boom", flavor: "Word spreads about your stalls — everything you own grows by 10%!", effect: { kind: "SHOP_VALUE_PERCENT", percent: 10 } },
  { id: "c04", name: "Slush Season", flavor: "A slow slushy season nibbles 10% off the value of your shops.", effect: { kind: "SHOP_VALUE_PERCENT", percent: -10 } },
  { id: "c05", name: "Generous Tourist", flavor: "A big-spending tourist tips you well: roll again and multiply by 40!", effect: { kind: "GAIN_FROM_BANK_TIMES_ROLL", multiplier: 40 } },
  { id: "c06", name: "Harbour Toll", flavor: "Everyone pays a small toll to cross your harbour.", effect: { kind: "GAIN_FROM_EACH_PLAYER", amount: 20 } },
  { id: "c07", name: "Storm Damage", flavor: "A sudden squall costs you — pay every other penguin 20 coins.", effect: { kind: "PAY_EACH_PLAYER", amount: 20 } },
  { id: "c08", name: "Lucky Dive", flavor: "You dive for treasure and surface with a token!", effect: { kind: "GAIN_RANDOM_SUIT_OR_CASH", cashIfFull: 100 } },
  { id: "c09", name: "Iceberg Shuffle", flavor: "The ice shifts underfoot — you swap places with a random rival!", effect: { kind: "SWAP_WITH_RANDOM_PLAYER" } },
  { id: "c10", name: "Big Catch", flavor: "A bumper catch! Earn 100 coins for every shop you own.", effect: { kind: "GAIN_PER_SHOP", amount: 100 } },
  { id: "c11", name: "Cold Snap", flavor: "Your stalls shutter for the day against the cold.", effect: { kind: "CLOSE_OWN_SHOPS_ONE_ROUND" } },
  { id: "c12", name: "Windfall", flavor: "You find a stash of frozen coins in the snow!", effect: { kind: "GAIN_FLAT", amount: 150 } },
  { id: "c13", name: "Dropped Mittens", flavor: "You drop your mittens — and the coins inside them.", effect: { kind: "PAY_FLAT", amount: 120 } },
  { id: "c14", name: "Envious Rival", flavor: "The richest penguin in town owes you a favour — 10% of their cash!", effect: { kind: "RICHEST_PAYS_YOU_PERCENT", percent: 10 } },
  { id: "c15", name: "Charity Drive", flavor: "You chip in to help whoever's struggling most.", effect: { kind: "PAY_LAST_PLACE_PERCENT", percent: 10 } },
  { id: "c16", name: "Northern Lights", flavor: "The aurora blesses your business with instant growth.", effect: { kind: "SHOP_VALUE_PERCENT", percent: 20 } },
  { id: "c17", name: "Thin Ice", flavor: "Business wobbles on thin ice — a 15% dip in shop value.", effect: { kind: "SHOP_VALUE_PERCENT", percent: -15 } },
  { id: "c18", name: "Message in a Bottle", flavor: "A bottle washes up with a little something inside.", effect: { kind: "GAIN_FLAT", amount: 80 } },
  { id: "c19", name: "Penguin Parade", flavor: "The whole town turns out and tips generously!", effect: { kind: "GAIN_FROM_EACH_PLAYER", amount: 35 } },
  { id: "c20", name: "Clumsy Slip", flavor: "An embarrassing slide on the ice costs you dearly.", effect: { kind: "PAY_FLAT", amount: 60 } },
  { id: "c21", name: "Jackpot Current", flavor: "A lucky current sweeps coins straight to your flippers.", effect: { kind: "GAIN_FROM_BANK_TIMES_ROLL", multiplier: 60 } },
  { id: "c22", name: "Molting Season", flavor: "Distracted by molting, you lose track of all your tokens.", effect: { kind: "LOSE_ALL_SUITS" } },
  { id: "c23", name: "Festival Grant", flavor: "The harbour festival hands every stallholder a full set of tokens!", effect: { kind: "GAIN_ALL_SUITS" } },
  { id: "c24", name: "Extra Steps", flavor: "Full of energy, you waddle a few extra squares.", effect: { kind: "MOVE_FORWARD", squares: 3 } },
];

export function cardById(id: string): CardDefinition {
  const card = CARDS.find((c) => c.id === id);
  if (!card) throw new Error(`Unknown card id: ${id}`);
  return card;
}

/** Plain-language description of what a card actually does, shown alongside its flavor text
 * so it's always clear what kind of card you drew, not just a themed name/sentence. */
export function describeEffect(effect: CardEffect): string {
  switch (effect.kind) {
    case "MOVE_AGAIN":
      return "Roll the die again and move forward.";
    case "MOVE_FORWARD":
      return `Move forward ${effect.squares} more ${effect.squares === 1 ? "square" : "squares"}.`;
    case "TELEPORT_TO_BANK":
      return "Warp straight to the bank.";
    case "SHOP_VALUE_PERCENT":
      return effect.percent >= 0
        ? `All your shops grow by ${effect.percent}%.`
        : `All your shops shrink by ${Math.abs(effect.percent)}%.`;
    case "GAIN_FROM_BANK_TIMES_ROLL":
      return `Roll the die and gain roll × ${effect.multiplier} coins from the bank.`;
    case "GAIN_FLAT":
      return `Gain ${effect.amount} coins.`;
    case "PAY_FLAT":
      return `Pay ${effect.amount} coins.`;
    case "GAIN_FROM_EACH_PLAYER":
      return `Every other player pays you ${effect.amount} coins.`;
    case "PAY_EACH_PLAYER":
      return `You pay every other player ${effect.amount} coins.`;
    case "GAIN_PER_SHOP":
      return `Gain ${effect.amount} coins for each shop you own.`;
    case "GAIN_RANDOM_SUIT_OR_CASH":
      return `Gain a random trade token (or ${effect.cashIfFull} coins if you already have all four).`;
    case "LOSE_ALL_SUITS":
      return "Lose every trade token you're holding.";
    case "GAIN_ALL_SUITS":
      return "Gain all four trade tokens at once.";
    case "SWAP_WITH_RANDOM_PLAYER":
      return "Swap board positions with a random other player.";
    case "CLOSE_OWN_SHOPS_ONE_ROUND":
      return "All your shops close for one round (no tolls collected).";
    case "RICHEST_PAYS_YOU_PERCENT":
      return `The richest player pays you ${effect.percent}% of their cash.`;
    case "PAY_LAST_PLACE_PERCENT":
      return `You pay the last-place player ${effect.percent}% of your cash.`;
  }
}
