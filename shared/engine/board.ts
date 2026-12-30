import type { StaticSquare, SuitToken } from "./types";

// A single original board for v1: a loop of ice floes around a small harbour town.
// Squares are laid out as the border cells of an 8x8 grid (classic board-game "ring"
// layout, like a Monopoly board) so every tile is upright, evenly spaced, and easy to
// read — rather than scattered around a circle with text at odd angles.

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

/**
 * Maps a board index to (col, row) on the border of an `n x n` grid, walking
 * clockwise starting at the bottom-right corner: bottom row (right→left), left
 * column (bottom→top), top row (left→right), right column (top→bottom).
 * For n=8 this covers exactly 4*(8-1) = 28 cells — our full board length.
 */
function perimeterCoord(index: number, n: number): { col: number; row: number } {
  const sideLength = n; // bottom/top rows include both corners
  const edgeLength = n - 2; // left/right columns exclude the corners (already counted)
  let i = index;

  if (i < sideLength) {
    return { col: n - 1 - i, row: n - 1 };
  }
  i -= sideLength;

  if (i < edgeLength) {
    return { col: 0, row: n - 2 - i };
  }
  i -= edgeLength;

  if (i < sideLength) {
    return { col: i, row: 0 };
  }
  i -= sideLength;

  return { col: n - 1, row: i + 1 };
}

const GRID_SIZE = 8; // 4 * (8 - 1) = 28 perimeter cells, matching blueprint.length

export const BOARD: StaticSquare[] = blueprint.map((b, i) => {
  const { col, row } = perimeterCoord(i, GRID_SIZE);
  const pos = {
    x: col / (GRID_SIZE - 1),
    y: row / (GRID_SIZE - 1),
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
