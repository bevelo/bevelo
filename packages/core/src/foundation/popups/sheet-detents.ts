// Where a sheet can come to rest, as the extents a release decision compares.
//
// A detent is written the way a product talks about a sheet — "half the screen",
// "the content's own height", "a 320px panel" — and resolves to one number: the
// extent, in px, measured from the edge the sheet is attached to. The resolver
// stays direction-free on purpose. A bottom sheet and a left sheet both rest at
// 400; which pointer coordinate produces the travel that moves them is
// `sheet-drag`'s business, and a second resolver per axis is how the two start
// rounding a half-screen differently.
//
// Three rules make the numbers a caller can rely on, and each replaces a
// decision a component currently makes for itself:
//
// 1. A detent cannot be larger than the sheet. A "100%" detent on a sheet whose
//    measured content is 380px asks for 800px of sheet that does not exist, and
//    every release after it settles somewhere the finger never reached. The
//    content's own size is the cap, which is also why `"content"` is a detent
//    rather than a px value the host measures and passes on every resize.
// 2. Two detents within a pixel are one place. `"content"` on a short screen is
//    the same height as `1`, and a dead resting place is worse than a merged
//    one: a release could settle on it with no visible movement, and a host
//    listening for the resting detent would hear about a place the sheet never
//    left. The later writer names the merged entry, because the last value a
//    host wrote is the one it means.
// 3. Zero and below are not detents. 0 is closed, which the release decision
//    owns, and a negative extent is a sheet drawn off its own edge. Both are
//    dropped rather than clamped, so a host cannot accidentally make "closed" a
//    place a sheet can rest, where a snap-back would look like a dismissal.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

/**
 * A place a sheet can rest.
 *
 * A number up to 1 is a fraction of the space along the sheet's axis, a number
 * above 1 is px, and `"content"` is the sheet's own measured size. Fractions are
 * the unit that survives a rotation and a keyboard change; px is the unit a
 * designer writes for a fixed panel; content is the unit a sheet that fits its
 * list needs. The reference kit also accepts `"…rem"`, `"…px"` and `"…%"`
 * strings; those are three spellings of numbers this resolver already takes, and
 * a string parser is a second place for a typo to become a snap point.
 */
export type SheetDetent = number | "content";

/** The two measurements a detent resolves against. */
export interface DetentContext {
  /**
   * The space along the sheet's axis: the viewport, less the keyboard and any
   * inset the host keeps for itself. It is what a fraction is a fraction of.
   */
  readonly container: number;
  /** The sheet's own measured size along that axis: the largest place it has. */
  readonly content: number;
}

/** A detent as one number, plus the value it was written as. */
export interface ResolvedDetent {
  /** The detent as a string, which is what a host writes into an attribute. */
  readonly id: string;
  /** The detent as it was written, which is what a callback reports back. */
  readonly value: SheetDetent;
  /** px from the attached edge, ascending across a resolved list. */
  readonly extent: number;
}

/**
 * How close two detents have to be to count as one place, in px.
 *
 * A pixel, not half a pixel: two sub-point extents are the same place to a
 * person, and the rounding below keeps a list from ever being a list of places
 * a finger cannot tell apart.
 */
export const DETENT_MERGE_DISTANCE = 1;

/**
 * Resolves detents to the places a release can settle on, ascending.
 *
 * The result is a copy: the caller's array is never mutated or sorted in place,
 * because a component that re-renders with its own literal list would otherwise
 * find it reordered between calls.
 */
export function resolveDetents(
  detents: readonly SheetDetent[],
  context: DetentContext,
): readonly ResolvedDetent[] {
  const measured: { index: number; value: SheetDetent; extent: number }[] = [];
  for (let index = 0; index < detents.length; index += 1) {
    const value = detents[index];
    if (value === undefined) {
      continue;
    }
    // The cap comes before the validity check on purpose: an infinite detent is
    // "as tall as the sheet", which rule 1 answers, while a NaN one — an
    // unmeasured container, a typo — has no answer and is dropped.
    const extent = Math.min(extentOf(value, context), context.content);
    if (!Number.isFinite(extent) || extent <= 0) {
      continue;
    }
    measured.push({ index, value, extent });
  }
  measured.sort((first, second) => first.extent - second.extent || first.index - second.index);

  const resolved: { id: string; value: SheetDetent; extent: number; index: number }[] = [];
  for (const point of measured) {
    const previous = resolved[resolved.length - 1];
    const id = String(point.value);
    if (previous !== undefined && point.extent - previous.extent < DETENT_MERGE_DISTANCE) {
      if (point.index > previous.index) {
        previous.id = id;
        previous.value = point.value;
        previous.index = point.index;
      }
      previous.extent = Math.max(previous.extent, point.extent);
      continue;
    }
    resolved.push({
      id,
      value: point.value,
      extent: Math.round(point.extent * 100) / 100,
      index: point.index,
    });
  }
  return resolved.map(({ index, ...entry }) => entry);
}

/** The extent one detent names, before the cap. */
function extentOf(detent: SheetDetent, context: DetentContext): number {
  if (detent === "content") {
    return context.content;
  }
  // Up to 1 is a fraction, above it is px. The boundary at 1 is deliberate: a
  // "1px" detent is not a place anyone means, and treating 1 as 100% is what
  // makes the common `[0.5, 1]` pair read as half and full.
  return detent <= 1 ? detent * context.container : detent;
}

/**
 * The index of the detent an extent is nearest to, or -1 when there is none.
 *
 * A tie goes to the smaller extent, so a release exactly between two places
 * finishes the movement the finger was making rather than opening the sheet back
 * up past it. The alternative — rounding away from zero — makes a half-open
 * sheet snap open on a release that was aiming down.
 */
export function detentIndexAt(detents: readonly ResolvedDetent[], extent: number): number {
  if (!Number.isFinite(extent)) {
    // A pointer position that is not a number is nearest to nothing. Answering
    // -1 keeps the caller from settling a sheet on a place it guessed at.
    return -1;
  }
  let found = -1;
  let nearest = Number.POSITIVE_INFINITY;
  for (let index = 0; index < detents.length; index += 1) {
    const detent = detents[index];
    if (detent === undefined) {
      continue;
    }
    const distance = Math.abs(detent.extent - extent);
    if (distance < nearest) {
      found = index;
      nearest = distance;
    }
  }
  return found;
}

/** The lowest place a sheet can rest, in px, or 0 when there is none. */
export function smallestDetent(detents: readonly ResolvedDetent[]): number {
  return detents[0]?.extent ?? 0;
}

/**
 * The highest place a sheet can rest, in px, or 0 when there is none.
 *
 * A host compares this with the live extent to answer "how far can the sheet
 * still grow", which is the one number `sheet-scroll` cannot work out for
 * itself: the sheet's own limit belongs to the detents, the scroll area's to the
 * body.
 */
export function largestDetent(detents: readonly ResolvedDetent[]): number {
  return detents[detents.length - 1]?.extent ?? 0;
}
