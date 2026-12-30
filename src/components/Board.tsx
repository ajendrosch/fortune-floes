import { useState } from "react";
import { BOARD } from "@shared/engine/board";
import { CHARACTERS } from "@shared/content/characters";
import type { ClientAction, GameState } from "@shared/engine/types";
import PlayerHud from "./PlayerHud";
import DicePanel from "./DicePanel";
import CardModal from "./CardModal";
import ShopDialog from "./ShopDialog";

const SQUARE_ICON: Record<string, string> = {
  bank: "🏦",
  chance: "🎴",
  suit: "✨",
  shop: "🏪",
};

export default function Board({
  state,
  playerId,
  send,
}: {
  state: GameState;
  playerId: string;
  send: (action: ClientAction) => void;
}) {
  const currentPlayer = state.players[state.currentPlayerIndex];
  const isMyTurn = currentPlayer?.id === playerId;
  const [dismissedCardKey, setDismissedCardKey] = useState<string | null>(null);
  const cardKey = state.lastCardDraw ? `${state.lastCardDraw.cardId}:${state.log.length}` : null;
  const showCardModal = cardKey !== null && cardKey !== dismissedCardKey;

  return (
    <div className="game-shell">
      <div className="board-area">
        <svg viewBox="0 0 100 100" className="board-svg">
          {BOARD.map((sq) => {
            const x = sq.pos.x * 100;
            const y = sq.pos.y * 100;
            const shop = state.shops[sq.id];
            const ownerColor = shop?.ownerId
              ? CHARACTERS.find((c) => c.id === state.players.find((p) => p.id === shop.ownerId)?.characterId)?.color
              : undefined;
            return (
              <g key={sq.id} className={`square square-${sq.type}`}>
                <circle cx={x} cy={y} r={4.2} fill={ownerColor ?? "#eaf6ff"} stroke="#2563eb" strokeWidth={0.4} />
                <text x={x} y={y + 1.4} fontSize={3.4} textAnchor="middle">
                  {SQUARE_ICON[sq.type]}
                </text>
                <text x={x} y={y + 7} fontSize={2} textAnchor="middle" fill="#1e3a5f">
                  {sq.label}
                </text>
              </g>
            );
          })}
          {state.players.map((p, i) => {
            const sq = BOARD[p.position];
            const offset = (i - (state.players.length - 1) / 2) * 2.2;
            const x = sq.pos.x * 100 + offset;
            const y = sq.pos.y * 100 - 6;
            const color = CHARACTERS.find((c) => c.id === p.characterId)?.color ?? "#333";
            return (
              <g key={p.id} className="token" style={{ transition: "transform 0.6s ease" }}>
                <circle cx={x} cy={y} r={2.4} fill={color} stroke="#fff" strokeWidth={0.5} opacity={p.bankrupt ? 0.3 : 1} />
                <text x={x} y={y + 0.8} fontSize={2.6} textAnchor="middle">
                  🐧
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="sidebar">
        <PlayerHud state={state} playerId={playerId} />
        <div className="turn-panel">
          {currentPlayer && (
            <p className="turn-indicator">
              {isMyTurn ? "Your turn!" : `${currentPlayer.name}'s turn`}
            </p>
          )}
          {isMyTurn && state.turnPhase === "awaiting-roll" && <DicePanel send={send} lastRoll={state.lastRoll} />}
        </div>
        <div className="log-feed">
          {state.log
            .slice()
            .reverse()
            .map((entry) => (
              <p key={entry.id} className="log-entry">
                {entry.text}
              </p>
            ))}
        </div>
      </div>

      {showCardModal && state.lastCardDraw && (
        <CardModal card={state.lastCardDraw} onClose={() => setDismissedCardKey(cardKey)} />
      )}

      {isMyTurn && state.pendingDecision && (
        <ShopDialog state={state} playerId={playerId} decision={state.pendingDecision} send={send} />
      )}
    </div>
  );
}
