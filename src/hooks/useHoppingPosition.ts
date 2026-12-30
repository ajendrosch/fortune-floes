import { useEffect, useRef, useState } from "react";

const HOP_DURATION_MS = 170;
const MAX_ANIMATED_HOPS = 10; // beyond this (e.g. a teleport card), just snap instead of hopping all the way around

/**
 * Mirrors a player's true board position but advances toward it one square at a time,
 * so the token visibly hops across the board instead of sliding straight through other
 * squares. Returns the square id to actually render the token on, plus a key that changes
 * on every hop so a CSS bounce animation can be re-triggered each step.
 */
export function useHoppingPosition(targetPosition: number, boardLength: number): { renderPosition: number; hopKey: number } {
  const [renderPosition, setRenderPosition] = useState(targetPosition);
  const [hopKey, setHopKey] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (renderPosition === targetPosition) return;

    const forward = ((targetPosition - renderPosition) % boardLength + boardLength) % boardLength;
    const backward = boardLength - forward;

    if (Math.min(forward, backward) > MAX_ANIMATED_HOPS) {
      // Too far to hop square-by-square without being tedious (e.g. a bank teleport) — snap.
      setRenderPosition(targetPosition);
      setHopKey((k) => k + 1);
      return;
    }

    const direction = forward <= backward ? 1 : -1;
    timerRef.current = setTimeout(() => {
      setRenderPosition((p) => ((p + direction) % boardLength + boardLength) % boardLength);
      setHopKey((k) => k + 1);
    }, HOP_DURATION_MS);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [targetPosition, renderPosition, boardLength]);

  return { renderPosition, hopKey };
}
