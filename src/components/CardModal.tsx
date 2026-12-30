import type { CardDraw } from "@shared/engine/types";

export default function CardModal({ card, onClose }: { card: CardDraw; onClose: () => void }) {
  return (
    <div className="modal-backdrop">
      <div className="modal card-modal">
        <h2>🎴 {card.name}</h2>
        <p>{card.flavor}</p>
        <button className="primary" onClick={onClose}>
          OK
        </button>
      </div>
    </div>
  );
}
