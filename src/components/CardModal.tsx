import { cardById, describeEffect } from "@shared/engine/cards";
import type { CardDraw } from "@shared/engine/types";

export default function CardModal({ card, onClose }: { card: CardDraw; onClose: () => void }) {
  const definition = cardById(card.cardId);
  return (
    <div className="modal-backdrop">
      <div className="modal card-modal">
        <h2>🎴 {card.name}</h2>
        <p className="card-effect">{describeEffect(definition.effect)}</p>
        <p className="card-flavor">{card.flavor}</p>
        <button className="primary" onClick={onClose}>
          OK
        </button>
      </div>
    </div>
  );
}
