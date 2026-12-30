import type { ClientAction } from "@shared/engine/types";

export default function DicePanel({
  send,
  lastRoll,
}: {
  send: (action: ClientAction) => void;
  lastRoll: number | null;
}) {
  return (
    <div className="dice-panel">
      <button className="primary dice-button" onClick={() => send({ type: "ROLL_DICE" })}>
        🎲 Roll the die
      </button>
      {lastRoll !== null && <p className="last-roll">Last roll: {lastRoll}</p>}
    </div>
  );
}
