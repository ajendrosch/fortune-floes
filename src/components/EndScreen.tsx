import { netWorth, type GameState } from "@shared/engine/types";

export default function EndScreen({ state, playerId }: { state: GameState; playerId: string }) {
  const winner = state.players.find((p) => p.id === state.winnerId);
  const ranked = [...state.players].sort((a, b) => netWorth(state, b) - netWorth(state, a));

  return (
    <div className="centered end-screen">
      <h1>🏆 {winner ? `${winner.name} wins!` : "Game over"}</h1>
      <ol className="ranking">
        {ranked.map((p) => (
          <li key={p.id} className={p.id === playerId ? "me" : ""}>
            {p.name} — {netWorth(state, p)} coins net worth {p.bankrupt && "(bankrupt)"}
          </li>
        ))}
      </ol>
      <p className="hint">Refresh the page and host a new room to play again.</p>
    </div>
  );
}
