// @vitest-environment jsdom
// The live virtualizer against stubbed scrollers. jsdom has no layout, so each test supplies
// the metrics a scroller reads and records the scrolls the engine makes; a manual frame loop
// decides when frames run, and a hand-driven ResizeObserver delivers item sizes.

import { createManualFrameLoop, scrollerOf, type ManualFrameLoop } from "@bevelo/runtime";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { createSizeIndex, createVirtualizer } from "../src/live/index";
import type { Virtualizer, VirtualizerOptions } from "../src/live/index";

interface Backing { x: number; y: number }

class FakeObserver {
  static current: FakeObserver | null = null;
  readonly observed = new Set<Element>();
  constructor(readonly callback: (entries: ResizeObserverEntry[]) => void) {
    FakeObserver.current = this;
  }
  observe(el: Element) {
    this.observed.add(el);
  }
  unobserve(el: Element) {
    this.observed.delete(el);
  }
  disconnect() {
    this.observed.clear();
  }
}

/** Reports `el` at `height` px tall and waits for the document frame to deliver it. */
async function resize(el: Element, height: number, width = 300): Promise<void> {
  FakeObserver.current!.callback([
    { target: el, borderBoxSize: [{ inlineSize: width, blockSize: height }], contentRect: { width, height } } as unknown as ResizeObserverEntry,
  ]);
  await new Promise((done) => setTimeout(done, 50));
}

function define(target: object, values: Record<string, () => unknown>): void {
  for (const [key, get] of Object.entries(values)) Object.defineProperty(target, key, { configurable: true, get });
}

function scrollFns(backing: Backing) {
  return {
    scrollTo: vi.fn((options: ScrollToOptions) => {
      if (options.left !== undefined) backing.x = options.left;
      if (options.top !== undefined) backing.y = options.top;
    }),
  };
}

/** A 300 x 100 element scroller at viewport (0, 0). */
function stubElement(backing: Backing): HTMLElement & { scrollTo: ReturnType<typeof vi.fn> } {
  const el = document.createElement("div");
  document.body.append(el);
  define(el, {
    scrollLeft: () => backing.x,
    scrollTop: () => backing.y,
    clientWidth: () => 300,
    clientHeight: () => 100,
    clientLeft: () => 0,
    clientTop: () => 0,
  });
  el.getBoundingClientRect = () => new DOMRect(0, 0, 300, 100);
  return Object.assign(el, scrollFns(backing));
}

const live: Virtualizer[] = [];

function setup(options: Partial<VirtualizerOptions> & { count: number }) {
  const backing = { x: 0, y: 0 };
  const el = stubElement(backing);
  const loop: ManualFrameLoop = createManualFrameLoop();
  const v = createVirtualizer({ scroller: el, key: (i) => "k" + i, estimate: 20, frame: loop, ...options });
  live.push(v);
  /** Runs `frames` frames, as a browser would after each scroll event. */
  const tick = (frames = 3): void => {
    for (let i = 0; i < frames; i += 1) {
      loop.request();
      loop.advance(16);
    }
  };
  tick();
  const scrollTo = (y: number): void => {
    backing.y = y;
    tick();
  };
  return { v, el, backing, loop, tick, scrollTo };
}

/** Mounts an element the way a host renders an item, measured through the engine's ref. */
function mount(v: Virtualizer, key: string): HTMLElement {
  const item = document.createElement("div");
  item.setAttribute("data-key", key);
  document.body.append(item);
  v.measure(item);
  return item;
}

const keysOf = (v: Virtualizer): string[] => v.get().items.map((item) => item.key);
const startOf = (v: Virtualizer, key: string): number => v.get().items.find((item) => item.key === key)!.start;

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", FakeObserver);
  Object.assign(window, { ResizeObserver: FakeObserver });
});

afterEach(() => {
  for (const v of live.splice(0)) v.dispose();
  document.body.replaceChildren();
});

describe("range", () => {
  it("renders the visible rows plus the overscan on each side", () => {
    const { v, scrollTo } = setup({ count: 1000, overscan: 2 });
    expect(v.get().range).toMatchObject({ start: 0, end: 7, total: 20_000 });
    scrollTo(500);
    // Rows 25..29 are visible; two more on each side.
    expect(v.get().range).toMatchObject({ start: 23, end: 32, offset: 460 });
    expect(keysOf(v)[0]).toBe("k23");
    expect(v.get().items[0]).toMatchObject({ index: 23, start: 460, size: 20, end: 480, lane: 0, sticky: false, retained: false });
  });

  it("windows rows of equal-width lanes and reports each item's lane", () => {
    const { v, scrollTo } = setup({ count: 100, lanes: 3, overscan: 0 });
    scrollTo(200);
    // Row 10 starts at 200; rows 10..14 fill the view, slots 30..44.
    expect(v.get().range).toMatchObject({ start: 30, end: 45, total: 34 * 20 });
    expect(v.get().items.slice(0, 3).map((item) => [item.index, item.lane, item.start])).toEqual([
      [30, 0, 200],
      [31, 1, 200],
      [32, 2, 200],
    ]);
  });

  it("includes sticky indexes wherever the view is", () => {
    const { v, scrollTo } = setup({ count: 1000, sticky: [0], overscan: 0 });
    scrollTo(5000);
    const first = v.get().items[0]!;
    expect(first).toMatchObject({ index: 0, sticky: true, retained: false });
    expect(v.get().items[1]!.index).toBe(250);
  });

  it("keeps a retained key mounted outside the range until it is released", () => {
    const { v } = setup({ count: 1000, overscan: 0 });
    const release = v.retain(["k500"]);
    expect(v.get().items.at(-1)).toMatchObject({ key: "k500", index: 500, retained: true });
    const again = v.retain(["k500"]);
    release();
    expect(keysOf(v)).toContain("k500");
    again();
    expect(keysOf(v)).not.toContain("k500");
  });
});

describe("measurement", () => {
  it("re-lays out on a measured size and again when it is re-measured", async () => {
    const { v, tick } = setup({ count: 100 });
    const el = mount(v, "k1");
    await resize(el, 50);
    tick();
    expect(v.get().total).toBe(99 * 20 + 50);
    expect(startOf(v, "k2")).toBe(70);
    await resize(el, 35);
    tick();
    expect(v.get().total).toBe(99 * 20 + 35);
    expect(startOf(v, "k2")).toBe(55);
    expect(v.get().items[1]).toMatchObject({ key: "k1", size: 35, end: 55 });
  });

  it("keeps a measured size when the item's element is removed and reported at 0 x 0", async () => {
    const { v, tick } = setup({ count: 100 });
    const el = mount(v, "k1");
    await resize(el, 50);
    tick();
    el.remove();
    v.measure(null);
    await resize(el, 0, 0);
    tick();
    expect(v.get().total).toBe(99 * 20 + 50);
    expect(startOf(v, "k2")).toBe(70);
  });

  it("keeps a size by key when the item moves to another index", async () => {
    const { v, el: scroller, tick } = setup({ count: 10 });
    const el = mount(v, "k3");
    await resize(el, 80);
    tick();
    v.update({ scroller, count: 10, key: (i) => "k" + ((i + 1) % 10), estimate: 20 });
    const track = v.source.track();
    expect([track.indexOf("k3"), track.sizeOf(2), v.get().total]).toEqual([2, 80, 9 * 20 + 80]);
  });
});

describe("anchoring", () => {
  it("keeps the first visible key at the same pixel when 50 keyed items are prepended", async () => {
    const { v, el, backing, scrollTo, tick } = setup({ count: 100 });
    scrollTo(1005);
    const k30 = mount(v, "k30");
    await resize(k30, 45);
    tick();
    // Growth above the view moved it by 25, so k50 is still 5 px above the top edge.
    expect(backing.y).toBe(1030);
    const firstVisible = (): string => v.get().items.find((item) => item.end > backing.y)!.key;
    expect(firstVisible()).toBe("k50");
    const pixel = startOf(v, "k50") - backing.y;

    const keys = [...Array.from({ length: 50 }, (_, i) => "new" + i), ...Array.from({ length: 100 }, (_, i) => "k" + i)];
    v.update({ scroller: el, count: 150, key: (i) => keys[i]!, estimate: 20 });
    tick();
    expect(backing.y).toBe(1030 + 50 * 20);
    expect(firstVisible()).toBe("k50");
    expect(startOf(v, "k50") - backing.y).toBe(pixel);
    // The measured size followed its key to the new index.
    expect(v.get().total).toBe(150 * 20 + 25);
  });

  it("does not move the view for growth below the view start", async () => {
    const { v, backing, scrollTo, tick } = setup({ count: 100 });
    scrollTo(400);
    const below = mount(v, "k22");
    await resize(below, 60);
    tick();
    expect(backing.y).toBe(400);
  });

  it("keeps a view that reached the end there when the last rows' first sizes beat the estimate", async () => {
    const { v, backing, scrollTo, tick } = setup({ count: 20 });
    scrollTo(300);
    expect(v.get().atEnd).toBe(true);
    const last = mount(v, "k19");
    await resize(last, 50);
    tick();
    expect(v.get().total - (backing.y + 100)).toBe(0);
    expect(v.get().atEnd).toBe(true);
  });

  it("re-aims an end follow the browser clamped before the spacer committed", async () => {
    const { v, el, backing, scrollTo, tick } = setup({ count: 20 });
    let spacer = v.get().total;
    el.scrollTo.mockImplementation((options: ScrollToOptions) => {
      if (options.top !== undefined) backing.y = Math.min(options.top, Math.max(0, spacer - 100));
    });
    scrollTo(300);
    expect(v.get().atEnd).toBe(true);
    const last = mount(v, "k19");
    await resize(last, 50);
    tick(1);
    expect(backing.y).toBe(300);

    spacer = v.get().total;
    tick(2);
    expect(v.get().total - (backing.y + 100)).toBe(0);
    expect(v.get().atEnd).toBe(true);
  });

  it("lets a row at the end that grows again extend below the view", async () => {
    const { v, backing, scrollTo, tick } = setup({ count: 20 });
    scrollTo(300);
    const last = mount(v, "k19");
    await resize(last, 50);
    tick();
    const settled = backing.y;
    await resize(last, 80);
    tick();
    expect(backing.y).toBe(settled);
  });
});

describe("anchoring below other content", () => {
  const HEADER = 80;

  /** A list of 54 px rows after an 80 px header in the same scroller. */
  const belowHeader = (margin: "measured" | "given", options: Partial<VirtualizerOptions> = {}) => {
    const backing = { x: 0, y: 0 };
    const scroller = stubElement(backing);
    const element = document.createElement("div");
    scroller.append(element);
    element.getBoundingClientRect = () => new DOMRect(0, HEADER - backing.y, 300, 5400);
    const loop = createManualFrameLoop();
    const keys = Array.from({ length: 100 }, (_, i) => "k" + i);
    const current = (): VirtualizerOptions => ({
      scroller,
      ...(margin === "measured" ? { element } : { scrollMargin: HEADER }),
      count: keys.length,
      key: (i) => keys[i]!,
      estimate: 54,
      frame: loop,
      initialOffset: 0,
      ...options,
    });
    const v = createVirtualizer(current());
    live.push(v);
    const scrollTo = (y: number): void => {
      backing.y = y;
      for (let i = 0; i < 3; i += 1) {
        loop.request();
        loop.advance(16);
      }
    };
    scrollTo(0);
    const prepend = (...added: string[]): void => {
      keys.unshift(...added);
      v.update(current());
      scrollTo(backing.y);
    };
    return { v, backing, scrollTo, prepend };
  };

  describe.each(["measured", "given"] as const)("with the margin %s", (margin) => {
    it.each([0, 60, HEADER])("leaves a view at %i alone when a row is inserted first", (at) => {
      const { v, backing, scrollTo, prepend } = belowHeader(margin);
      scrollTo(at);
      prepend("new");
      expect(backing.y).toBe(at);
      expect(v.get().items[0]).toMatchObject({ key: "new", start: 0 });
    });

    it("leaves the view alone when a row of lanes is inserted first", () => {
      const { backing, scrollTo, prepend } = belowHeader(margin, { lanes: 3 });
      scrollTo(60);
      prepend("a", "b", "c");
      expect(backing.y).toBe(60);
    });

    it("keeps the first visible row still once the list's start is scrolled past", () => {
      const { backing, scrollTo, prepend } = belowHeader(margin);
      scrollTo(HEADER + 1);
      prepend("new");
      expect(backing.y).toBe(HEADER + 1 + 54);
    });

    it("keeps the first visible row of lanes still once the list's start is scrolled past", () => {
      const { backing, scrollTo, prepend } = belowHeader(margin, { lanes: 3 });
      scrollTo(HEADER + 60);
      prepend("a", "b", "c");
      expect(backing.y).toBe(HEADER + 60 + 54);
    });

    it("keeps the rows of an end-anchored list still while the header shows", () => {
      const { backing, scrollTo, prepend } = belowHeader(margin, { anchor: "end" });
      scrollTo(60);
      prepend("new");
      expect(backing.y).toBe(60 + 54);
    });
  });

  it("keeps the first row still at offset 0 when nothing is above the list", () => {
    const { v, el, backing, tick } = setup({ count: 100 });
    v.update({ scroller: el, count: 101, key: (i) => (i === 0 ? "new" : "k" + (i - 1)), estimate: 20 });
    tick();
    expect(backing.y).toBe(20);
  });
});

describe("content after the list", () => {
  const withTrailing = (count: number, trailing: number, options: Partial<VirtualizerOptions> = {}) => {
    const t = setup({ count, ...options });
    let shown = t.v.get().total;
    const commit = (): void => {
      shown = t.v.get().total;
      t.backing.y = Math.min(t.backing.y, Math.max(0, shown + trailing - 100));
    };
    define(t.el, { scrollHeight: () => shown + trailing, scrollWidth: () => 300 });
    const frame = (frames = 4): void => {
      for (let i = 0; i < frames; i += 1) {
        t.tick(1);
        commit();
      }
    };
    frame();
    return { ...t, frame, commit };
  };

  it.each([0, 144, 3000])("stays at the scroller's end when the last rows go, %i px after the list", (trailing) => {
    const { v, el, backing, frame, commit } = withTrailing(40, trailing);
    backing.y = 800 + trailing - 100;
    frame();
    v.update({ scroller: el, count: 37, key: (i) => "k" + i, estimate: 20 });
    commit();
    frame();
    expect(backing.y).toBe(740 + trailing - 100);
    expect(v.get().atEnd).toBe(true);
  });

  it.each([144, 3000])("keeps the view at the scroller's end while rows get their first size, %i px after the list", async (trailing) => {
    const { v, backing, frame } = withTrailing(40, trailing);
    backing.y = 800 + trailing - 100;
    frame();
    await resize(mount(v, "k39"), 50);
    frame();
    expect(backing.y).toBe(830 + trailing - 100);
  });

  it("does not move a view that shows the content after the list when a row is appended", () => {
    const { v, el, backing, frame, commit } = withTrailing(40, 3000);
    backing.y = 1500;
    frame();
    v.update({ scroller: el, count: 41, key: (i) => "k" + i, estimate: 20 });
    commit();
    frame();
    expect(backing.y).toBe(1500);
    expect(v.get().atEnd).toBe(false);
  });

  it("does not take a row that overflows the list for content after it", async () => {
    const t = setup({ count: 40, anchor: "end" });
    let overflow = 0;
    define(t.el, { scrollHeight: () => t.v.get().total + overflow, scrollWidth: () => 300 });
    t.tick(4);
    const last = mount(t.v, "k39");
    await resize(last, 20);
    t.tick(4);
    expect(t.backing.y).toBe(700);
    overflow = 30;
    t.tick(1);
    expect(t.v.get().atEnd).toBe(true);
    overflow = 0;
    await resize(last, 50);
    t.tick(1);
    expect(t.backing.y).toBe(730);
  });

  it("scrolls to the scroller's end", () => {
    const { v, backing, frame } = withTrailing(40, 144);
    v.scrollToEnd({ behavior: "instant" });
    frame();
    expect(backing.y).toBe(800 + 144 - 100);
  });
});

describe("end anchoring", () => {
  it("starts at the end, follows appends and streaming growth while at the end", async () => {
    const { v, el, backing, tick } = setup({ count: 20, anchor: "end" });
    expect(backing.y).toBe(300);
    expect(v.get().atEnd).toBe(true);

    v.update({ scroller: el, count: 25, key: (i) => "k" + i, estimate: 20, anchor: "end" });
    tick();
    expect(backing.y).toBe(400);

    const last = mount(v, "k24");
    for (const height of [40, 90, 150]) {
      await resize(last, height);
      tick();
      const distanceFromEnd = v.get().total - (backing.y + 100);
      expect(distanceFromEnd).toBe(0);
    }
  });

  it("stays put on appends and growth while reading history", async () => {
    const { v, el, backing, scrollTo, tick } = setup({ count: 20, anchor: "end" });
    scrollTo(100);
    expect(v.get().atEnd).toBe(false);
    v.update({ scroller: el, count: 25, key: (i) => "k" + i, estimate: 20, anchor: "end" });
    tick();
    expect(backing.y).toBe(100);
    const last = mount(v, "k24");
    await resize(last, 200);
    tick();
    expect(backing.y).toBe(100);
  });
});

describe("scrollToIndex", () => {
  const cases = [
    ["start", 0, 1000],
    ["end", 0, 920],
    ["center", 0, 960],
    ["auto", 0, 920],
    ["auto", 2000, 1000],
    ["auto", 970, 970],
  ] as const;
  for (const [align, from, expected] of cases) {
    it(`aligns ${align} from ${from} to ${expected}`, () => {
      const { v, backing, scrollTo, tick } = setup({ count: 1000 });
      scrollTo(from);
      v.scrollToIndex(50, { align });
      tick();
      expect(backing.y).toBe(expected);
    });
  }

  it("waits for the first size of rows the scroll rendered before it settles", async () => {
    const { v, backing, tick } = setup({ count: 1000 });
    v.scrollToIndex(50, { align: "center" });
    tick(1);
    expect(backing.y).toBe(960);
    // The host renders the new window in the frame that scrolled: its rows are observed and
    // their sizes are not in yet when the next frame would settle the scroll.
    const rows = ["k48", "k49", "k50", "k51"].map((key) => mount(v, key));
    tick(4);
    await resize(rows[1]!, 50);
    tick();
    // k49 grew by 30 above k50, so k50's center moved down by 30.
    expect(backing.y).toBe(990);
  });

  it("keeps the item clear of sticky padding and passes smooth behavior through", () => {
    const { v, el, tick } = setup({ count: 1000, padding: { start: 40 } });
    v.scrollToKey("k50", { align: "start", behavior: "smooth" });
    tick(1);
    expect(el.scrollTo).toHaveBeenLastCalledWith({ top: 960, behavior: "smooth" });
  });
});

describe("scrollers", () => {
  it("measures the list's margin under a window scroller", () => {
    const backing = { x: 0, y: 0 };
    define(window, { scrollX: () => backing.x, scrollY: () => backing.y, innerWidth: () => 300, innerHeight: () => 100 });
    Object.assign(window, scrollFns(backing));
    const list = document.createElement("div");
    document.body.append(list);
    list.getBoundingClientRect = () => new DOMRect(0, 300 - backing.y, 300, 20_000);
    const loop = createManualFrameLoop();
    const v = createVirtualizer({ scroller: window, element: list, count: 1000, key: (i) => "k" + i, estimate: 20, overscan: 0, frame: loop });
    live.push(v);
    backing.y = 800;
    loop.request();
    loop.advance(16);
    // 300 px of page above the list: the window's 800 is the list's 500.
    expect(v.get().range).toMatchObject({ start: 25, end: 30 });
    expect(v.source.origin()).toEqual({ x: 0, y: -500 });
    v.scrollToIndex(40, { align: "start" });
    loop.request();
    loop.advance(16);
    expect(backing.y).toBe(1100);
  });

  it("renders nothing while the list is below the viewport", () => {
    const backing = { x: 0, y: 0 };
    const el = stubElement(backing);
    const list = document.createElement("div");
    document.body.append(list);
    list.getBoundingClientRect = () => new DOMRect(0, 300 - backing.y, 300, 20_000);
    const loop = createManualFrameLoop();
    const v = createVirtualizer({ scroller: el, element: list, count: 1000, key: (i) => "k" + i, estimate: 20, overscan: 0, frame: loop });
    live.push(v);
    loop.request();
    loop.advance(16);
    expect(v.get().items).toEqual([]);
    backing.y = 250;
    loop.request();
    loop.advance(16);
    expect(v.get().range).toMatchObject({ start: 0, end: 5 });
    expect(v.get().items.map((item) => item.key)).toEqual(["k0", "k1", "k2", "k3", "k4"]);
  });

  it("remeasures the list margin when options update after layout movement", () => {
    const backing = { x: 0, y: 0 };
    const el = stubElement(backing);
    const list = document.createElement("div");
    document.body.append(list);
    let top = 300;
    list.getBoundingClientRect = () => new DOMRect(0, top - backing.y, 300, 20_000);
    const loop = createManualFrameLoop();
    const options = { scroller: el, element: list, count: 1000, key: (i: number) => "k" + i, estimate: 20, overscan: 0, frame: loop } as const;
    const v = createVirtualizer(options);
    live.push(v);
    loop.request();
    loop.advance(16);
    expect(v.get().items).toEqual([]);
    top = 90;
    v.update(options);
    loop.request();
    loop.advance(16);
    expect(v.get().items.length).toBeGreaterThan(0);
  });

  it("binds a lazy scroller after the commit that creates it", async () => {
    const backing = { x: 0, y: 0 };
    const el = stubElement(backing);
    let current: HTMLElement | null = null;
    const list = document.createElement("div");
    document.body.append(list);
    list.getBoundingClientRect = () => new DOMRect(0, 300 - backing.y, 300, 20_000);
    const loop = createManualFrameLoop();
    const options = {
      scroller: () => current,
      element: list,
      count: 1000,
      key: (i: number) => "k" + i,
      estimate: 20,
      overscan: 0,
      initialRect: { width: 300, height: 100 },
      frame: loop,
    } as const;
    const v = createVirtualizer(options);
    live.push(v);
    expect(v.get().items.length).toBeGreaterThan(0);
    v.update(options);
    current = el;
    v.connect();
    loop.advance(16);
    expect(v.get().items).toEqual([]);
  });

  it("follows a real scroll event on the document frame", async () => {
    const backing = { x: 0, y: 0 };
    const el = stubElement(backing);
    const v = createVirtualizer({ scroller: () => el, count: 1000, key: (i) => "k" + i, estimate: 20, overscan: 0 });
    live.push(v);
    backing.y = 2000;
    el.dispatchEvent(new Event("scroll"));
    await new Promise((done) => setTimeout(done, 60));
    expect(v.get().range.start).toBe(100);
  });

  it("windows a grid with a row and a column virtualizer on one scroller", () => {
    const backing = { x: 0, y: 0 };
    const el = stubElement(backing);
    const loop = createManualFrameLoop();
    const base = { scroller: el, frame: loop, overscan: 0 } as const;
    const rows = createVirtualizer({ ...base, count: 10_000, key: (i) => "r" + i, estimate: 25 });
    const cols = createVirtualizer({ ...base, axis: "x", count: 500, key: (i) => "c" + i, estimate: (i) => (i === 0 ? 120 : 60), sticky: [0] });
    live.push(rows, cols);
    backing.x = 1200;
    backing.y = 5000;
    loop.request();
    loop.advance(16);
    expect(rows.get().range).toMatchObject({ start: 200, end: 204 });
    // Column 0 is 120 wide, so 1200 is column 19 (120 + 18 * 60 = 1200).
    expect(cols.get().range).toMatchObject({ start: 19, end: 24 });
    expect(cols.get().items[0]).toMatchObject({ index: 0, sticky: true });
    expect(scrollerOf(el)).toBe(scrollerOf(el));
  });
});

describe("source", () => {
  it("exposes every row as a track whose offsets are the Fenwick offsets", async () => {
    const { v, tick } = setup({ count: 50, gap: 4 });
    const el = mount(v, "k2");
    await resize(el, 33);
    tick();
    const track = v.source.track();
    const index = createSizeIndex({ count: 50, estimate: (i) => (i === 2 ? 33 : 20) + (i < 49 ? 4 : 0) });
    expect(track.count).toBe(50);
    expect(track.total).toBe(index.total());
    for (const i of [0, 1, 2, 3, 49]) expect(track.startOf(i)).toBe(index.offsetOf(i));
    expect(track.sizeOf(2)).toBe(33);
    expect([track.keyAt(3), track.indexOf("k3"), track.indexOf("nope")]).toEqual(["k3", 3, -1]);
    expect(track.indexAt(index.offsetOf(10) + 1)).toBe(10);
    expect(v.source.track()).toBe(track);
    await resize(el, 40);
    tick();
    expect(v.source.track().version).not.toBe(track.version);
  });

  it("reveals a slot with the smallest scroll", () => {
    const { v, backing, tick } = setup({ count: 1000 });
    v.source.reveal(10);
    tick();
    expect(backing.y).toBe(120);
  });
});

describe("edges", () => {
  it("does not report reach callbacks for a list still below the viewport", () => {
    const onReachStart = vi.fn();
    const onReachEnd = vi.fn();
    const backing = { x: 0, y: 0 };
    const el = stubElement(backing);
    const list = document.createElement("div");
    document.body.append(list);
    list.getBoundingClientRect = () => new DOMRect(0, 300 - backing.y, 300, 20_000);
    const loop = createManualFrameLoop();
    const v = createVirtualizer({ scroller: el, element: list, count: 1000, key: (i) => "k" + i, estimate: 20, overscan: 0, frame: loop, onReachStart, onReachEnd });
    live.push(v);
    loop.request();
    loop.advance(16);
    expect(onReachStart).not.toHaveBeenCalled();
    expect(onReachEnd).not.toHaveBeenCalled();
    backing.y = 250;
    loop.request();
    loop.advance(16);
    expect(onReachStart).toHaveBeenCalledTimes(1);
    expect(onReachEnd).not.toHaveBeenCalled();
    backing.y = 20_200;
    loop.request();
    loop.advance(16);
    expect(onReachEnd).toHaveBeenCalledTimes(1);
  });

  it("calls onReachStart once per count change", () => {
    const onReachStart = vi.fn();
    const { v, el, scrollTo } = setup({ count: 100, onReachStart });
    expect(onReachStart).toHaveBeenCalledTimes(1);
    scrollTo(1000);
    scrollTo(0);
    expect(onReachStart).toHaveBeenCalledTimes(1);
    v.update({ scroller: el, count: 120, key: (i) => "k" + i, estimate: 20, onReachStart });
    scrollTo(0);
    expect(onReachStart).toHaveBeenCalledTimes(2);
  });
});
