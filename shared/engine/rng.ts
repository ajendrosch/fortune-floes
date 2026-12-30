// Deterministic seeded PRNG (mulberry32) so dice rolls / card draws are reproducible
// from a stored seed — handy for tests and for replaying a room's history.

export function nextRandom(seed: number): { value: number; nextSeed: number } {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextSeed: (seed + 0x6d2b79f5) | 0 };
}

export function rollDie(seed: number): { roll: number; nextSeed: number } {
  const { value, nextSeed } = nextRandom(seed);
  return { roll: Math.floor(value * 6) + 1, nextSeed };
}

export function pickIndex(seed: number, length: number): { index: number; nextSeed: number } {
  const { value, nextSeed } = nextRandom(seed);
  return { index: Math.floor(value * length), nextSeed };
}
