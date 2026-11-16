// What to watch on the page, and what a delivery of measurements means.
//
// Three watched things cover every placement bug this kit has had: an element
// that resized (the popover anchored to it must move), an element that scrolled
// out of view (a floating panel over it must close or follow), and the page
// scrolling under a fixed layer. Which boxes answer those questions is a plan, and
// a plan is data: the adapter in `dom.ts` creates one ResizeObserver, one
// IntersectionObserver and one scroll listener from it instead of each component
// creating its own.
//
// The second half is the part components get wrong on their own: interpreting a
// delivery. An observer fires once on subscribe with the size it already has, a
// sub-pixel difference is not a resize, and a failed measurement is not a zero.
// Each of those turns into a visible bug if a component decides it inline — a
// popover that animates on open because it "resized", a layout loop that never
// settles, a panel placed at a 0×0 anchor — so the decision lives here.
//
// @experimental — the shape may change in any minor release; it becomes semver-stable
// when a component ships on it.

/** What an observer watches for: whether the box is still on screen, and whether
 * it changed size. */
export type ObserveRole = "trigger" | "content" | "container";

/**
 * One box a component needs watched. The key is the component's own name for the
 * box — a slot key, an element id — never an element, so the plan stays a value.
 * @experimental
 */
export interface ObserveRequest {
  readonly key: string;
  readonly role: ObserveRole;
}

/**
 * The three watches, already resolved from roles and de-duplicated.
 *
 * Resize and intersection are separate lists because they are separate observers
 * with separate callbacks: a resize delivery is a batch of sizes, an intersection
 * delivery is a threshold crossing, and merging them forces every caller to sort
 * out which kind of entry it got.
 * @experimental
 */
export interface ObservationPlan {
  /** Keys whose border box is measured. */
  readonly resize: readonly string[];
  /** Keys whose scroll position matters. */
  readonly scroll: readonly string[];
  /** Keys whose on-screen presence matters. */
  readonly intersection: readonly string[];
  /** The box a resize observer measures. Border box, because a popover is anchored
   * and sized on its border box; a content-box measurement is short by the padding
   * on one side and every offset computed from it is off by that much. */
  readonly box: "border-box";
}

/**
 * Turn the boxes a component cares about into the watches it needs.
 *
 * A trigger and its content are both watched for resize and intersection: the
 * content's size can exceed the room the trigger has, and either one leaving the
 * screen means the panel has to move or close. A scroll container is watched for
 * resize and scroll and deliberately not for intersection — an observer on the
 * container measures the container's own visibility, which the panel inside it
 * already learns from its own entry, and a container that scrolls its content out
 * of view is exactly the case IntersectionObserver reports as still intersecting.
 * @experimental
 */
export function observationPlan(requests: readonly ObserveRequest[]): ObservationPlan {
  const resize: string[] = [];
  const scroll: string[] = [];
  const intersection: string[] = [];
  const seenResize = new Set<string>();
  const seenScroll = new Set<string>();
  const seenIntersection = new Set<string>();
  for (const request of requests) {
    const { key } = request;
    // A key asked for by two roles is watched once per list: a trigger that is
    // also a container is one box, and observing it twice delivers two identical
    // entries whose order the browser does not promise.
    if (!seenResize.has(key)) {
      seenResize.add(key);
      resize.push(key);
    }
    if (request.role === "container") {
      if (!seenScroll.has(key)) {
        seenScroll.add(key);
        scroll.push(key);
      }
      continue;
    }
    if (!seenIntersection.has(key)) {
      seenIntersection.add(key);
      intersection.push(key);
    }
  }
  return { resize, scroll, intersection, box: "border-box" };
}

/** A measured border box. */
export interface BoxSize {
  readonly width: number;
  readonly height: number;
}

/**
 * One delivery, flattened to what the decision needs. The adapter reads a
 * `ResizeObserverEntry` and passes this, so the decision can be tested without an
 * observer.
 * @experimental
 */
export interface ResizeEntryLike {
  readonly key: string;
  readonly size: BoxSize;
}

/** What the decision remembers between deliveries. */
export type ResizeState = ReadonlyMap<string, BoxSize>;

/**
 * What one delivery changed.
 * @experimental
 */
export interface ResizeBatch {
  /** The sizes to remember for the next delivery. */
  readonly state: ResizeState;
  /** Keys that changed by more than the tolerance, in plan order. */
  readonly resized: readonly string[];
  /** True for the delivery an observer makes on subscribe: it reports what is
   * already there, and treating it as a resize makes every panel animate on open. */
  readonly baseline: boolean;
  /** Keys that were delivered but not used: not in the plan, or not measurable. */
  readonly ignored: readonly string[];
}

/** The sub-pixel difference below which two sizes are the same size. Half a CSS
 * pixel: a 1.5 device-pixel ratio rounds a border box to a fraction, and a
 * component that wrote the measured width back to its element would otherwise
 * resize itself again every frame. */
export const RESIZE_TOLERANCE = 0.5;

/** A size the page can be laid out at, or undefined when the measurement failed. */
function measured(size: BoxSize): BoxSize | undefined {
  if (!Number.isFinite(size.width) || !Number.isFinite(size.height)) {
    return undefined;
  }
  if (size.width < 0 || size.height < 0) {
    return undefined;
  }
  return { width: size.width, height: size.height };
}

/** A tolerance that can compare: a non-negative finite number of pixels. */
function toleranceOf(tolerance: number | undefined): number {
  return typeof tolerance === "number" && Number.isFinite(tolerance) && tolerance >= 0
    ? tolerance
    : RESIZE_TOLERANCE;
}

function differs(before: BoxSize | undefined, after: BoxSize, tolerance: number): boolean {
  if (before === undefined) {
    return false;
  }
  return (
    Math.abs(before.width - after.width) >= tolerance ||
    Math.abs(before.height - after.height) >= tolerance
  );
}

/**
 * Read one delivery of measurements against the sizes already known.
 *
 * Four decisions, each a bug a component would otherwise ship:
 *
 * - The first delivery is a baseline. An observer reports what it sees the moment
 *   it starts observing; without this, every popover resizes on open and every
 *   panel plays an entrance animation nobody asked for.
 * - A difference below the tolerance is not a resize. Fractional device pixels
 *   make a border box wobble by a third of a pixel between frames, and a
 *   component that acts on that wobbles with it.
 * - A failed measurement never overwrites a good one. A NaN or negative size with
 *   no previous value leaves the key absent — absence means "not measured yet",
 *   which a component already handles, while a 0×0 anchor is silently placed wrong.
 * - A key that is not in the plan is ignored rather than reported. The observer and
 *   the plan disagreeing is the caller's bug, and reporting it as a resize would
 *   make the component act on a box it never asked for.
 * @experimental
 */
export function applyResizeBatch(
  previous: ResizeState | undefined,
  entries: readonly ResizeEntryLike[],
  plan: ObservationPlan,
  options: { readonly tolerance?: number } = {},
): ResizeBatch {
  const tolerance = toleranceOf(options.tolerance);
  const watched = new Set(plan.resize);
  const ignored: string[] = [];
  const seenIgnored = new Set<string>();
  const measuredNow = new Map<string, BoxSize>();
  for (const entry of entries) {
    if (!watched.has(entry.key)) {
      if (!seenIgnored.has(entry.key)) {
        seenIgnored.add(entry.key);
        ignored.push(entry.key);
      }
      continue;
    }
    const size = measured(entry.size);
    if (size === undefined) {
      if (!seenIgnored.has(entry.key)) {
        seenIgnored.add(entry.key);
        ignored.push(entry.key);
      }
      continue;
    }
    // A key delivered twice in one batch keeps the later measurement: the later
    // entry is the one taken after whatever reflow produced the first.
    measuredNow.set(entry.key, size);
  }
  const state = new Map(previous ?? []);
  for (const [key, size] of measuredNow) {
    state.set(key, size);
  }
  const resized: string[] = [];
  if (previous !== undefined) {
    for (const key of plan.resize) {
      const now = measuredNow.get(key);
      if (now !== undefined && differs(previous.get(key), now, tolerance)) {
        resized.push(key);
      }
    }
  }
  return {
    state,
    resized,
    baseline: previous === undefined,
    ignored,
  };
}

/**
 * A scroll box, as measured. `scrollHeight` is the content, `clientHeight` the
 * visible part, `scrollTop` how far it has been scrolled.
 * @experimental
 */
export interface ScrollBox {
  readonly scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
  readonly scrollLeft: number;
  readonly scrollWidth: number;
  readonly clientWidth: number;
}

/**
 * Where a scroll box is, in the four questions a component asks.
 * @experimental
 */
export interface ScrollEdges {
  readonly atTop: boolean;
  readonly atBottom: boolean;
  readonly atStart: boolean;
  readonly atEnd: boolean;
  readonly scrollsVertically: boolean;
  readonly scrollsHorizontally: boolean;
}

/** The default tolerance in pixels for a scroll edge. One, not zero: fractional
 * device pixels leave `scrollTop + clientHeight` a fraction short of
 * `scrollHeight` at the end, and a "scroll to load more" that never fires is
 * indistinguishable from a broken one. */
export const SCROLL_TOLERANCE = 1;

function amountOf(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function positionOf(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/**
 * Read a scroll box's edges.
 *
 * "At the bottom" is true when the content fits, not only when the scroll offset
 * reached the end: a list shorter than its frame is at its bottom with nothing to
 * scroll, and the component that hides its own shadow/border unless the content
 * overflows must say so. A negative `scrollTop` is Safari's rubber band
 * overshooting, which is the top of the list, not a position above it.
 * @experimental
 */
export function scrollEdges(box: ScrollBox, tolerance = SCROLL_TOLERANCE): ScrollEdges {
  const slack = toleranceOf(tolerance);
  const top = positionOf(box.scrollTop);
  const height = amountOf(box.scrollHeight);
  const seenHeight = amountOf(box.clientHeight);
  const left = positionOf(box.scrollLeft);
  const width = amountOf(box.scrollWidth);
  const seenWidth = amountOf(box.clientWidth);
  return {
    atTop: top <= slack,
    atBottom: height - top - seenHeight <= slack,
    atStart: left <= slack,
    atEnd: width - left - seenWidth <= slack,
    scrollsVertically: height - seenHeight > slack,
    scrollsHorizontally: width - seenWidth > slack,
  };
}
