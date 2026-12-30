import { useState } from "react";
import { DISTRICT_COLORS, DISTRICT_NAMES } from "@shared/engine/board";
import type { ClientAction, GameState } from "@shared/engine/types";

export default function StockMarketPanel({
  state,
  playerId,
  send,
}: {
  state: GameState;
  playerId: string;
  send: (action: ClientAction) => void;
}) {
  const [amounts, setAmounts] = useState<Record<number, number>>({});
  const me = state.players.find((p) => p.id === playerId);
  if (!me) return null;

  return (
    <div className="stock-panel">
      <h4>📈 Stock Market</h4>
      {state.districtMarkets.map((market) => {
        const held = market.holders[playerId] ?? 0;
        const amount = amounts[market.district] ?? 1;
        const canAfford = Math.floor(me.cash / market.sharePrice);
        return (
          <div key={market.district} className="stock-row">
            <span className="district-swatch" style={{ background: DISTRICT_COLORS[market.district] }} />
            <span className="stock-name">{DISTRICT_NAMES[market.district]}</span>
            <span className="stock-price">{market.sharePrice}g/share</span>
            <span className="stock-held">you hold: {held}</span>
            <input
              type="number"
              min={1}
              value={amount}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) =>
                setAmounts((a) => ({ ...a, [market.district]: Math.max(1, Math.round(Number(e.target.value) || 1)) }))
              }
            />
            <button
              disabled={canAfford < 1}
              onClick={() => send({ type: "BUY_STOCK", district: market.district, shares: amount })}
            >
              Buy
            </button>
            <button disabled={held < 1} onClick={() => send({ type: "SELL_STOCK", district: market.district, shares: amount })}>
              Sell
            </button>
          </div>
        );
      })}
    </div>
  );
}
