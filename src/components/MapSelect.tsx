import HarbourSkyline from "./HarbourSkyline";

const COMING_SOON = ["Frostridge Summit", "Eastpier Lights", "Deep Current"];

export default function MapSelect({ onConfirm, onBack }: { onConfirm: () => void; onBack: () => void }) {
  return (
    <div className="centered map-select">
      <HarbourSkyline />
      <h1>🗺️ Choose a Board</h1>
      <p className="subtitle">Pick where to set up shop. More boards are on the way.</p>

      <div className="map-grid">
        <button className="map-card selected" onClick={onConfirm}>
          <div className="map-card-preview">
            <span className="district-dot" style={{ background: "#f59e0b" }} />
            <span className="district-dot" style={{ background: "#14b8a6" }} />
            <span className="district-dot" style={{ background: "#f43f5e" }} />
            <span className="district-dot" style={{ background: "#8b5cf6" }} />
          </div>
          <strong>Port Floe</strong>
          <span>A loop of ice floes around a small harbour town — 4 trading districts, a Drift Card deck, and a stock market.</span>
        </button>

        {COMING_SOON.map((name) => (
          <div key={name} className="map-card locked">
            <div className="map-card-preview locked-preview">🔒</div>
            <strong>{name}</strong>
            <span>Coming soon</span>
          </div>
        ))}
      </div>

      <div className="landing-actions">
        <button className="primary" onClick={onConfirm}>
          Play Port Floe
        </button>
        <button onClick={onBack}>Back</button>
      </div>
    </div>
  );
}
