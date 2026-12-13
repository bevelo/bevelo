// Stateless randomness. A stamp's jitter is a function of (seed, index, channel), never of
// how many values were drawn before it, so a stroke painted incrementally while it is drawn
// and the same stroke painted in one pass afterwards land every grain in the same place.

/** A uniform value in [0, 1) for one (seed, index, channel) triple. */
export function hash01(seed: number, index: number, channel = 0): number {
  let h = Math.imul(seed | 0, 0x27d4eb2d) ^ Math.imul(index | 0, 0x165667b1) ^ Math.imul(channel | 0, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
