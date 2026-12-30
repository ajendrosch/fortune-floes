import { useState } from "react";
import { squareAt } from "@shared/engine/board";
import type { ClientAction, GameState } from "@shared/engine/types";

export default function TradePanel({
  state,
  playerId,
  send,
}: {
  state: GameState;
  playerId: string;
  send: (action: ClientAction) => void;
}) {
  const [open, setOpen] = useState(false);
  const [toId, setToId] = useState<string>("");
  const [offerSquareId, setOfferSquareId] = useState<string>("");
  const [requestSquareId, setRequestSquareId] = useState<string>("");
  const [cashAdjustment, setCashAdjustment] = useState(0);

  const me = state.players.find((p) => p.id === playerId);
  const trade = state.pendingTrade;
  const others = state.players.filter((p) => p.id !== playerId && !p.bankrupt);
  const myShops = Object.values(state.shops).filter((sh) => sh.ownerId === playerId);
  const theirShops = Object.values(state.shops).filter((sh) => sh.ownerId === toId);

  if (!me) return null;

  if (trade) {
    const fromPlayer = state.players.find((p) => p.id === trade.fromId);
    const toPlayer = state.players.find((p) => p.id === trade.toId);
    const describeSide = (squareId: number | null) => (squareId === null ? "nothing" : squareAt(squareId).label);
    if (trade.toId === playerId) {
      return (
        <div className="trade-panel">
          <h4>🤝 Trade offer from {fromPlayer?.name}</h4>
          <p>
            They offer <strong>{describeSide(trade.offerSquareId)}</strong> for your{" "}
            <strong>{describeSide(trade.requestSquareId)}</strong>
            {trade.cashAdjustment !== 0 && (
              <>
                {" "}
                {trade.cashAdjustment > 0 ? `plus ${trade.cashAdjustment} coins to you` : `and wants ${-trade.cashAdjustment} coins from you`}
              </>
            )}
            .
          </p>
          <div className="modal-actions">
            <button onClick={() => send({ type: "RESPOND_TRADE", accept: false })}>Decline</button>
            <button className="primary" onClick={() => send({ type: "RESPOND_TRADE", accept: true })}>
              Accept
            </button>
          </div>
        </div>
      );
    }
    if (trade.fromId === playerId) {
      return (
        <div className="trade-panel">
          <h4>🤝 Waiting on {toPlayer?.name}…</h4>
          <p>
            You offered <strong>{describeSide(trade.offerSquareId)}</strong> for their{" "}
            <strong>{describeSide(trade.requestSquareId)}</strong>.
          </p>
        </div>
      );
    }
    return (
      <div className="trade-panel">
        <h4>🤝 {fromPlayer?.name} and {toPlayer?.name} are negotiating a trade…</h4>
      </div>
    );
  }

  if (!open) {
    return (
      <div className="trade-panel">
        <button disabled={others.length === 0} onClick={() => setOpen(true)}>
          🤝 Propose a trade
        </button>
      </div>
    );
  }

  return (
    <div className="trade-panel">
      <h4>🤝 Propose a trade</h4>
      <label>
        With
        <select value={toId} onChange={(e) => { setToId(e.target.value); setRequestSquareId(""); }}>
          <option value="">Choose a player…</option>
          {others.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Offer one of your shops (optional)
        <select value={offerSquareId} onChange={(e) => setOfferSquareId(e.target.value)}>
          <option value="">Nothing</option>
          {myShops.map((sh) => (
            <option key={sh.squareId} value={sh.squareId}>
              {squareAt(sh.squareId).label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Request one of their shops (optional)
        <select value={requestSquareId} onChange={(e) => setRequestSquareId(e.target.value)} disabled={!toId}>
          <option value="">Nothing</option>
          {theirShops.map((sh) => (
            <option key={sh.squareId} value={sh.squareId}>
              {squareAt(sh.squareId).label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Extra coins you throw in (negative = you ask for coins instead)
        <input
          type="number"
          value={cashAdjustment}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setCashAdjustment(Math.round(Number(e.target.value) || 0))}
        />
      </label>
      <div className="modal-actions">
        <button onClick={() => setOpen(false)}>Cancel</button>
        <button
          className="primary"
          disabled={!toId || (!offerSquareId && !requestSquareId)}
          onClick={() => {
            send({
              type: "PROPOSE_TRADE",
              toId,
              offerSquareId: offerSquareId ? Number(offerSquareId) : null,
              requestSquareId: requestSquareId ? Number(requestSquareId) : null,
              cashAdjustment,
            });
            setOpen(false);
            setToId("");
            setOfferSquareId("");
            setRequestSquareId("");
            setCashAdjustment(0);
          }}
        >
          Send offer
        </button>
      </div>
    </div>
  );
}
