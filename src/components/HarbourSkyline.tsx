// An original decorative illustration — a flat-style ice-harbour skyline used as backdrop
// art on the title and setup screens. Hand-drawn shapes only, no external assets.

export default function HarbourSkyline() {
  return (
    <svg viewBox="0 0 400 120" className="harbour-skyline" preserveAspectRatio="none" aria-hidden="true">
      <ellipse cx="60" cy="100" rx="55" ry="10" fill="#ffffff" opacity="0.7" />
      <ellipse cx="180" cy="108" rx="70" ry="12" fill="#ffffff" opacity="0.6" />
      <ellipse cx="320" cy="98" rx="60" ry="10" fill="#ffffff" opacity="0.7" />
      <ellipse cx="250" cy="112" rx="40" ry="8" fill="#ffffff" opacity="0.5" />

      <g opacity="0.9">
        <rect x="20" y="40" width="10" height="45" fill="#f59e0b" />
        <polygon points="25,20 35,45 15,45" fill="#ef4444" />
        <circle cx="25" cy="30" r="3" fill="#fff7ed" />
      </g>

      <path d="M80 85 L95 55 L110 85 Z" fill="#60a5fa" opacity="0.85" />
      <path d="M100 85 L120 45 L140 85 Z" fill="#3b82f6" opacity="0.85" />
      <path d="M130 85 L145 62 L160 85 Z" fill="#60a5fa" opacity="0.85" />

      <path d="M210 90 Q230 60 260 90 Z" fill="#93c5fd" opacity="0.8" />
      <path d="M255 92 Q280 50 310 92 Z" fill="#60a5fa" opacity="0.8" />
      <path d="M305 90 Q320 68 335 90 Z" fill="#93c5fd" opacity="0.8" />

      <g transform="translate(355 78)">
        <path d="M0 10 L30 10 L25 20 L5 20 Z" fill="#1e3a5f" />
        <rect x="10" y="-6" width="2.5" height="16" fill="#334155" />
        <path d="M12.5 -6 L24 2 L12.5 6 Z" fill="#f8fafc" />
      </g>
    </svg>
  );
}
