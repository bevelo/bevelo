// The snap points of a drawer in sheet mode, as pure arithmetic.
//
// A snap point names a place the panel can rest. It is resolved against two
// measurements, the space along the drawer's axis and the panel's own size, to
// one extent in px measured from the attached edge. Everything below takes
// numbers in and gives numbers out: the engine owns the DOM, the clock and the
// springs.
//
// Three rules:
//
// 1. A point is never larger than the panel. `"content"` is the panel's size,
//    and a fraction or px value above it is capped there.
// 2. Points within a pixel of each other are one place, and the later one in the
//    list names it.
// 3. Zero and below are not places. Closed is an extent below zero, owned by the
//    release decision.
//
// Units: up to 1 is a fraction of the container, above 1 is px, `"<n>px"` is px,
// `"<n>%"` is a percentage of the container and `"<n>rem"` is `n` times the root
// font size. The rem base is a fixed 16px, so the answer does not depend on a
// document read.
//
// Internal module: not a public subpath.

import { DETENT_MERGE_DISTANCE } from "./sheet-detents";
import { FLICK_VELOCITY } from "./sheet-dismiss";
import { SHEET_PROJECTION_RATE } from "./sheet-drag";
import type { SheetDirection } from "./sheet-drag";

/** A place a drawer can rest, as the host writes it. */
export type SnapPoint = number | "content" | `${number}px` | `${number}rem` | `${number}%`;

/** The two measurements a snap point resolves against. */
export interface SnapContext {
  /** The space along the drawer's axis, px. */
  readonly container: number;
  /** The panel's own size along that axis, px. */
  readonly content: number;
}

/** A resolved place: its id for attributes, and its extent in px from the edge. */
export interface ResolvedSnapPoint {
  /** The point as the host wrote it, as a string. */
  readonly id: string;
  /** The point as the host wrote it. */
  readonly value: SnapPoint;
  /** px from the attached edge, ascending across a resolved list. */
  readonly extent: number;
}

/** The root font size a rem point is measured with. */
export const SNAP_REM_BASE = 16;

/**
 * The extent of a closed panel, px from the attached edge.
 *
 * Negative, so the panel is drawn off its edge far enough that no shadow shows.
 * Bottom and top panels carry a taller shadow than side panels.
 */
export function closedExtent(side: SheetDirection): number {
  return side === "bottom" || side === "top" ? -120 : -32;
}

/** The extent a snap point names, before the cap. NaN when it names nothing. */
export function snapExtent(point: SnapPoint, context: SnapContext): number {
  if (point === "content") {
    return context.content;
  }
  if (typeof point === "number") {
    return point <= 1 ? point * context.container : point;
  }
  const match = /^(-?\d+(?:\.\d+)?)(px|rem|%)$/.exec(point);
  if (match === null) {
    return Number.NaN;
  }
  const amount = Number(match[1]);
  const unit = match[2];
  if (unit === "px") {
    return amount;
  }
  if (unit === "rem") {
    return amount * SNAP_REM_BASE;
  }
  return (amount / 100) * context.container;
}

/**
 * Resolves the points to the places a release can settle on, ascending.
 *
 * The caller's list is never mutated. A point that names nothing, or a place of
 * zero or less, is dropped.
 */
export function resolveSnapPoints(
  points: readonly SnapPoint[],
  context: SnapContext,
): readonly ResolvedSnapPoint[] {
  const measured: { index: number; value: SnapPoint; extent: number }[] = [];
  points.forEach((value, index) => {
    const raw = snapExtent(value, context);
    const extent = Math.min(raw, context.content);
    if (!Number.isFinite(extent) || extent <= 0) {
      return;
    }
    measured.push({ index, value, extent });
  });
  measured.sort((a, b) => a.extent - b.extent || a.index - b.index);

  const resolved: { index: number; value: SnapPoint; extent: number }[] = [];
  for (const point of measured) {
    const previous = resolved[resolved.length - 1];
    if (previous !== undefined && point.extent - previous.extent < DETENT_MERGE_DISTANCE) {
      // The later writer names the merged place, as the sheet's detents do.
      if (point.index > previous.index) {
        previous.value = point.value;
        previous.index = point.index;
      }
      previous.extent = Math.max(previous.extent, point.extent);
      continue;
    }
    resolved.push({ ...point });
  }
  return resolved.map((entry) => ({
    id: String(entry.value),
    value: entry.value,
    extent: Math.round(entry.extent * 100) / 100,
  }));
}

/** The index of the place nearest to `extent`; a tie goes to the smaller place. -1 when there are none. */
export function nearestSnapIndex(points: readonly ResolvedSnapPoint[], extent: number): number {
  if (!Number.isFinite(extent) || points.length === 0) {
    return -1;
  }
  let found = -1;
  let nearest = Number.POSITIVE_INFINITY;
  points.forEach((point, index) => {
    const distance = Math.abs(point.extent - extent);
    if (distance < nearest) {
      found = index;
      nearest = distance;
    }
  });
  return found;
}

/** The index of the place a host named, by id, or -1. */
export function snapIndexOf(points: readonly ResolvedSnapPoint[], id: string): number {
  return points.findIndex((point) => point.id === id);
}

/**
 * The place a handle press or an arrow key moves to.
 *
 * `direction` is +1 toward larger extents and -1 toward smaller. A press wraps
 * (the last place goes back to the first); a step does not.
 */
export function stepSnapIndex(
  count: number,
  current: number,
  direction: 1 | -1,
  wrap: boolean,
): number {
  if (count === 0) {
    return -1;
  }
  const from = current < 0 ? (direction === 1 ? -1 : count) : current;
  const next = from + direction;
  if (next >= 0 && next < count) {
    return next;
  }
  if (!wrap) {
    return from >= 0 && from < count ? from : 0;
  }
  return direction === 1 ? 0 : count - 1;
}

/**
 * How far a fling would travel, px, on the momentum curve.
 *
 * The same rate the sheet's projection uses, so a sheet and a drawer answer a
 * flick with the same distance.
 */
export function projectFling(velocity: number): number {
  return (velocity * SHEET_PROJECTION_RATE) / (1 - SHEET_PROJECTION_RATE);
}

/** What the engine knows about a release. */
export interface DrawerReleaseInput {
  /** The resolved places, ascending and not empty. */
  readonly points: readonly ResolvedSnapPoint[];
  /** Where the panel is at release, px from the edge. */
  readonly extent: number;
  /** Release velocity, px/ms, positive toward closing. */
  readonly velocity: number;
  /** Whether a dismissal is allowed. */
  readonly dismissible: boolean;
  /** An explicit threshold, px below the smallest place, that dismisses a slow release. */
  readonly dismissThreshold?: number | undefined;
}

/**
 * What letting go does. `close` dismisses. `settle` rests on a place; `refused`
 * is set when the release asked to close a drawer that may not be closed, so
 * the engine reports the attempt and springs back.
 */
export type DrawerRelease =
  | { readonly action: "close" }
  | { readonly action: "settle"; readonly index: number; readonly refused: boolean };

/**
 * The place a release lands on, or the close it asks for.
 *
 * - Faster than 0.5 px/ms the momentum decides: the place nearest to where the
 *   fling would stop wins, and always at least one place in the fling's
 *   direction. A closing fling may close, when that place is closed.
 * - Slower, the nearest of closed and the places wins. With an explicit
 *   `dismissThreshold`, travel that far below the smallest place closes it
 *   regardless of speed.
 * - Closing is "closed" in the answer only when the drawer may be dismissed.
 *   Otherwise the answer is the place a refused close springs back to, and
 *   `refused` says a dismissal was asked for.
 */
export function decideDrawerRelease(input: DrawerReleaseInput): DrawerRelease {
  const { points, extent, velocity, dismissible } = input;
  const smallest = points[0]?.extent ?? 0;
  const largestIndex = points.length - 1;
  const closing = (): DrawerRelease =>
    dismissible
      ? { action: "close" }
      : { action: "settle", index: nearestSnapIndex(points, extent), refused: true };

  if (velocity > FLICK_VELOCITY) {
    const projected = extent - projectFling(velocity);
    const lower: { index: number; target: number }[] = [];
    points.forEach((point, index) => {
      if (point.extent < extent - 0.5) {
        lower.push({ index, target: point.extent });
      }
    });
    if (lower.length === 0) {
      return closing();
    }
    if (dismissible) {
      // Closed is the target a fling below the smallest place reaches.
      const toClosed = Math.abs(projected - 0);
      const toNearestLower = lower.reduce((best, candidate) =>
        Math.abs(projected - candidate.target) < Math.abs(projected - best.target) ? candidate : best,
      );
      if (toClosed < Math.abs(projected - toNearestLower.target)) {
        return { action: "close" };
      }
      return { action: "settle", index: toNearestLower.index, refused: false };
    }
    const best = lower.reduce((chosen, candidate) =>
      Math.abs(projected - candidate.target) < Math.abs(projected - chosen.target) ? candidate : chosen,
    );
    return { action: "settle", index: best.index, refused: false };
  }

  if (velocity < -FLICK_VELOCITY) {
    const projected = extent + projectFling(-velocity);
    const upper: { index: number; target: number }[] = [];
    points.forEach((point, index) => {
      if (point.extent > extent + 0.5) {
        upper.push({ index, target: point.extent });
      }
    });
    if (upper.length === 0) {
      return { action: "settle", index: largestIndex, refused: false };
    }
    const best = upper.reduce((chosen, candidate) =>
      Math.abs(projected - candidate.target) < Math.abs(projected - chosen.target) ? candidate : chosen,
    );
    return { action: "settle", index: best.index, refused: false };
  }

  const threshold = input.dismissThreshold;
  if (threshold !== undefined && smallest - extent >= threshold && Number.isFinite(threshold)) {
    return closing();
  }
  const nearest = nearestSnapIndex(points, extent);
  if (!dismissible && extent < smallest - 0.5) {
    // Dragged past the smallest place toward closing, which may not close: a
    // refused dismissal, sprung back to the nearest place.
    return { action: "settle", index: nearest, refused: true };
  }
  const nearestDistance = nearest < 0 ? Number.POSITIVE_INFINITY : Math.abs(points[nearest]!.extent - extent);
  if (extent < nearestDistance) {
    // Closed (0) is nearer than any place.
    return closing();
  }
  return { action: "settle", index: nearest, refused: false };
}

/**
 * The spring a settle runs on, as the motion solver takes it. Response is 0.34s
 * and the damping ratio 1, so a settle does not overshoot; a fast release lowers
 * the ratio to 0.88. Reduced motion settles in 0.2s with no overshoot.
 */
export function drawerSpring(options: { readonly fast?: boolean; readonly reduced?: boolean } = {}): {
  readonly stiffness: number;
  readonly damping: number;
} {
  // Reduced motion settles without overshoot and in a fifth of the time.
  const response = options.reduced ? 0.2 : 0.34;
  const ratio = options.reduced ? 1 : options.fast ? 0.88 : 1;
  const omega = (2 * Math.PI) / response;
  return { stiffness: omega * omega, damping: 2 * ratio * omega };
}
