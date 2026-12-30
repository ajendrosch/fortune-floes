import { useState } from "react";
import HarbourSkyline from "./HarbourSkyline";

export default function Landing({
  onHost,
  onJoin,
}: {
  onHost: () => void;
  onJoin: (code: string) => void;
}) {
  const [code, setCode] = useState("");

  return (
    <div className="centered landing">
      <HarbourSkyline />
      <h1>🐧 Fortune Floes</h1>
      <p className="subtitle">A roll-and-trade harbour game for 2–4 penguins.</p>
      <div className="landing-actions">
        <button className="primary" onClick={onHost}>
          Host a new game
        </button>
        <div className="join-row">
          <input
            placeholder="Enter room code"
            value={code}
            maxLength={5}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <button disabled={code.length < 4} onClick={() => onJoin(code)}>
            Join
          </button>
        </div>
      </div>
    </div>
  );
}
