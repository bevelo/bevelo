// Spatial navigation: "the item in that direction" rather than "the next item".
// A wrapped grid, an absolutely positioned board and a map of cities all navigate
// by what the eye sees, not by document order, and none of them should have to
// hand the package a layout model to get arrow keys that agree with the screen.
//
// The scoring rule is the reference kit's, kept intact because both intuitive
// alternatives are wrong on a board: pure centre distance sends Down to a nearer
// item far off to the side, and a strict axis test misses the diagonal neighbour
// the eye reads as "down and slightly right". So a candidate scores
// forward + 2 * sideways, and anything inside the 45 degree cone ahead of the
// origin beats anything outside it.
//
// Directions are physical, not logical: "left" is -x in every reading direction,
// because the items sit where they are drawn. Reading order is the caller's
// decision, which is why spatialMove takes an `rtl` option and this function
// does not. No DOM here either: the caller measures rects and passes them in,
// which is what makes the rule testable and usable on the server.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import type { Point, Rect } from "./geometry";
import { center } from "./geometry";

/** A compass direction, as an arrow key names it. */
export type Direction = "up" | "down" | "left" | "right";

/** A box that can receive focus, identified by the id the caller already holds. */
export interface SpatialCandidate {
  readonly id: string;
  readonly rect: Rect;
}

/** Options for {@link nearestInDirection}. */
export interface NearestInDirectionOptions<C extends SpatialCandidate = SpatialCandidate> {
  /**
   * Skips a candidate that cannot take focus, normally a disabled one. The
   * predicate receives the candidate and its index in the input, so no caller
   * has to rebuild the array to filter it.
   */
  readonly predicate?: (candidate: C, index: number) => boolean;
}

/** Unit vector per direction; the dot product against the offset is the projection. */
const AXES: Readonly<Record<Direction, Point>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/**
 * The candidate nearest `from` in `direction`, or undefined when nothing lies
 * that way.
 *
 * A candidate must project positively onto the direction axis to qualify at all.
 * Among those, one inside the 45 degree cone ahead wins over one outside it, and
 * within the same cone class the lowest weighted distance
 * (`forward + 2 * sideways`) wins. Ties keep the earlier candidate in the input,
 * so the answer never depends on object identity or number noise. A candidate
 * whose rect measures NaN never wins: its projection fails the positive test.
 */
export function nearestInDirection<C extends SpatialCandidate>(
  candidates: readonly C[],
  from: Point,
  direction: Direction,
  options: NearestInDirectionOptions<C> = {},
): C | undefined {
  const axis = AXES[direction];
  const predicate = options.predicate;
  let best: C | undefined;
  let bestScore = 0;
  let bestInCone = false;
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    if (candidate === undefined) {
      continue;
    }
    if (predicate !== undefined && !predicate(candidate, index)) {
      continue;
    }
    const point = center(candidate.rect);
    const dx = point.x - from.x;
    const dy = point.y - from.y;
    const forward = dx * axis.x + dy * axis.y;
    // Also the NaN gate: a broken measurement fails this comparison.
    if (!(forward > 0)) {
      continue;
    }
    const sideways = axis.x === 0 ? Math.abs(dx) : Math.abs(dy);
    const inCone = sideways <= forward;
    const score = forward + sideways * 2;
    if (
      best === undefined ||
      (inCone && !bestInCone) ||
      (inCone === bestInCone && score < bestScore)
    ) {
      best = candidate;
      bestScore = score;
      bestInCone = inCone;
    }
  }
  return best;
}

/** Arrow keys this module understands; Home and End are handled by row. */
const KEY_DIRECTIONS: Readonly<Record<string, Direction>> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

/** Options for {@link spatialMove}. */
export interface SpatialMoveOptions<C extends SpatialCandidate = SpatialCandidate>
  extends NearestInDirectionOptions<C> {
  /**
   * Swaps Left and Right, and the ends of a row, so navigation follows reading
   * order instead of the x axis. Defaults to false: physical arrows.
   *
   * This is the whole RTL policy: a caller that lays items out right-to-left
   * passes `rtl: true`, and a caller that navigates a picture (a map) leaves it
   * off so direction keeps meaning compass direction.
   */
  readonly rtl?: boolean;
  /**
   * How far from the current candidate's centre, in pixels, a candidate may sit
   * vertically and still count as the same row for Home and End. The default 0
   * requires exactly aligned centres, which is what a wrapped grid produces;
   * pass a tolerance for items of different heights.
   */
  readonly row?: number;
}

/**
 * Maps a key to the id it moves to, or undefined when there is nothing there —
 * the end of a row, a gap in the grid, an unknown key, an id that is not in the
 * list.
 *
 * Arrow keys go to the nearest candidate in that direction (see
 * {@link nearestInDirection}). Home and End go to the first and last candidate in
 * the current row: leftmost and rightmost when `rtl` is false, swapped when it
 * is true. Nothing wraps: ArrowRight at the end of a row returns undefined rather
 * than jumping to the next row, because a wrap that the user did not ask for is
 * how a keyboard user loses their place.
 *
 * Modifier handling stays out: the caller knows whether Alt or Meta was held, and
 * this function only receives a key.
 */
export function spatialMove<C extends SpatialCandidate>(
  candidates: readonly C[],
  currentId: string,
  key: string,
  options: SpatialMoveOptions<C> = {},
): string | undefined {
  const current = candidates.find((candidate) => candidate.id === currentId);
  if (current === undefined) {
    return undefined;
  }
  const direction = keyDirection(key, options.rtl ?? false);
  if (direction !== undefined) {
    return nearestInDirection(candidates, center(current.rect), direction, options)?.id;
  }
  if (key !== "Home" && key !== "End") {
    return undefined;
  }
  return rowEdge(candidates, current, key, options)?.id;
}

/** The direction a key names, after the reading-direction swap. */
function keyDirection(key: string, rtl: boolean): Direction | undefined {
  const direction = KEY_DIRECTIONS[key];
  if (direction === undefined || !rtl) {
    return direction;
  }
  if (direction === "left") {
    return "right";
  }
  if (direction === "right") {
    return "left";
  }
  return direction;
}

/** The first or last candidate on the current candidate's row. */
function rowEdge<C extends SpatialCandidate>(
  candidates: readonly C[],
  current: C,
  key: "Home" | "End",
  options: SpatialMoveOptions<C>,
): C | undefined {
  const origin = center(current.rect);
  const row = options.row ?? 0;
  // Home is the left end of the row in a left-to-right locale and the right end
  // when reading order is reversed; End is the other end.
  const wantsSmallestX = (key === "Home") !== (options.rtl ?? false);
  const predicate = options.predicate;
  let best: C | undefined;
  let bestX = 0;
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    if (candidate === undefined || candidate.id === current.id) {
      continue;
    }
    if (predicate !== undefined && !predicate(candidate, index)) {
      continue;
    }
    const point = center(candidate.rect);
    // A NaN row measurement is not the same row, because the comparison is false.
    if (!(Math.abs(point.y - origin.y) <= row)) {
      continue;
    }
    // Home and End only look towards the end they name: when that end is
    // disabled or absent, nothing happens, rather than the focus jumping to the
    // opposite end of the row.
    if (!(wantsSmallestX ? point.x < origin.x : point.x > origin.x)) {
      continue;
    }
    if (best === undefined || (wantsSmallestX ? point.x < bestX : point.x > bestX)) {
      best = candidate;
      bestX = point.x;
    }
  }
  return best;
}
