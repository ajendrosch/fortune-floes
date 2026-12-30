import { useState } from "react";
import { CHARACTERS } from "@shared/content/characters";
import type { ClientAction, GameState } from "@shared/engine/types";
import PenguinGlyph from "./PenguinGlyph";

export default function Lobby({
  state,
  playerId,
  roomCode,
  send,
}: {
  state: GameState;
  playerId: string;
  roomCode: string;
  send: (action: ClientAction) => void;
}) {
  const me = state.players.find((p) => p.id === playerId);
  const takenCharacterIds = new Set(state.players.map((p) => p.characterId));
  const [name, setName] = useState("");
  const [characterId, setCharacterId] = useState(
    CHARACTERS.find((c) => !takenCharacterIds.has(c.id))?.id ?? CHARACTERS[0].id
  );
  const joinLink = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;

  return (
    <div className="centered lobby">
      <h1>🐧 Fortune Floes</h1>
      <p className="subtitle">
        Room code: <strong>{roomCode}</strong> — share this link with friends:
      </p>
      <input className="join-link" readOnly value={joinLink} onFocus={(e) => e.currentTarget.select()} />

      <div className="player-list">
        {state.players.map((p) => (
          <div key={p.id} className="player-chip" style={{ borderColor: colorFor(p.characterId) }}>
            {p.name} {p.id === playerId ? "(you)" : ""}
          </div>
        ))}
        {state.players.length === 0 && <p>Waiting for penguins to join…</p>}
      </div>

      {!me && (
        <div className="join-form">
          <input placeholder="Your name" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
          <div className="character-grid">
            {CHARACTERS.map((c) => (
              <button
                key={c.id}
                disabled={takenCharacterIds.has(c.id)}
                className={characterId === c.id ? "character-card selected" : "character-card"}
                style={{ borderColor: c.color }}
                onClick={() => setCharacterId(c.id)}
              >
                <svg viewBox="-9 -10 18 20" className="character-portrait">
                  <PenguinGlyph color={c.color} />
                </svg>
                <strong>{c.name}</strong>
                <span>{c.tagline}</span>
              </button>
            ))}
          </div>
          <button
            className="primary"
            disabled={!name.trim() || state.players.length >= state.settings.maxPlayers}
            onClick={() => send({ type: "JOIN", name: name.trim(), characterId })}
          >
            Join game
          </button>
        </div>
      )}

      {me && (
        <div className="settings-form">
          <label>
            Target net worth
            <input
              type="number"
              step={1000}
              min={2000}
              max={200000}
              value={state.settings.targetNetWorth}
              onChange={(e) => send({ type: "SET_TARGET_NET_WORTH", amount: Number(e.target.value) })}
            />
          </label>
          <button className="primary" disabled={state.players.length < 2} onClick={() => send({ type: "START_GAME" })}>
            Start game ({state.players.length}/{state.settings.maxPlayers})
          </button>
          {state.players.length < 2 && <p className="hint">Need at least 2 players to start.</p>}
        </div>
      )}
    </div>
  );
}

function colorFor(characterId: string): string {
  return CHARACTERS.find((c) => c.id === characterId)?.color ?? "#999";
}
