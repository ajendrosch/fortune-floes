import { useState } from "react";
import { squareAt } from "@shared/engine/board";
import type { ClientAction, GameState, PendingShopDecision } from "@shared/engine/types";

export default function ShopDialog({
  state,
  playerId,
  decision,
  send,
}: {
  state: GameState;
  playerId: string;
  decision: PendingShopDecision;
  send: (action: ClientAction) => void;
}) {
  const square = squareAt(decision.squareId);
  const shop = state.shops[decision.squareId];
  const me = state.players.find((p) => p.id === playerId);
  const [investAmount, setInvestAmount] = useState(100);
  if (!shop || !me) return null;

  if (decision.kind === "buy") {
    const canAfford = me.cash >= shop.value;
    return (
      <div className="modal-backdrop">
        <div className="modal">
          <h2>🏪 {square.label}</h2>
          <p>This shop is unowned. Buy it for {shop.value} coins?</p>
          <p className="hint">Toll others will pay you: {shop.price} coins</p>
          <div className="modal-actions">
            <button onClick={() => send({ type: "BUY_SHOP", accept: false })}>Skip</button>
            <button className="primary" disabled={!canAfford} onClick={() => send({ type: "BUY_SHOP", accept: true })}>
              Buy for {shop.value}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const room = shop.maxCapital - shop.invested;
  const maxInvest = Math.max(0, Math.min(900, room, me.cash));
  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h2>🏪 {square.label}</h2>
        <p>Invest to grow this shop's value and toll price.</p>
        <p className="hint">
          Current value: {shop.value} — room to grow: {room}
        </p>
        <input
          type="range"
          min={0}
          max={maxInvest}
          step={100}
          value={Math.min(investAmount, maxInvest)}
          onChange={(e) => setInvestAmount(Number(e.target.value))}
        />
        <p>{investAmount} coins</p>
        <div className="modal-actions">
          <button onClick={() => send({ type: "INVEST_SHOP", accept: false, amount: 0 })}>Skip</button>
          <button
            className="primary"
            disabled={investAmount <= 0}
            onClick={() => send({ type: "INVEST_SHOP", accept: true, amount: investAmount })}
          >
            Invest {investAmount}
          </button>
        </div>
      </div>
    </div>
  );
}
