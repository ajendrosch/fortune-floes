import { squareAt } from "@shared/engine/board";
import type { ClientAction, GameState } from "@shared/engine/types";

export default function DebtDialog({
  state,
  playerId,
  send,
}: {
  state: GameState;
  playerId: string;
  send: (action: ClientAction) => void;
}) {
  const me = state.players.find((p) => p.id === playerId);
  if (!me) return null;
  const shops = Object.values(state.shops).filter((sh) => sh.ownerId === playerId);

  return (
    <div className="modal-backdrop">
      <div className="modal debt-modal">
        <h2>💸 You're in the red!</h2>
        <p>
          Your cash is <strong>{me.cash}</strong>. Sell one of your shops to the bank (for 75% of its value) to cover
          it — you can sell more than one if you need to.
        </p>
        <div className="debt-shop-list">
          {shops.map((shop) => {
            const square = squareAt(shop.squareId);
            const saleValue = Math.round(shop.value * 0.75);
            return (
              <button key={shop.squareId} onClick={() => send({ type: "SELL_SHOP", squareId: shop.squareId })}>
                Sell {square.label} for {saleValue}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
