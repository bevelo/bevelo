/** @vitest-environment jsdom */
// Scroll containers behind one interface, the shared size observer, and the autoscroll
// loop's pass order.
//
// jsdom has no layout and no scrolling, so a test supplies the metrics the scroller
// reads (offsets, extents, client sizes) and records the scroll calls it makes. That
// is the seam, not a mock of the module under test.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "../src/frame";
import type { Axis } from "../src/pure/geometry";
import { canScroll, isScrolling, observeSize, onScroll, scrollerOf, scrollParents, startAutoscroll, type Scroller } from "../src/scroll";
import type { Point, Rect } from "../src/types";

/** Offsets a stubbed container holds; scroll calls move them like a browser would. */
interface Backing { x: number; y: number }

const METRICS = { scrollWidth: 1000, scrollHeight: 2000, clientWidth: 300, clientHeight: 400 };

function define(target: object, values: Record<string, () => unknown>): void {
  for (const [key, get] of Object.entries(values)) Object.defineProperty(target, key, { configurable: true, get });
}

function scrollFns(backing: Backing) {
  return {
    scrollTo: vi.fn((options: ScrollToOptions) => {
      if (options.left !== undefined) backing.x = options.left;
      if (options.top !== undefined) backing.y = options.top;
    }),
    scrollBy: vi.fn((options: ScrollToOptions) => {
      backing.x += options.left ?? 0;
      backing.y += options.top ?? 0;
    }),
  };
}

/** An element scroll container at viewport (0, 0) with the shared metrics. */
function stubElement(backing: Backing): HTMLElement {
  const el = document.createElement("div");
  document.body.append(el);
  define(el, {
    scrollLeft: () => backing.x,
    scrollTop: () => backing.y,
    scrollWidth: () => METRICS.scrollWidth,
    scrollHeight: () => METRICS.scrollHeight,
    clientWidth: () => METRICS.clientWidth,
    clientHeight: () => METRICS.clientHeight,
    clientLeft: () => 0,
    clientTop: () => 0,
  });
  el.getBoundingClientRect = () => ({ left: 0, top: 0, x: 0, y: 0, width: 300, height: 400, right: 300, bottom: 400, toJSON: () => ({}) });
  Object.assign(el, scrollFns(backing));
  return el;
}

/** The jsdom window with the same metrics as the element. */
function stubWindow(backing: Backing): void {
  const root = document.documentElement;
  define(root, {
    scrollWidth: () => METRICS.scrollWidth,
    scrollHeight: () => METRICS.scrollHeight,
    clientWidth: () => METRICS.clientWidth,
    clientHeight: () => METRICS.clientHeight,
  });
  define(window, {
    scrollX: () => backing.x,
    scrollY: () => backing.y,
    innerWidth: () => METRICS.clientWidth,
    innerHeight: () => METRICS.clientHeight,
  });
  Object.assign(window, scrollFns(backing));
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("scrollerOf", () => {
  it("returns one cached scroller per target", () => {
    const el = document.createElement("div");
    expect(scrollerOf(el)).toBe(scrollerOf(el));
    expect(scrollerOf(window)).toBe(scrollerOf(window));
    expect(scrollerOf(el)).not.toBe(scrollerOf(window));
  });

  it("answers the same for a window and an element with the same metrics", () => {
    const elementBacking = { x: 0, y: 1600 };
    const windowBacking = { x: 0, y: 1600 };
    const element = scrollerOf(stubElement(elementBacking));
    stubWindow(windowBacking);
    const view = scrollerOf(window);

    const answers = (s: Scroller) => ({
      offset: s.offset(),
      extent: s.extent(),
      viewport: s.viewport(),
      can: (["x", "y"] as Axis[]).flatMap((axis) => [canScroll(s, axis, -1), canScroll(s, axis, 1)]),
    });
    expect(answers(view)).toEqual(answers(element));
    expect(answers(element)).toEqual({
      offset: { x: 0, y: 1600 },
      extent: { width: 1000, height: 2000 },
      viewport: { x: 0, y: 0, width: 300, height: 400 },
      // At the bottom (1600 + 400 = 2000) and the left edge.
      can: [false, true, true, false],
    });

    for (const s of [element, view]) {
      s.scrollTo({ y: 100 });
      s.scrollBy({ x: 5, y: 7 });
      s.scrollBy({ x: 5, y: 3 });
      s.scrollBy({ x: 0, y: 0 });
    }
    expect(elementBacking).toEqual({ x: 10, y: 110 });
    expect(windowBacking).toEqual({ x: 10, y: 110 });
    expect(window.scrollBy).toHaveBeenCalledTimes(2);
  });
});

describe("onScroll and scrolling", () => {
  it("batches scroll events into one read-pass call with the latest offset", async () => {
    const backing = { x: 0, y: 0 };
    const el = stubElement(backing);
    const listener = vi.fn();
    const off = onScroll(el, listener);

    backing.y = 10;
    el.dispatchEvent(new Event("scroll"));
    backing.y = 25;
    el.dispatchEvent(new Event("scroll"));
    expect(listener).not.toHaveBeenCalled();

    await wait(60);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ x: 0, y: 25 });

    off();
    el.dispatchEvent(new Event("scroll"));
    await wait(60);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("removes native scroll and scrollend listeners when the last onScroll subscriber unsubscribes", () => {
    const el = stubElement({ x: 0, y: 0 });
    const addSpy = vi.spyOn(el, "addEventListener");
    const removeSpy = vi.spyOn(el, "removeEventListener");
    const off1 = onScroll(el, () => undefined);
    const off2 = onScroll(el, () => undefined);
    expect(addSpy).toHaveBeenCalledWith("scroll", expect.any(Function), { passive: true });
    expect(addSpy).toHaveBeenCalledWith("scrollend", expect.any(Function), { passive: true });

    off1();
    expect(removeSpy).not.toHaveBeenCalled();
    off2();
    expect(removeSpy).toHaveBeenCalledWith("scroll", expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith("scrollend", expect.any(Function));
  });

  it("is scrolling from the first scroll event until scrollend", () => {
    const el = stubElement({ x: 0, y: 0 });
    expect(isScrolling(el)).toBe(false);
    el.dispatchEvent(new Event("scroll"));
    expect(isScrolling(el)).toBe(true);
    el.dispatchEvent(new Event("scrollend"));
    expect(isScrolling(el)).toBe(false);
  });

  it("stops scrolling 150 ms after the last scroll event without scrollend", async () => {
    const el = stubElement({ x: 0, y: 0 });
    isScrolling(el);
    el.dispatchEvent(new Event("scroll"));
    await wait(100);
    el.dispatchEvent(new Event("scroll"));
    await wait(100);
    expect(isScrolling(el)).toBe(true);
    await wait(100);
    expect(isScrolling(el)).toBe(false);
  });
});

describe("scrollParents", () => {
  it("lists scrollable ancestors nearest first and ends with the window", () => {
    const outer = document.createElement("div");
    outer.style.overflowY = "auto";
    const middle = document.createElement("div");
    const inner = document.createElement("div");
    inner.style.overflow = "scroll";
    const leaf = document.createElement("span");
    inner.append(leaf);
    middle.append(inner);
    outer.append(middle);
    document.body.append(outer);

    expect(scrollParents(leaf).map((s) => s.target)).toEqual([inner, outer, window]);
  });
});

describe("observeSize", () => {
  /** A ResizeObserver the test drives by hand. */
  class FakeObserver {
    static instances: FakeObserver[] = [];
    readonly observed = new Set<Element>();
    disconnected = false;
    constructor(readonly callback: (entries: ResizeObserverEntry[]) => void) {
      FakeObserver.instances.push(this);
    }
    observe(el: Element) {
      this.observed.add(el);
    }
    unobserve(el: Element) {
      this.observed.delete(el);
    }
    disconnect() {
      this.disconnected = true;
    }
    fire(el: Element, border: [number, number], content: [number, number]) {
      this.callback([
        {
          target: el,
          borderBoxSize: [{ inlineSize: border[0], blockSize: border[1] }],
          contentBoxSize: [{ inlineSize: content[0], blockSize: content[1] }],
          contentRect: { width: content[0], height: content[1] },
        } as unknown as ResizeObserverEntry,
      ]);
    }
  }

  it("shares one observer per document and delivers each box in the next frame", async () => {
    FakeObserver.instances = [];
    vi.stubGlobal("ResizeObserver", FakeObserver);
    Object.assign(window, { ResizeObserver: FakeObserver });
    const a = document.createElement("div");
    const b = document.createElement("div");
    const border = vi.fn();
    const content = vi.fn();
    const other = vi.fn();
    const offBorder = observeSize(a, border);
    const offContent = observeSize(a, content, "content-box");
    const offOther = observeSize(b, other);
    expect(FakeObserver.instances).toHaveLength(1);
    const observer = FakeObserver.instances[0]!;
    expect([...observer.observed]).toEqual([a, b]);

    observer.fire(a, [120, 40], [100, 20]);
    expect(border).not.toHaveBeenCalled();
    await wait(60);
    expect(border).toHaveBeenCalledWith({ width: 120, height: 40 });
    expect(content).toHaveBeenCalledWith({ width: 100, height: 20 });
    expect(other).not.toHaveBeenCalled();

    const late = vi.fn();
    const offLate = observeSize(a, late);
    await wait(60);
    expect(late).toHaveBeenCalledWith({ width: 120, height: 40 });
    expect(border).toHaveBeenCalledTimes(1);

    offBorder();
    offContent();
    offLate();
    expect(observer.observed.has(a)).toBe(false);
    expect(observer.disconnected).toBe(false);
    offOther();
    expect(observer.disconnected).toBe(true);
    vi.unstubAllGlobals();
  });

  it("observes an element cloned from a template before it is inserted", async () => {
    FakeObserver.instances = [];
    vi.stubGlobal("ResizeObserver", FakeObserver);
    Object.assign(window, { ResizeObserver: FakeObserver });
    // Solid clones rows from a <template> and runs their refs before inserting them: the
    // clone's document is the template's, which has no window.
    const template = document.createElement("template");
    template.innerHTML = "<div></div>";
    const row = template.content.firstElementChild!.cloneNode(true) as Element;
    expect(row.ownerDocument.defaultView).toBeNull();
    const onSize = vi.fn();
    const off = observeSize(row, onSize);
    expect(FakeObserver.instances).toHaveLength(1);
    document.body.append(row);
    FakeObserver.instances[0]!.fire(row, [80, 30], [80, 30]);
    await wait(60);
    expect(onSize).toHaveBeenCalledWith({ width: 80, height: 30 });
    off();
    row.remove();
    vi.unstubAllGlobals();
  });
});

describe("startAutoscroll", () => {
  type Pass = "read" | "compute" | "write" | "outside";

  /** A scroller that records the pass each call ran in. */
  function fakeScroller(frame: Rect, pass: () => Pass, room = { x: [true, true], y: [true, true] }) {
    const calls: { method: string; pass: Pass; by?: Point }[] = [];
    // `canScroll` reads the offset and the extent: room before the edge is a 100 px offset,
    // room after it is extent past the offset (jsdom's client size is 0).
    const at = { x: room.x[0] ? 100 : 0, y: room.y[0] ? 100 : 0 };
    const scroller: Scroller = {
      target: document.createElement("div"),
      offset: () => {
        calls.push({ method: "offset", pass: pass() });
        return at;
      },
      extent: () => ({ width: room.x[1] ? 10_000 : at.x, height: room.y[1] ? 10_000 : at.y }),
      viewport: () => {
        calls.push({ method: "viewport", pass: pass() });
        return frame;
      },
      scrollTo: () => {},
      scrollBy: (by) => {
        calls.push({ method: "scrollBy", pass: pass(), by });
      },
    };
    return { scroller, calls };
  }

  function harness() {
    const loop = createManualFrameLoop();
    let pass: Pass = "outside";
    // Probes at the first beat of each kind name the pass the following jobs run in.
    loop.job({ kind: "read", beat: "measure", run: () => (pass = "read") });
    loop.job({ kind: "compute", beat: "measure", run: () => (pass = "compute") });
    loop.job({ kind: "write", beat: "measure", run: () => (pass = "write") });
    loop.job({ kind: "write", beat: "commit", run: () => (pass = "outside") });
    return { loop, pass: () => pass };
  }

  const FRAME = { x: 0, y: 0, width: 400, height: 400 };

  it("reads in the read pass and scrolls only in the write pass", () => {
    const { loop, pass } = harness();
    const { scroller, calls } = fakeScroller(FRAME, pass);
    const pointer: Point = { x: 200, y: 400 };
    startAutoscroll({ frame: loop, pointer: () => pointer, scrollers: () => [scroller] });

    loop.advance(16 * 10);
    const byPass = (method: string) => new Set(calls.filter((c) => c.method === method).map((c) => c.pass));
    expect(byPass("viewport")).toEqual(new Set(["read"]));
    expect(byPass("offset")).toEqual(new Set(["read"]));
    expect(byPass("scrollBy")).toEqual(new Set(["write"]));
    // Full speed for 9 intervals of 16 ms after the first frame sets the clock: 900 px/s.
    const scrolled = calls.filter((c) => c.method === "scrollBy").reduce((sum, c) => sum + (c.by?.y ?? 0), 0);
    expect(scrolled).toBeCloseTo(900 * 0.144, -1);
  });

  it("scrolls before the write beat and reports each scroll, so a preview can keep its place that frame", () => {
    const { loop, pass } = harness();
    const { scroller, calls } = fakeScroller(FRAME, pass);
    let moved = 0;
    const offset = scroller.offset;
    Object.assign(scroller, {
      offset: () => ({ x: 0, y: offset().y + moved }),
      scrollBy: (by: Point) => {
        calls.push({ method: "scrollBy", pass: pass(), by });
        moved += by.y;
      },
    });
    const order: string[] = [];
    loop.job({ kind: "write", beat: "write", run: () => order.push("paint") });
    const reported: Point[] = [];
    const stop = startAutoscroll({
      frame: loop,
      pointer: () => ({ x: 200, y: 400 }),
      scrollers: () => [scroller],
      scrolled: (_scroller, by) => {
        order.push("scroll");
        reported.push(by);
      },
    });
    loop.advance(16 * 4);
    stop();
    expect(order.slice(-2)).toEqual(["scroll", "paint"]);
    expect(reported).toEqual(calls.filter((c) => c.method === "scrollBy").map((c) => c.by));
    expect(reported.every((by) => by.x !== 0 || by.y !== 0)).toBe(true);
  });

  it("holds the loop awake only while some velocity is non-zero", () => {
    const { loop, pass } = harness();
    const { scroller, calls } = fakeScroller(FRAME, pass);
    let pointer: Point | null = { x: 200, y: 400 };
    const stop = startAutoscroll({ frame: loop, pointer: () => pointer, scrollers: () => [scroller] });

    loop.advance(16 * 3);
    expect(loop.running).toBe(true);
    const before = loop.stats.frames;
    loop.advance(16 * 5);
    expect(loop.stats.frames - before).toBe(5);

    pointer = { x: 200, y: 200 };
    loop.advance(16 * 5);
    expect(loop.running).toBe(false);
    const scrolls = calls.filter((c) => c.method === "scrollBy").length;
    loop.advance(16 * 5);
    expect(calls.filter((c) => c.method === "scrollBy")).toHaveLength(scrolls);

    pointer = null;
    loop.request();
    loop.advance(16);
    expect(loop.running).toBe(false);
    stop();
    stop();
  });

  it("moves only the nearest scroller on each axis and carries sub-pixel speed", () => {
    const { loop, pass } = harness();
    const inner = fakeScroller(FRAME, pass, { x: [true, true], y: [true, false] });
    const outer = fakeScroller(FRAME, pass);
    const near = fakeScroller(FRAME, pass);
    const pointer: Point = { x: 200, y: 400 };
    // Bottom edge: the inner scroller is exhausted downward, so the outer one takes the axis.
    const stop = startAutoscroll({
      frame: loop,
      pointer: () => pointer,
      scrollers: () => [inner.scroller, outer.scroller, near.scroller],
      policy: { threshold: 40, maxSpeed: 10 },
    });
    loop.advance(16 * 20);
    stop();
    const total = (calls: typeof inner.calls) =>
      calls.filter((c) => c.method === "scrollBy").reduce((sum, c) => sum + (c.by?.y ?? 0), 0);
    expect(total(inner.calls)).toBe(0);
    expect(total(near.calls)).toBe(0);
    // 10 px/s for 19 intervals of 16 ms is about 3 px, paid in whole pixels.
    expect(total(outer.calls)).toBe(3);
    for (const c of outer.calls.filter((call) => call.method === "scrollBy")) expect(Number.isInteger(c.by?.y)).toBe(true);
  });
});
