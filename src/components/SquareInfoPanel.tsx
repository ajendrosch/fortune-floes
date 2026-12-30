import { squareAt } from "@shared/engine/board";
import { CHARACTERS } from "@shared/content/characters";
import type { GameState } from "@shared/engine/types";

const SUIT_NAMES: Record<string, string> = {
  fish: "🐟 Fish token",
  shell: "🐚 Shell token",
  snowflake: "❄️ Snowflake token",
  star: "⭐ Star token",
};

export default function SquareInfoPanel({ state, squareId }: { state: GameState; squareId: number | null }) {
  if (squareId === null) {
    return (
      <div className="square-info">
        <p className="hint">Hover or tap any square to see what it does.</p>
      </div>
    );
  }

  const square = squareAt(squareId);
  const shop = state.shops[squareId];

  let body: string;
  if (square.type === "bank") {
    body = "The Harbour Bank. Land here with all 4 trade tokens to get promoted and paid. Reach your target net worth and land here to win the game.";
  } else if (square.type === "chance") {
    body = "A Drift Card square. Land on it exactly for a chance to draw a random event — money, movement, shop or stock effects.";
  } else if (square.type === "suit") {
    body = `${SUIT_NAMES[square.suit ?? ""] ?? "A trade token"} square. Pass over or land here to pick one up — collect all 4 different tokens and bring them to the bank for a promotion.`;
  } else if (shop) {
    if (!shop.ownerId) {
      body = `Unowned shop. Land here to buy it for ${shop.value} coins.`;
    } else if (state.players.find((p) => p.id === shop.ownerId)?.id) {
      const owner = state.players.find((p) => p.id === shop.ownerId)!;
      const character = CHARACTERS.find((c) => c.id === owner.characterId);
      body = `Owned by ${owner.name}${character ? ` (${character.name})` : ""}. Land here to pay a toll of ${shop.price} coins.`;
    } else {
      body = "A shop.";
    }
  } else {
    body = "A square on the board.";
  }

  return (
    <div className="square-info">
      <strong>{square.label}</strong>
      <p>{body}</p>
      {shop && (
        <p className="hint">
          Value {shop.value} · Toll {shop.price} · Max investment {shop.maxCapital}
        </p>
      )}
    </div>
  );
}
