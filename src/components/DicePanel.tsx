import { useState } from "react";
import type { ClientAction } from "@shared/engine/types";

const PIP_LAYOUTS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function DieFace({ value }: { value: number }) {
  const lit = new Set(PIP_LAYOUTS[value] ?? []);
  return (
    <div className="die-face">
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={`die-pip${lit.has(i) ? " on" : ""}`} />
      ))}
    </div>
  );
}

export default function DicePanel({
  send,
  lastRoll,
}: {
  send: (action: ClientAction) => void;
  lastRoll: number | null;
}) {
  const [rolling, setRolling] = useState(false);
  const [displayValue, setDisplayValue] = useState(lastRoll ?? 1);

  function roll() {
    setRolling(true);
    let ticks = 0;
    const interval = setInterval(() => {
      setDisplayValue(1 + Math.floor(Math.random() * 6));
      ticks++;
      if (ticks >= 8) {
        clearInterval(interval);
        setRolling(false);
        send({ type: "ROLL_DICE" });
      }
    }, 70);
  }

  return (
    <div className="dice-panel">
      <DieFace value={rolling ? displayValue : lastRoll ?? displayValue} />
      <button className="primary dice-button" disabled={rolling} onClick={roll}>
        🎲 Roll the die
      </button>
      {!rolling && lastRoll !== null && <p className="last-roll">Last roll: {lastRoll}</p>}
    </div>
  );
}
