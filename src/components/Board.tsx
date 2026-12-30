import { useState } from "react";
import { BOARD, BOARD_LENGTH } from "@shared/engine/board";
import { CHARACTERS } from "@shared/content/characters";
import type { ClientAction, GameState, StaticSquare } from "@shared/engine/types";
import PlayerHud from "./PlayerHud";
import DicePanel from "./DicePanel";
import CardModal from "./CardModal";
import ShopDialog from "./ShopDialog";
import DebtDialog from "./DebtDialog";

const SQUARE_ICON: Record<string, string> = {
  bank: "🏦",
  chance: "🎴",
  suit: "✨",
  shop: "🏪",
};

const SQUARE_FILL: Record<string, string> = {
  bank: "#bfe3ff",
  chance: "#fde68a",
  suit: "#d9f99d",
  shop: "#eaf6ff",
};

const PADDING = 8;
const USABLE = 100 - PADDING * 2;
const TILE = (USABLE / 7) * 0.84;

function tileCenter(sq: StaticSquare): { x: number; y: number } {
  return { x: PADDING + sq.pos.x * USABLE, y: PADDING + sq.pos.y * USABLE };
}

/** Greedily wraps a label into at most two short lines so text never spills out of a tile. */
function wrapLabel(label: string): string[] {
  const words = label.split(" ");
  if (words.length === 1) return [label];
  let line1 = "";
  let i = 0;
  while (i < words.length && (line1 + words[i]).length <= 9) {
    line1 += (line1 ? " " : "") + words[i];
    i++;
  }
  if (i === 0) {
    line1 = words[0];
    i = 1;
  }
  const line2 = words.slice(i).join(" ");
  return line2 ? [line1, line2] : [line1];
}

function tokenOffsets(count: number, index: number): { dx: number; dy: number } {
  if (count <= 1) return { dx: 0, dy: 0 };
  const spread = 3.4;
  const angle = (index / count) * Math.PI * 2;
  return { dx: Math.cos(angle) * spread, dy: Math.sin(angle) * spread };
}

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
  const me = state.players.find((p) => p.id === playerId);
  const myLabel = me ? BOARD[((me.position % BOARD_LENGTH) + BOARD_LENGTH) % BOARD_LENGTH].label : "";
  const [dismissedCardKey, setDismissedCardKey] = useState<string | null>(null);
  const cardKey = state.lastCardDraw ? `${state.lastCardDraw.cardId}:${state.log.length}` : null;
  const showCardModal = cardKey !== null && cardKey !== dismissedCardKey;

  return (
    <div className="game-shell">
      <div className="board-area">
        <svg viewBox="0 0 100 100" className="board-svg">
          <rect
            x={PADDING + TILE / 2}
            y={PADDING + TILE / 2}
            width={USABLE - TILE}
            height={USABLE - TILE}
            rx={6}
            fill="#dcf0ff"
            className="board-interior"
          />

          {BOARD.map((sq) => {
            const { x, y } = tileCenter(sq);
            const shop = state.shops[sq.id];
            const ownerColor = shop?.ownerId
              ? CHARACTERS.find((c) => c.id === state.players.find((p) => p.id === shop.ownerId)?.characterId)?.color
              : undefined;
            const isCurrentSquare = currentPlayer && currentPlayer.position === sq.id;
            const lines = wrapLabel(sq.label);
            return (
              <g key={sq.id} className={`square square-${sq.type}${isCurrentSquare ? " square-active" : ""}`}>
                <rect
                  x={x - TILE / 2}
                  y={y - TILE / 2}
                  width={TILE}
                  height={TILE}
                  rx={2.2}
                  fill={SQUARE_FILL[sq.type]}
                  stroke={ownerColor ?? "#90b8d8"}
                  strokeWidth={ownerColor ? 1.4 : 0.5}
                />
                <text x={x} y={y - TILE / 2 + 5} textAnchor="middle" fontSize={4.6}>
                  {SQUARE_ICON[sq.type]}
                </text>
                {lines.map((line, li) => (
                  <text
                    key={li}
                    x={x}
                    y={y - TILE / 2 + 8.6 + li * 2.3}
                    textAnchor="middle"
                    fontSize={1.85}
                    className="square-label"
                  >
                    {line}
                  </text>
                ))}
              </g>
            );
          })}

          {[...state.players]
            // Render the viewing player's own token last so it always sits on top of the others.
            .sort((a, b) => Number(a.id === playerId) - Number(b.id === playerId))
            .map((p) => {
              const originalIndex = state.players.findIndex((pp) => pp.id === p.id);
              const sq = BOARD[((p.position % BOARD_LENGTH) + BOARD_LENGTH) % BOARD_LENGTH];
              const center = tileCenter(sq);
              const { dx, dy } = tokenOffsets(state.players.length, originalIndex);
              const color = CHARACTERS.find((c) => c.id === p.characterId)?.color ?? "#333";
              const isMe = p.id === playerId;
              return (
                <g
                  key={p.id}
                  className={`token${isMe ? " token-me" : ""}`}
                  style={{ transform: `translate(${center.x + dx}px, ${center.y + dy}px)`, transition: "transform 0.5s ease" }}
                >
                  {isMe && <circle r={3.6} fill="none" stroke="#fde047" strokeWidth={0.8} />}
                  <circle r={2.6} fill={color} stroke="#fff" strokeWidth={0.5} opacity={p.bankrupt ? 0.3 : 1} />
                  <text y={0.9} textAnchor="middle" fontSize={2.8}>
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
          {me && (
            <p className="my-position">
              📍 You're on: <strong>{myLabel}</strong>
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

      {isMyTurn && state.turnPhase === "awaiting-debt-settlement" && (
        <DebtDialog state={state} playerId={playerId} send={send} />
      )}
    </div>
  );
}
