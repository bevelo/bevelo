/** @vitest-environment jsdom */
// The rect cache's contract: one measurement per element per invalidation, a plain
// (never live) rect, and a layout box measured *through* an element's own transform
// rather than through the animation it is running -- with a painted-box fallback plus
// canMeasureLayout when the transform cannot be undone.
//
// jsdom has no layout and no computed initial values, so a test supplies the one
// measurement and the one style property the code reads. That is the seam, not a mock
// of the module under test.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  canMeasureLayout,
  createRectCache,
  getClientRect,
  getTransformAgnosticClientRect,
} from "../src/measure";
import type { RectCache } from "../src/types";

const BOX = { x: 100, y: 50, width: 200, height: 80 };

function windowOf(): Window {
  const resolved = document.defaultView;
  if (resolved === null) throw new Error("jsdom is expected to expose a defaultView");
  return resolved;
}

/**
 * Captured once, because restoring to the descriptor captured per stub would chain the
 * stubs and leave the last one installed for every later test.
 */
const ORIGINAL_COMPUTED_STYLE = Object.getOwnPropertyDescriptor(windowOf(), "getComputedStyle");

const caches: RectCache[] = [];

function createCache(): RectCache {
  const cache = createRectCache(document);
  caches.push(cache);
  return cache;
}

afterEach(() => {
  const win = windowOf();
  if (ORIGINAL_COMPUTED_STYLE) Object.defineProperty(win, "getComputedStyle", ORIGINAL_COMPUTED_STYLE);
  else Reflect.deleteProperty(win, "getComputedStyle");
  vi.restoreAllMocks();
  for (const cache of caches.splice(0)) cache.dispose();
  document.body.replaceChildren();
});

function createElement(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

/** jsdom has no layout, so this stub is the measurement. Returns a call counter. */
function stubRect(element: Element, box = BOX): () => number {
  let calls = 0;
  element.getBoundingClientRect = () => {
    calls += 1;
    return {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      top: box.y,
      left: box.x,
      right: box.x + box.width,
      bottom: box.y + box.height,
      toJSON: () => box,
    } as DOMRect;
  };
  return () => calls;
}

/** jsdom computes no transform, so the test supplies the only style property read. */
function stubTransform(transform: string, origin = "0px 0px"): void {
  Object.defineProperty(windowOf(), "getComputedStyle", {
    configurable: true,
    writable: true,
    // The origin is part of the measurement, not a decoration: a scale about the centre
    // moves the layout box by half the travel, and a stub that omitted it would test the
    // top-left formula while claiming to test the browser's.
    value: () => ({ transform, transformOrigin: origin }) as unknown as CSSStyleDeclaration,
  });
}

describe("getClientRect", () => {
  it("copies the DOMRect, so the caller never holds a live object", () => {
    stubTransform("none");
    const element = createElement();
    const live = {
      x: 10,
      y: 20,
      width: 30,
      height: 40,
      top: 20,
      left: 10,
      right: 40,
      bottom: 60,
      toJSON: () => ({}),
    } as unknown as DOMRect;
    element.getBoundingClientRect = () => live;
    const rect = getClientRect(element);
    expect(rect).toEqual({ x: 10, y: 20, width: 30, height: 40 });
    expect(Object.getPrototypeOf(rect)).toBe(Object.prototype);
    live.x = 999;
    expect(rect.x).toBe(10);
  });

  it("undoes the element's own translate and scale", () => {
    stubTransform("matrix(2, 0, 0, 3, 40, 20)");
    const element = createElement();
    stubRect(element);
    expect(getClientRect(element)).toEqual({ x: 60, y: 30, width: 100, height: 80 / 3 });
  });

  it("treats none and an unresolved initial value as identity", () => {
    const element = createElement();
    stubRect(element);
    stubTransform("none");
    expect(getClientRect(element)).toEqual(BOX);
    // jsdom's CSSOM does not resolve the initial value, so "no transform" arrives empty.
    stubTransform("");
    expect(getClientRect(element)).toEqual(BOX);
  });

  it("keeps the painted box when ignoreTransform is false", () => {
    stubTransform("matrix(2, 0, 0, 3, 40, 20)");
    const element = createElement();
    stubRect(element);
    expect(getClientRect(element, { ignoreTransform: false })).toEqual(BOX);
  });

  it("returns the painted box for a rotated element and reports the layout box is unavailable", () => {
    stubTransform("matrix(0.866, 0.5, -0.5, 0.866, 0, 0)");
    const element = createElement();
    stubRect(element);
    // The axis-aligned box of a rotated rect is not the box it came from, so the painted
    // box stands in; the caller is told through canMeasureLayout, not through a crash.
    expect(canMeasureLayout(element)).toBe(false);
    expect(getClientRect(element)).toEqual(BOX);
    expect(getClientRect(element, { ignoreTransform: false })).toEqual(BOX);
  });

  it("undoes the translate of a translateZ(0) compositing hint", () => {
    stubTransform("matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 12, 8, 0, 1)");
    const element = createElement();
    stubRect(element);
    // Rejecting every matrix3d would lose the common compositing hint; a 3d matrix that
    // is really a 2d scale plus translate is invertible by the same formula.
    expect(canMeasureLayout(element)).toBe(true);
    expect(getClientRect(element)).toEqual({ x: 88, y: 42, width: 200, height: 80 });
  });

  it("returns the painted box for a 3d rotation", () => {
    stubTransform("matrix3d(0.866, 0, 0.5, 0, 0, 1, 0, 0, -0.5, 0, 0.866, 0, 0, 0, 0, 1)");
    const element = createElement();
    stubRect(element);
    expect(canMeasureLayout(element)).toBe(false);
    expect(getClientRect(element)).toEqual(BOX);
  });

  it("returns the painted box for a zero scale instead of an infinite one", () => {
    stubTransform("matrix(0, 0, 0, 1, 0, 0)");
    const element = createElement();
    stubRect(element);
    // Dividing the painted box by a zero scale would report Infinity, which a drop target
    // would happily consume; the painted box plus the false predicate is the honest answer.
    expect(canMeasureLayout(element)).toBe(false);
    expect(getClientRect(element)).toEqual(BOX);
    expect(Number.isFinite(getClientRect(element).width)).toBe(true);
  });

  it("is what getTransformAgnosticClientRect asks for", () => {
    stubTransform("matrix(2, 0, 0, 2, 10, 10)");
    const element = createElement();
    stubRect(element);
    expect(getTransformAgnosticClientRect(element)).toEqual(getClientRect(element));
  });
});

describe("canMeasureLayout", () => {
  it("is true when the transform keeps the axes", () => {
    const element = createElement();
    stubRect(element);
    stubTransform("none");
    expect(canMeasureLayout(element)).toBe(true);
    stubTransform("");
    expect(canMeasureLayout(element)).toBe(true);
    stubTransform("matrix(2, 0, 0, 3, 40, 20)");
    expect(canMeasureLayout(element)).toBe(true);
    stubTransform("matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 12, 8, 0, 1)");
    expect(canMeasureLayout(element)).toBe(true);
  });

  it("is false for a rotation or a skew, whose axes are mixed", () => {
    const element = createElement();
    stubRect(element);
    stubTransform("matrix(0.866, 0.5, -0.5, 0.866, 0, 0)");
    expect(canMeasureLayout(element)).toBe(false);
    // skewY(30deg)
    stubTransform("matrix(1, 0.577, 0, 1, 0, 0)");
    expect(canMeasureLayout(element)).toBe(false);
  });

  it("is false for a serialised form it cannot read", () => {
    stubTransform("rotate(30deg)");
    const element = createElement();
    stubRect(element);
    // A DOM double can hand back an unserialised transform; the measurement stays usable.
    expect(canMeasureLayout(element)).toBe(false);
    expect(getClientRect(element)).toEqual(BOX);
  });
});

describe("createRectCache", () => {
  it("measures once and reuses the rect until it is invalidated", () => {
    stubTransform("none");
    const cache = createCache();
    const element = createElement();
    const reads = stubRect(element);
    const first = cache.read(element);
    const second = cache.read(element);
    expect(reads()).toBe(1);
    expect(second).toBe(first);
    // The cache hands the same object to every caller, so it must not be mutable.
    expect(Object.isFrozen(first)).toBe(true);
  });

  it("caches the layout and the painted box separately", () => {
    stubTransform("matrix(2, 0, 0, 2, 10, 10)");
    const cache = createCache();
    const element = createElement();
    const reads = stubRect(element);
    const layout = cache.read(element);
    const painted = cache.read(element, { ignoreTransform: false });
    // Serving the layout box for a painted read would be a silent wrong answer, not a miss.
    expect(layout).toEqual({ x: 90, y: 40, width: 100, height: 40 });
    expect(painted).toEqual(BOX);
    expect(reads()).toBe(2);
    cache.read(element);
    cache.read(element, { ignoreTransform: false });
    expect(reads()).toBe(2);
  });

  it("does not cache a layout box it could not derive", () => {
    stubTransform("matrix(0.866, 0.5, -0.5, 0.866, 0, 0)");
    const cache = createCache();
    const element = createElement();
    const reads = stubRect(element);
    expect(cache.read(element)).toEqual(BOX);
    expect(cache.read(element)).toEqual(BOX);
    // The fallback is usually an animation in flight, so caching it would pin an
    // approximate box until the next scroll; a measurement that keeps being taken is
    // cheaper than a drop target that never recovers.
    expect(reads()).toBe(2);
    // The painted box itself is exact, so it is cached in its own slot.
    cache.read(element, { ignoreTransform: false });
    cache.read(element, { ignoreTransform: false });
    expect(reads()).toBe(3);
  });

  it("invalidates one element and bumps the version", () => {
    stubTransform("none");
    const cache = createCache();
    const element = createElement();
    const reads = stubRect(element);
    cache.read(element);
    expect(cache.version).toBe(0);
    cache.invalidate(element);
    expect(cache.version).toBe(1);
    cache.read(element);
    expect(reads()).toBe(2);
  });

  it("drops every element when invalidated without one", () => {
    stubTransform("none");
    const cache = createCache();
    const first = createElement();
    const second = createElement();
    const firstReads = stubRect(first);
    const secondReads = stubRect(second);
    cache.read(first);
    cache.read(second);
    cache.invalidate();
    expect(cache.version).toBe(1);
    cache.read(first);
    cache.read(second);
    expect(firstReads()).toBe(2);
    expect(secondReads()).toBe(2);
  });

  it("notifies after clearing, so a listener can re-measure", () => {
    stubTransform("none");
    const cache = createCache();
    const element = createElement();
    const reads = stubRect(element);
    cache.read(element);
    let measuredFromListener = -1;
    const unsubscribe = cache.onChange(() => {
      cache.read(element);
      measuredFromListener = reads();
    });
    cache.invalidate();
    expect(measuredFromListener).toBe(2);
    unsubscribe();
    cache.invalidate();
    expect(reads()).toBe(2);
  });

  it("invalidates on a scroll anywhere in the document", () => {
    stubTransform("none");
    const cache = createCache();
    const element = createElement();
    const reads = stubRect(element);
    cache.read(element);
    const scroller = createElement();
    // Scroll does not bubble: only the document's capture-phase listener sees an
    // ancestor's scroll, which is the scroll that moves every rect inside it.
    scroller.dispatchEvent(new Event("scroll"));
    expect(cache.version).toBe(1);
    cache.read(element);
    expect(reads()).toBe(2);
  });

  it("invalidates on a window resize", () => {
    stubTransform("none");
    const cache = createCache();
    const element = createElement();
    const reads = stubRect(element);
    cache.read(element);
    window.dispatchEvent(new Event("resize"));
    expect(cache.version).toBe(1);
    cache.read(element);
    expect(reads()).toBe(2);
  });

  it("installs one scroll and one resize listener, lazily and only once", () => {
    stubTransform("none");
    const addDocumentListener = vi.spyOn(document, "addEventListener");
    const addWindowListener = vi.spyOn(window, "addEventListener");
    const cache = createCache();
    expect(addDocumentListener).not.toHaveBeenCalled();
    expect(addWindowListener).not.toHaveBeenCalled();
    const element = createElement();
    stubRect(element);
    cache.read(element);
    cache.read(element);
    expect(addDocumentListener).toHaveBeenCalledTimes(1);
    expect(addWindowListener).toHaveBeenCalledTimes(1);
  });

  it("removes its listeners on dispose and stops observing", () => {
    stubTransform("none");
    const cache = createCache();
    const element = createElement();
    const reads = stubRect(element);
    cache.read(element);
    const removeDocumentListener = vi.spyOn(document, "removeEventListener");
    const removeWindowListener = vi.spyOn(window, "removeEventListener");
    cache.dispose();
    expect(removeDocumentListener).toHaveBeenCalledTimes(1);
    expect(removeWindowListener).toHaveBeenCalledTimes(1);
    createElement().dispatchEvent(new Event("scroll"));
    window.dispatchEvent(new Event("resize"));
    expect(cache.version).toBe(0);
    // A read after dispose still measures: nothing is cached, so nothing can be stale,
    // and a teardown-order bug stays a wrong read rather than a crash.
    cache.read(element);
    cache.read(element);
    expect(reads()).toBe(3);
    expect(() => cache.dispose()).not.toThrow();
  });
});

describe("the transform origin is part of the measurement", () => {
  it("recovers the layout box of a scale about the centre, not the top-left", () => {
    // jsdom computes no transform, so the painted box is the one a real 2x scale about
    // the default 50% 50% origin would produce for a 100x100 element at (100, 100).
    stubTransform("matrix(2, 0, 0, 2, 0, 0)", "50% 50%");
    const element = createElement();
    stubRect(element, { x: 50, y: 50, width: 200, height: 200 });
    expect(getClientRect(element)).toEqual({ x: 100, y: 100, width: 100, height: 100 });
  });

  it("keeps the top-left form when the origin really is the top-left corner", () => {
    stubTransform("matrix(2, 0, 0, 2, 10, 4)", "0px 0px");
    const element = createElement();
    stubRect(element, { x: 60, y: 24, width: 200, height: 100 });
    expect(getClientRect(element)).toEqual({ x: 50, y: 20, width: 100, height: 50 });
  });

  it("treats a percentage origin as a share of the layout box, not of the painted one", () => {
    // Painted width 200 at scale 2 means a layout width of 100, so 10% is 10px, not 20px.
    stubTransform("matrix(2, 0, 0, 2, 0, 0)", "10% 0%");
    const element = createElement();
    stubRect(element, { x: 0, y: 0, width: 200, height: 100 });
    // x = 0 - 10 * (1 - 2) = 10, y = 0 - 0 = 0.
    expect(getClientRect(element).x).toBe(10);
    expect(getClientRect(element).width).toBe(100);
  });

  it("reports a mirrored element as unmeasurable instead of guessing a corner", () => {
    stubTransform("matrix(-1, 0, 0, 1, 0, 0)");
    const element = createElement();
    stubRect(element);
    expect(getClientRect(element)).toEqual(BOX);
    expect(canMeasureLayout(element)).toBe(false);
  });
});
