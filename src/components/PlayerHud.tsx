import { CHARACTERS } from "@shared/content/characters";
import { ALL_SUITS, netWorth, type GameState } from "@shared/engine/types";
import PenguinGlyph from "./PenguinGlyph";

const SUIT_ICON: Record<string, string> = {
  fish: "🐟",
  shell: "🐚",
  snowflake: "❄️",
  star: "⭐",
};

export default function PlayerHud({ state, playerId }: { state: GameState; playerId: string }) {
  return (
    <div className="player-hud">
      {state.players.map((p) => {
        const character = CHARACTERS.find((c) => c.id === p.characterId);
        return (
          <div
            key={p.id}
            className={`hud-card ${p.id === playerId ? "me" : ""} ${state.players[state.currentPlayerIndex]?.id === p.id ? "active" : ""}`}
            style={{ borderColor: character?.color ?? "#999" }}
          >
            <div className="hud-name">
              <svg viewBox="-9 -10 18 20" className="hud-portrait">
                <PenguinGlyph color={character?.color ?? "#999"} faded={p.bankrupt} />
              </svg>
              {p.name} {p.bankrupt && <span className="bankrupt-tag">bankrupt</span>}
              {!p.connected && <span className="offline-tag">away</span>}
            </div>
            <div className="hud-stats">
              <span className={p.cash < 0 ? "cash-negative" : undefined}>💰 {p.cash}</span>
              <span>📈 {netWorth(state, p)}</span>
              <span>Lv {p.level}</span>
            </div>
            <div className="hud-suits">
              {ALL_SUITS.map((s) => (
                <span key={s} className={p.suits.includes(s) ? "suit-have" : "suit-missing"}>
                  {SUIT_ICON[s]}
                </span>
              ))}
            </div>
          </div>
        );
      })}
      <p className="target-note">Target net worth: {state.settings.targetNetWorth}</p>
    </div>
  );
}
