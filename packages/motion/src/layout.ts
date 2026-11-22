// Layout animation (FLIP) for elements whose layout changed.
//
// The First/Last/Invert/Play recipe in one place: measure where the element was,
// let the caller change the layout, measure where it is now, then write the
// transform that makes it look like it never moved and animate that transform
// away. Nothing animates layout properties, so the browser composites the whole
// motion instead of laying out and painting every frame.
//
// The module is split the way the rest of the package is: the maths
// (flipTransform) and the snapshots are plain data, and only the binding
// (measure/applyTransform/layoutAnimation) touches an element. The clock is still
// an input — a caller that owns one injects it as a Driver, and the default is a
// real scheduler plus the OS reduced-motion preference so a component can call
// this without wiring the clock itself.
//
// Rejected alternatives:
// - A CSS transition plus transitionend: this package's presence module rejects
//   waiting on that event for good reasons (cancelled transitions, hidden
//   elements and background tabs never fire it), and an Easing here is a
//   function, not a CSS timing string. Driving the transform per frame on the
//   injected clock keeps the flip deterministic and cancellable.
// - Deferring the invert to the next frame so the new layout paints first: that
//   is precisely the one frame of "jump" FLIP exists to hide, so the inverted
//   transform is written synchronously, in the same task as the measurement.
// - Reading `element.offsetWidth` to force a style flush between the two writes:
//   with a per-frame transform there is no second write to separate, and a forced
//   reflow here would be a hidden synchronous layout.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

import { animate, type Animation, type Driver } from "./animate";
import { createScheduler } from "./clock";
import { easeOutCubic, type Easing } from "./easing";

/** Default flip duration when the caller supplies none, matching animate's default. */
const DEFAULT_DURATION_MS = 300;

/**
 * The transform origin the FLIP maths assumes. With the origin at the top-left,
 * `translate` and `scale` compose exactly as the pure deltas say; the default
 * centre origin would shift the scaled element away from its measured corner.
 */
const FLIP_ORIGIN = "0 0";

/** An element's box in viewport coordinates, as getBoundingClientRect reports it. */
export interface LayoutRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** One measurement of an element. Plain data: a snapshot never reads the DOM again. */
export interface LayoutSnapshot {
  readonly rect: LayoutRect;
}

/**
 * The difference between two snapshots as a compositor transform.
 *
 * `translate` moves the element's top-left corner and `scale` changes its size
 * around that corner; both are expressed in the coordinate space of the *from*
 * element and assume the top-left transform origin.
 */
export interface LayoutTransform {
  readonly translateX: number;
  readonly translateY: number;
  readonly scaleX: number;
  readonly scaleY: number;
}

/**
 * The part of an element this module needs. Structural rather than `HTMLElement`
 * so a test can supply a plain object and a real element satisfies it unchanged.
 */
export interface LayoutElement {
  getBoundingClientRect(): LayoutRect;
  readonly style: { transform: string; transformOrigin?: string };
}

/** Clock, reduced-motion policy and the shape of the flip. Durations are milliseconds. */
export interface LayoutOptions {
  /**
   * Clock and the user's reduced-motion preference. Optional so the documented
   * `{ durationMs, easing }` call works: without one, the binding uses a real
   * scheduler and `prefers-reduced-motion`. A component that already owns a
   * clock (or a test) injects its own, which is what makes the flip deterministic.
   */
  readonly driver?: Driver;
  /** How long the flip takes. Defaults to 300. */
  readonly durationMs?: number;
  /** Curve for the flip. Defaults to a cubic ease-out ("settle into place"). */
  readonly easing?: Easing;
}

/** What the browser reports as the reduced-motion preference, where it exists. */
function prefersReducedMotion(): boolean {
  const media = (
    globalThis as {
      matchMedia?: (query: string) => { matches: boolean };
    }
  ).matchMedia;
  return typeof media === "function" && media("(prefers-reduced-motion: reduce)").matches;
}

/** The driver used when the caller did not inject one. */
function resolveDriver(driver: Driver | undefined): Driver {
  return driver ?? { scheduler: createScheduler(), reducedMotion: prefersReducedMotion };
}

function requireSnapshot(role: "from" | "to", snapshot: LayoutSnapshot): LayoutRect {
  const { rect } = snapshot;
  for (const key of ["x", "y", "width", "height"] as const) {
    if (!Number.isFinite(rect[key])) {
      throw new RangeError(
        `layout ${role} rect.${key} must be finite, received ${rect[key]}`,
      );
    }
  }
  return rect;
}

function resolveDuration(value: number | undefined): number {
  const durationMs = value ?? DEFAULT_DURATION_MS;
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    throw new RangeError(
      `layout animation durationMs must be a finite number >= 0, received ${durationMs}`,
    );
  }
  return durationMs;
}

/** Rounds away interpolation noise so the inline style stays readable. */
function formatNumber(value: number): string {
  return `${Math.round(value * 1e5) / 1e5}`;
}

function transformCss(transform: LayoutTransform): string {
  return `translate(${formatNumber(transform.translateX)}px, ${formatNumber(
    transform.translateY,
  )}px) scale(${formatNumber(transform.scaleX)}, ${formatNumber(transform.scaleY)})`;
}

/**
 * Reads an element's box.
 *
 * The rect is copied, not kept live: a DOMRect is re-read on property access in
 * some engines, and a snapshot that changes underneath the caller would make the
 * before/after pair meaningless.
 */
export function measure(element: LayoutElement): LayoutSnapshot {
  const rect = element.getBoundingClientRect();
  return { rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } };
}

/**
 * The compositor transform that maps `from` onto `to`: a move becomes a
 * translation, a resize becomes a scale about the top-left corner.
 *
 * A zero-width or zero-height source cannot be scaled (any factor would be
 * infinity), so that axis reports scale 1: the element simply appears at its
 * target size instead of growing from nothing.
 *
 * Throws a RangeError for non-finite snapshots — a plausible-looking transform
 * built from NaN is worse than a loud failure.
 */
export function flipTransform(from: LayoutSnapshot, to: LayoutSnapshot): LayoutTransform {
  const source = requireSnapshot("from", from);
  const target = requireSnapshot("to", to);
  return {
    translateX: target.x - source.x,
    translateY: target.y - source.y,
    scaleX: source.width === 0 ? 1 : target.width / source.width,
    scaleY: source.height === 0 ? 1 : target.height / source.height,
  };
}

function isIdentity(transform: LayoutTransform): boolean {
  return (
    transform.translateX === 0 &&
    transform.translateY === 0 &&
    transform.scaleX === 1 &&
    transform.scaleY === 1
  );
}

/**
 * The currently running flip for an element, so a second flip supersedes the first
 * instead of leaving two animations writing the same inline style. A WeakMap
 * rather than a Map: the entry dies with the element.
 */
const running = new WeakMap<LayoutElement, () => void>();

/** Stops a flip in progress, restoring the element's inline style. */
function cancelTransform(element: LayoutElement): void {
  const cancel = running.get(element);
  if (cancel) cancel();
}

/**
 * Starts the Play step and returns when it finishes. The public applyTransform
 * ignores the promise; layoutAnimation needs it to resolve after the motion.
 */
function startTransform(
  element: LayoutElement,
  from: LayoutSnapshot,
  to: LayoutSnapshot,
  driver: Driver,
  durationMs: number,
  easing: Easing,
): Promise<void> {
  // A new flip owns the element from this point; the old one must not write again.
  cancelTransform(element);

  // The element currently sits at `to`, so what makes it look like `from` is the
  // inverse difference — flipTransform in the other direction, which also applies
  // the zero-size guard to the snapshot the element is at now.
  const inverse = flipTransform(to, from);
  if (isIdentity(inverse)) return Promise.resolve();
  if (driver.reducedMotion()) return Promise.resolve();
  if (durationMs === 0) return Promise.resolve();

  const previousOrigin = element.style.transformOrigin;

  // Invert synchronously: the browser paints the old position, never the jumped
  // one. The Play step then interpolates every channel back to identity.
  element.style.transformOrigin = FLIP_ORIGIN;
  element.style.transform = transformCss(inverse);

  let motion: Animation | null = null;
  let finished = false;

  const clear = (): void => {
    if (finished) return;
    finished = true;
    if (running.get(element) === cancel) running.delete(element);
    element.style.transform = "";
    element.style.transformOrigin = previousOrigin ?? "";
  };

  const cancel = (): void => {
    motion?.stop();
    motion = null;
    clear();
  };

  const next = animate({
    from: 0,
    to: 1,
    easing,
    durationMs,
    driver,
    onUpdate: (value) => {
      // The travel is 0..1: this motion's endpoints are the numbers 0 and 1.
      if (typeof value !== "number") return;
      const progress = value;
      // Interpolate each channel towards its identity value; animate has already
      // applied the easing to `progress`.
      const remaining = 1 - progress;
      element.style.transform = transformCss({
        translateX: inverse.translateX * remaining,
        translateY: inverse.translateY * remaining,
        scaleX: 1 + (inverse.scaleX - 1) * remaining,
        scaleY: 1 + (inverse.scaleY - 1) * remaining,
      });
    },
    onComplete: clear,
  });
  // durationMs > 0 and reduced motion was handled above, so animate cannot have
  // completed synchronously; the guard keeps the map honest if that ever changes.
  motion = next.done ? null : next;
  if (motion) running.set(element, cancel);
  return next.finished;
}

/**
 * The FLIP step for one element: writes the transform that undoes the difference
 * between the two measurements, then animates it back to none.
 *
 * Returns void because a caller that does not care about completion (a component
 * that just re-renders) should not have to hold a promise. layoutAnimation is the
 * variant that waits. Calling it again for the same element before the motion
 * ends cancels the previous flip and starts from the new snapshots.
 */
export function applyTransform(
  element: LayoutElement,
  from: LayoutSnapshot,
  to: LayoutSnapshot,
  options: LayoutOptions = {},
): void {
  void startTransform(
    element,
    from,
    to,
    resolveDriver(options.driver),
    resolveDuration(options.durationMs),
    options.easing ?? easeOutCubic,
  );
}

/**
 * Runs a layout change and animates every listed element from its old position to
 * its new one.
 *
 * `run` is called between the two measurements and is expected to change the DOM
 * synchronously — that is the whole contract. All "before" rects are read before
 * anything is written, so a transform on one element can never distort the
 * measurement of another.
 *
 * Resolves when every motion has finished. Under reduced motion the callback still
 * runs (the layout must change) but no transform is written and the promise
 * resolves at once.
 */
export function layoutAnimation(
  elements: readonly LayoutElement[],
  run: () => void,
  options: LayoutOptions = {},
): Promise<void> {
  // Validate before running the callback: a bad duration must not leave the host's
  // layout changed for an animation that cannot run.
  const durationMs = resolveDuration(options.durationMs);
  const driver = resolveDriver(options.driver);
  const easing = options.easing ?? easeOutCubic;

  // Stop any flip still running on these elements *before* measuring. An inline
  // transform is included in getBoundingClientRect, so measuring an element
  // mid-flip would snapshot a box that is not its layout box and the next
  // inversion would fight the previous one.
  for (const element of elements) cancelTransform(element);

  if (driver.reducedMotion()) {
    run();
    return Promise.resolve();
  }

  const before = elements.map((element) => measure(element));
  run();
  const after = elements.map((element) => measure(element));

  const motions: Array<Promise<void>> = [];
  for (let index = 0; index < elements.length; index += 1) {
    const element = elements[index];
    const from = before[index];
    const to = after[index];
    if (!element || !from || !to) continue;
    motions.push(startTransform(element, from, to, driver, durationMs, easing));
  }
  return Promise.all(motions).then(() => undefined);
}
