import type { StaticSquare, SuitToken } from "./types";

// A single original board for v1: a loop of ice floes around a small harbour town.
// Layout is a simple ring so the SVG renderer can place squares on a circle.

type Blueprint = { type: StaticSquare["type"]; suit?: SuitToken; label: string };

const blueprint: Blueprint[] = [
  { type: "bank", label: "Harbour Bank" },
  { type: "shop", label: "Herring Stall" },
  { type: "shop", label: "Kelp Kiosk" },
  { type: "chance", label: "Drift Card" },
  { type: "shop", label: "Icicle Outfitters" },
  { type: "suit", suit: "fish", label: "Fishing Hole" },
  { type: "shop", label: "Blubber & Co." },
  { type: "shop", label: "Snowcone Stand" },
  { type: "chance", label: "Drift Card" },
  { type: "shop", label: "Puffin Post Office" },
  { type: "shop", label: "Glacier Goods" },
  { type: "suit", suit: "shell", label: "Tide Pools" },
  { type: "shop", label: "Frost Bakery" },
  { type: "chance", label: "Drift Card" },
  { type: "shop", label: "Slush Cafe" },
  { type: "shop", label: "Walrus Warehouse" },
  { type: "suit", suit: "snowflake", label: "Snow Drift" },
  { type: "shop", label: "Aurora Antiques" },
  { type: "shop", label: "Berg & Sons" },
  { type: "chance", label: "Drift Card" },
  { type: "shop", label: "Floe Market" },
  { type: "shop", label: "Narwhal Nook" },
  { type: "suit", suit: "star", label: "Starlit Pier" },
  { type: "shop", label: "Crystal Cove Shop" },
  { type: "chance", label: "Drift Card" },
  { type: "shop", label: "Penguin Parlour" },
  { type: "shop", label: "Driftwood Depot" },
  { type: "shop", label: "Seal Square Store" },
];

function makeShopDefaults(index: number, total: number) {
  const progress = index / total;
  const baseValue = Math.round(150 + progress * 900);
  const basePrice = Math.round(baseValue * 0.28);
  const maxCapital = baseValue * 2;
  return { baseValue, basePrice, maxCapital };
}

export const BOARD: StaticSquare[] = blueprint.map((b, i) => {
  const angle = (i / blueprint.length) * Math.PI * 2 - Math.PI / 2;
  const radius = 0.42;
  const pos = {
    x: 0.5 + Math.cos(angle) * radius,
    y: 0.5 + Math.sin(angle) * radius,
  };
  const square: StaticSquare = {
    id: i,
    type: b.type,
    suit: b.suit,
    label: b.label,
    pos,
    shopDefaults: b.type === "shop" ? makeShopDefaults(i, blueprint.length) : undefined,
  };
  return square;
});

export const BOARD_LENGTH = BOARD.length;

export function squareAt(id: number): StaticSquare {
  return BOARD[((id % BOARD_LENGTH) + BOARD_LENGTH) % BOARD_LENGTH];
}
