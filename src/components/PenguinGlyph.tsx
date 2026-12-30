// An original, hand-drawn vector penguin used for every character's token and portrait.
// The scarf colour is the only thing that changes between characters — a simple, consistent
// silhouette reads clearly at both token size (on the board) and portrait size (lobby/HUD).

export default function PenguinGlyph({
  color,
  faded = false,
}: {
  color: string;
  faded?: boolean;
}) {
  return (
    <g opacity={faded ? 0.35 : 1}>
      <ellipse cx="0" cy="7.5" rx="3.6" ry="1" fill="#000" opacity={0.12} />
      <ellipse cx="-2.6" cy="6.6" rx="1.3" ry="0.6" fill="#f59e0b" />
      <ellipse cx="2.6" cy="6.6" rx="1.3" ry="0.6" fill="#f59e0b" />
      <ellipse cx="0" cy="1.2" rx="4.6" ry="6.2" fill="#2b2f36" />
      <ellipse cx="0" cy="2.4" rx="2.7" ry="4.3" fill="#fafafa" />
      <path d="M -4.6 -2.4 Q 0 -4.6 4.6 -2.4 L 4.3 0.6 Q 0 -1.2 -4.3 0.6 Z" fill={color} />
      <polygon points="-1.1,-4.9 1.1,-4.9 0,-3.3" fill="#f59e0b" />
      <circle cx="-1.4" cy="-5.3" r="0.55" fill="#15181d" />
      <circle cx="1.4" cy="-5.3" r="0.55" fill="#15181d" />
      <ellipse cx="-4.3" cy="1.8" rx="1.3" ry="2.6" fill="#2b2f36" transform="rotate(-18 -4.3 1.8)" />
      <ellipse cx="4.3" cy="1.8" rx="1.3" ry="2.6" fill="#2b2f36" transform="rotate(18 4.3 1.8)" />
    </g>
  );
}
