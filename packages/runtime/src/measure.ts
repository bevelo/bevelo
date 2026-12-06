// One rect cache per document: measure once, invalidate on scroll, resize or an
// explicit call, and measure the *layout* box so an element mid-animation is not
// measured through its own transform.
//
// Three decisions shape this file.
//
// A rect is copied. getBoundingClientRect returns a live, mutable DOMRect, and a
// caller that keeps it would watch it change under them as the page scrolls. Every
// function here hands out a plain object, and the cache hands out a frozen one
// because the same object goes to every caller.
//
// The transform is undone by hand. A layout animation compares layout boxes, so an
// element that is being animated must not be measured through the animation it is
// running. Only translate and scale can be undone from the paint box; a rotation or
// a skew mixes the axes, so the painted box stands in and canMeasureLayout says the
// measurement is approximate.
//
// A measurement never throws. A rotated icon in a list, or an exit animation on its
// way to scale 0, is a normal frame; throwing there would turn a documented
// approximation into a page-level failure. Rejected alternative: throw a TypeError
// for an un-invertible transform, which reads as first-class in a test and as a
// crash in a component.
//
// @stable — follows semver.

import type { MeasureOptions, Rect, RectCache } from "./types";

const NOOP = (): void => { };

/** Measured once per element until invalidated; the two boxes are different measurements. */
const LAYOUT_OPTIONS: MeasureOptions = { ignoreTransform: true };

const TRANSFORM_MATRIX = /^matrix(3d)?\(([^)]*)\)$/;

/** Where a, b, c, d, e, f sit in a serialised `matrix()` and in a `matrix3d()`. */
const MATRIX_2D_SLOTS: readonly number[] = [0, 1, 2, 3, 4, 5];
const MATRIX_3D_SLOTS: readonly number[] = [0, 1, 4, 5, 12, 13];

/** The components of a 3d transform that must be 0, then 1, for the matrix to be a 2d one. */
const FLAT_3D_ZEROS: readonly number[] = [2, 3, 6, 7, 8, 9, 11, 14];
const FLAT_3D_ONES: readonly number[] = [10, 15];

/** The scale and translate of a transform that only scales and translates. */
interface ScaleTranslate {
  readonly a: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}

/**
 * The element's computed style, read from the element's own view rather than the global
 * one: an element can belong to another document (an iframe, a parsed fragment) and must
 * be measured by that document's styles.
 */
function computedStyleOf(element: Element): CSSStyleDeclaration | null {
  return (element.ownerDocument.defaultView ?? globalThis).getComputedStyle?.(element) ?? null;
}

/**
 * The element's computed transform, or `none`. A DOM double (a test stub, a very old
 * engine) may not carry the property at all; treating that as no transform keeps a
 * measurement from failing for a reason that has nothing to do with the element. jsdom's
 * CSSOM does not resolve the initial value, so a real "no transform" can arrive as an
 * empty string rather than "none"; both mean identity.
 */
function computedTransform(style: CSSStyleDeclaration | null): string {
  const transform: unknown = style?.transform;
  return typeof transform === "string" && transform.trim() !== "" ? transform.trim() : "none";
}

/**
 * The scale and translate a computed transform string holds, or null when the layout box
 * cannot be recovered from the painted one.
 *
 * translate(), scale() and rotate() all serialise to a matrix, so anything else is a form
 * this module does not know how to invert. A 3d matrix is read only when it collapses to a
 * 2d one, because `transform: translateZ(0)` serialises to one and is the common
 * compositing hint. Dropped: a rotation or a skew (the axes are mixed, so there is nothing
 * exact to divide by), a zero scale (dividing by it reports an infinite box) and a
 * negative one (a mirrored box maps its painted left edge to its layout right edge, so the
 * origin-relative inversion would need the other corner — better to report unmeasurable
 * than a plausible wrong box).
 */
function invertibleMatrix(transform: string): ScaleTranslate | null {
  const match = TRANSFORM_MATRIX.exec(transform);
  if (match === null) return null;
  const values = (match[2] ?? "").split(",").map((part) => Number.parseFloat(part));
  const flat3d = match[1] !== undefined;
  if (values.length !== (flat3d ? 16 : 6)) return null;
  if (flat3d && (FLAT_3D_ZEROS.some((i) => values[i] !== 0) || FLAT_3D_ONES.some((i) => values[i] !== 1))) return null;
  const [a = NaN, b, c, d = NaN, e = NaN, f = NaN] = (flat3d ? MATRIX_3D_SLOTS : MATRIX_2D_SLOTS).map((i) => values[i]!);
  if (b !== 0 || c !== 0 || !(a > 0 && d > 0) || !Number.isFinite(a + d + e + f)) return null;
  return { a, d, e, f };
}

/**
 * One keyword or length of a transform-origin, in pixels, against the layout size.
 *
 * A percentage origin resolves against the element's *layout* size, which is the size
 * being recovered — so it is resolved after dividing the painted size by the scale. A
 * missing token is the CSS initial value, the centre, not top-left: the top-left
 * assumption is exactly the bug this exists to avoid.
 */
function originPixels(token: string | undefined, layoutSize: number): number {
  const text = (token ?? "50%").toLowerCase();
  const keyword = ["left", "top", "center", "right", "bottom"].indexOf(text);
  if (keyword >= 0) return [0, 0, 0.5, 1, 1][keyword]! * layoutSize;
  const numeric = Number.parseFloat(text);
  // px, and any other absolute unit the browser resolved into px.
  if (!Number.isFinite(numeric)) return layoutSize / 2;
  return text.endsWith("%") ? (numeric / 100) * layoutSize : numeric;
}

/** The element's layout box, or null when its own transform cannot be undone. */
function layoutBoxOf(element: Element, rect: Rect): Rect | null {
  const style = computedStyleOf(element);
  const transform = computedTransform(style);
  if (transform === "none") return rect;
  const matrix = invertibleMatrix(transform);
  if (matrix === null) return null;
  const { a: scaleX, d: scaleY } = matrix;
  // The scale is uniform along each axis, so the layout size is the painted size over it
  // and the origin resolves against that size exactly.
  const width = rect.width / scaleX;
  const height = rect.height / scaleY;
  const origin: unknown = style?.transformOrigin;
  const [originX, originY] = typeof origin === "string" && origin.trim() !== "" ? origin.trim().split(/\s+/) : [];

  // A scale about origin o maps layout p to o + s * (p - o) + t, so the layout left edge
  // is painted - o * (1 - s) - t. With a top-left origin this reduces to the obvious
  // painted - t; with the CSS default (the centre) it does not, and using the top-left
  // form there is off by half the travel — the "element jumps when a scaled layout
  // animation starts" bug.
  return {
    x: rect.x - originPixels(originX, width) * (1 - scaleX) - matrix.e,
    y: rect.y - originPixels(originY, height) * (1 - scaleY) - matrix.f,
    width,
    height,
  };
}

/** One measurement, and whether the box the caller asked for could be derived. */
interface Measurement {
  readonly rect: Rect;
  /** True when the layout box was unavailable and the painted box is standing in. */
  readonly layoutUnavailable: boolean;
}

function measure(element: Element, layout: boolean): Measurement {
  const bounds = element.getBoundingClientRect();
  const painted: Rect = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
  const box = layout ? layoutBoxOf(element, painted) : painted;
  return { rect: box ?? painted, layoutUnavailable: box === null };
}

/**
 * An element's rect in viewport coordinates, ignoring its own transform unless
 * `ignoreTransform` is false. A DOMRect is copied into a plain rect: the caller must
 * not receive a live object.
 *
 * When the layout box cannot be derived (a rotation, a skew, a zero scale) the painted
 * box is returned and {@link canMeasureLayout} answers false for that element.
 */
export function getClientRect(element: Element, options?: MeasureOptions): Rect {
  return measure(element, options?.ignoreTransform !== false).rect;
}

/**
 * Whether the element's layout box can be derived from its painted box right now.
 * False for a rotated, skewed or zero-scaled element, whose measurement is then the
 * painted box (see MeasureOptions: an approximation, not an error).
 *
 * It reads the computed style, so call it from a `read` job, not between two writes.
 */
export function canMeasureLayout(element: Element): boolean {
  const transform = computedTransform(computedStyleOf(element));
  return transform === "none" || invertibleMatrix(transform) !== null;
}

/** `getClientRect` with the element's own transform removed. The predicate the cache uses. */
export function getTransformAgnosticClientRect(element: Element): Rect {
  return getClientRect(element, LAYOUT_OPTIONS);
}

/** What the cache keeps per element; the two boxes are cached separately. */
interface Entry {
  epoch: number;
  layout?: Rect;
  painted?: Rect;
}

function resolveDocument(): Document | null {
  // The cache takes its document as an argument; the global one is only the fallback for
  // a caller that did not pass one, so a server render or a second document stays possible.
  return typeof document === "undefined" ? null : document;
}

/** Creates the cache for a document. Observers are installed lazily on first read. */
export function createRectCache(doc?: Document): RectCache {
  const documentRef = doc ?? resolveDocument();
  const entries = new WeakMap<Element, Entry>();
  const listeners = new Set<() => void>();
  let epoch = 0;
  let version = 0;
  let disposed = false;
  let observing = false;
  let resizeTarget: EventTarget | null = null;

  function invalidate(element?: Element): void {
    if (disposed) return;
    if (element === undefined) epoch += 1;
    else entries.delete(element);
    version += 1;
    // Clear first, then notify: a listener that re-reads must measure again instead of
    // reading the rect it was just told is stale. Iterate a copy, so a listener that
    // unsubscribes from inside the callback cannot skip the next one.
    for (const listener of Array.from(listeners)) listener();
  }

  function invalidateAll(): void {
    invalidate();
  }

  function observe(): void {
    if (observing || disposed || documentRef === null) return;
    observing = true;
    // One capture-phase scroll listener on the document. Scroll does not bubble, but the
    // capture phase still walks down to the scrolling element, so an ancestor's scroll
    // invalidates everything inside it -- the case a per-element listener would miss.
    documentRef.addEventListener("scroll", invalidateAll, { capture: true, passive: true });
    // Resize fires on the window, not the document, so it needs its own listener; there is
    // still exactly one of each per cache, installed here rather than per read.
    const view = documentRef.defaultView;
    if (view) {
      view.addEventListener("resize", invalidateAll);
      resizeTarget = view;
    }
  }

  function read(element: Element, options?: MeasureOptions): Rect {
    if (disposed) {
      // A read after dispose still measures: nothing is cached, so nothing can be stale.
      // Throwing would turn a teardown-order bug into a crash inside an error path.
      return getClientRect(element, options);
    }
    const layout = options?.ignoreTransform !== false;
    const rawCached = entries.get(element);
    const cached = rawCached !== undefined && rawCached.epoch === epoch ? rawCached : undefined;
    const hit = layout ? cached?.layout : cached?.painted;
    if (hit !== undefined) return hit;
    observe();
    const measured = measure(element, layout);
    if (measured.layoutUnavailable) {
      // The painted box answers this read but is not cached under the layout slot. The
      // condition is usually an animation in flight (an exit on its way to scale 0), and
      // caching it would pin an approximate box until the next scroll -- a drop target
      // that never recovers is worse than a measurement that keeps being taken.
      return measured.rect;
    }
    // Frozen because the cache hands the same object to every caller; the alternative is a
    // copy per read, which allocates on the hot path to protect against a bug the type
    // system already forbids.
    const rect: Readonly<Rect> = Object.freeze(measured.rect);
    const entry = cached ?? { epoch };
    if (layout) entry.layout = rect;
    else entry.painted = rect;
    if (cached === undefined) entries.set(element, entry);
    return rect;
  }

  function onChange(listener: () => void): () => void {
    if (disposed) return NOOP;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    if (documentRef !== null && observing) {
      documentRef.removeEventListener("scroll", invalidateAll, { capture: true });
    }
    if (resizeTarget !== null) resizeTarget.removeEventListener("resize", invalidateAll);
    resizeTarget = null;
    observing = false;
    // Drop the cache and the listeners: advancing epoch drops logical entries while
    // WeakMap allows GC of detached elements without waiting.
    epoch += 1;
    listeners.clear();
  }

  return {
    read,
    invalidate,
    onChange,
    get version(): number {
      return version;
    },
    dispose,
  };
}

export type { Rect, RectCache };
