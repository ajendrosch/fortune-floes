import { useState } from "react";
import { squareAt } from "@shared/engine/board";
import { stockHoldingsValue } from "@shared/engine/types";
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
  const myShops = Object.values(state.shops).filter((sh) => sh.ownerId === playerId);
  const [investAmount, setInvestAmount] = useState(100);
  const [investTarget, setInvestTarget] = useState(decision.squareId);
  if (!shop || !me) return null;

  if (decision.kind === "buy") {
    const stockValue = stockHoldingsValue(state, playerId);
    const canAfford = me.cash + stockValue >= shop.value;
    const needsStockSale = me.cash < shop.value;
    return (
      <div className="modal-backdrop">
        <div className="modal">
          <h2>🏪 {square.label}</h2>
          <p>This shop is unowned. Buy it for {shop.value} coins?</p>
          <p className="hint">Toll others will pay you: {shop.price} coins</p>
          {needsStockSale && canAfford && (
            <p className="hint">You'll automatically sell some shares to cover the gap.</p>
          )}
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

  const targetShop = state.shops[investTarget] ?? shop;
  const targetSquare = squareAt(investTarget);
  const room = targetShop.maxCapital - targetShop.invested;
  const maxInvest = Math.max(0, Math.min(900, room, me.cash));
  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h2>🏪 Invest</h2>
        <p>You can invest in any of your shops, not just {square.label}.</p>
        <label className="invest-target-label">
          Which shop?
          <select value={investTarget} onChange={(e) => setInvestTarget(Number(e.target.value))}>
            {myShops.map((sh) => (
              <option key={sh.squareId} value={sh.squareId}>
                {squareAt(sh.squareId).label} ({sh.squareId === decision.squareId ? "here" : "elsewhere"})
              </option>
            ))}
          </select>
        </label>
        <p className="hint">
          {targetSquare.label} — current value: {targetShop.value} — room to grow: {room}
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
          <button onClick={() => send({ type: "INVEST_SHOP", accept: false, squareId: investTarget, amount: 0 })}>
            Skip
          </button>
          <button
            className="primary"
            disabled={investAmount <= 0}
            onClick={() => send({ type: "INVEST_SHOP", accept: true, squareId: investTarget, amount: investAmount })}
          >
            Invest {investAmount}
          </button>
        </div>
      </div>
    </div>
  );
}
