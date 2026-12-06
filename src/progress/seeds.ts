/**
 * Seed derivation for the rules layer.
 *
 * A match owns one `initialSeed`. Cylinder N and the item drops of cylinder N are derived from it
 * directly (not from a running chain), so they depend only on the seed and the round number, never on how many
 * random numbers the Dealer AI happened to draw earlier. That is what makes a Daily Chamber identical for
 * everyone, however differently they play. The Dealer AI's own gates draw from the remaining chain (`rngSeed`).
 * Pure TypeScript, no imports.
 */

/** 32 bit avalanche mix of a seed with an integer salt. Never returns 0. */
export function mixSeed(seed: number, salt: number): number {
  let h = ((seed >>> 0) ^ Math.imul((salt | 0) + 0x7f4a7c15, 0x9e3779b1)) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) || 1;
}

/** Seed of cylinder number `round` (1-based). The first cylinder uses the match seed itself. */
export const roundSeed = (initialSeed: number, round: number): number =>
  round <= 1 ? (initialSeed >>> 0) || 1 : mixSeed(initialSeed, round * 4 + 1);

/** Seed for the item drops handed out with cylinder `round` (0 = the starting items). */
export const dropSeed = (initialSeed: number, round: number, recipient: 'player' | 'dealer'): number =>
  mixSeed(initialSeed, round * 4 + (recipient === 'player' ? 2 : 3));
