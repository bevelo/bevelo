// Geometric nearest-item arithmetic for spatial focus. The DOM binding measures
// element centres; this module owns the directional decision so it can be tested
// without a layout engine.
//
// @experimental — the shape may change in any minor release.

/** One visual direction. */
export type SpatialDirection = "left" | "right" | "up" | "down";

/** A point competing for focus, in the caller's order. */
export interface SpatialCandidate {
  readonly x: number;
  readonly y: number;
}

/**
 * Index of the nearest candidate in a direction, or -1 when none lies that way.
 *
 * Squared distance keeps the answer scale-free, while orthogonal distance is
 * weighted double (four after squaring): a nearly aligned item should beat a
 * closer diagonal one, or arrows in a loose grid feel like they move sideways.
 * Candidates must already be enabled; DOM order is the tie-breaker.
 */
export function spatialNearest(
  from: SpatialCandidate,
  candidates: readonly SpatialCandidate[],
  direction: SpatialDirection,
): number {
  let best = -1;
  let bestScore = Number.POSITIVE_INFINITY;
  candidates.forEach((candidate, index) => {
    const dx = candidate.x - from.x;
    const dy = candidate.y - from.y;
    const primary = direction === "right" ? dx : direction === "left" ? -dx : direction === "down" ? dy : -dy;
    if (!(primary > 0.5)) return;
    const orthogonal = direction === "left" || direction === "right" ? dy : dx;
    const score = primary * primary + orthogonal * orthogonal * 4;
    if (score < bestScore) {
      best = index;
      bestScore = score;
    }
  });
  return best;
}
