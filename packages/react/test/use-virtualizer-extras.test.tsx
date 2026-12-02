import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { withStickyIndices } from "@bevelo/virtual";
import type { RangeExtractor } from "@bevelo/virtual";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { useVirtualizer, useWindowVirtualizer } from "../src/virtual";
import type { ReactVirtualizer } from "../src/virtual";
import type { VirtualizerFollowOnAppend } from "@bevelo/virtual";

let root: Root | undefined;
afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

interface HarnessProps {
  count?: number;
  itemSize?: number;
  lanes?: number;
  horizontal?: boolean;
  scrollMargin?: number;
  rangeExtractor?: RangeExtractor;
  anchorTo?: "start" | "end";
  followOnAppend?: VirtualizerFollowOnAppend;
  scrollEndThreshold?: number;
  onReady?: (virtualizer: ReactVirtualizer) => void;
}

function Harness(props: HarnessProps): React.ReactElement {
  const scroller = useRef<HTMLDivElement | null>(null);
  const virtualizer = useVirtualizer({
    count: props.count ?? 100,
    getScrollElement: () => scroller.current,
    estimateSize: () => props.itemSize ?? 20,
    ...(props.lanes === undefined ? {} : { lanes: props.lanes }),
    ...(props.horizontal === undefined ? {} : { horizontal: props.horizontal }),
    ...(props.scrollMargin === undefined ? {} : { scrollMargin: props.scrollMargin }),
    ...(props.rangeExtractor === undefined ? {} : { rangeExtractor: props.rangeExtractor }),
    ...(props.anchorTo === undefined ? {} : { anchorTo: props.anchorTo }),
    ...(props.followOnAppend === undefined ? {} : { followOnAppend: props.followOnAppend }),
    ...(props.scrollEndThreshold === undefined
      ? {}
      : { scrollEndThreshold: props.scrollEndThreshold }),
  });
  props.onReady?.(virtualizer);
  return createElement("div", {
    ref: (node: HTMLDivElement | null) => {
      scroller.current = node;
      if (node !== null) {
        Object.defineProperty(node, "clientHeight", { configurable: true, value: 100 });
        Object.defineProperty(node, "clientWidth", { configurable: true, value: 100 });
      }
    },
    "data-testid": "scroller",
  });
}

/**
 * Lets one frame run.
 *
 * The hook batches scroll through `createScheduler`, which uses `requestAnimationFrame` when
 * it exists and a timeout otherwise. jsdom has rAF but does not tick it on its own, so a test
 * that dispatched a scroll and asserted immediately would read the pre-scroll window.
 */
async function frame(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
}

function ready(props: HarnessProps = {}): ReactVirtualizer {
  let virtualizer: ReactVirtualizer | undefined;
  mount(createElement(Harness, { ...props, onReady: (value) => { virtualizer = value; } }));
  if (virtualizer === undefined) throw new Error("the hook did not return");
  return virtualizer;
}

/** The scroller belonging to the most recent mount, not any leftover one. */
function scrollerOf(host: HTMLElement): HTMLElement {
  const element = host.querySelector('[data-testid="scroller"]');
  if (!(element instanceof HTMLElement)) throw new Error("no scroller was rendered");
  return element;
}

/** Mounts and returns both, so a test can scroll the element its own hook is bound to. */
function mountReady(props: HarnessProps = {}): { virtualizer: ReactVirtualizer; scroller: HTMLElement } {
  let virtualizer: ReactVirtualizer | undefined;
  const host = mount(createElement(Harness, { ...props, onReady: (value) => { virtualizer = value; } }));
  if (virtualizer === undefined) throw new Error("the hook did not return");
  return { virtualizer, scroller: scrollerOf(host) };
}

describe("placed items", () => {
  it("a lane's start is its row's offset, not the window's", () => {
    const virtualizer = ready({ count: 30, itemSize: 20, lanes: 3 });
    const items = virtualizer.getVirtualItems();
    // Items 0, 1 and 2 are row 0 at 0; 3, 4 and 5 are row 1 at 20.
    expect(items.slice(0, 3).map((item) => item.start)).toEqual([0, 0, 0]);
    expect(items.slice(3, 6).map((item) => item.start)).toEqual([20, 20, 20]);
    expect(items.slice(0, 3).map((item) => item.lane)).toEqual([0, 1, 2]);
  });

  it("a row reports the tallest measured member", () => {
    let virtualizer: ReactVirtualizer | undefined;
    const host = mount(createElement(Harness, { count: 9, itemSize: 20, lanes: 3, onReady: (value) => { virtualizer = value; } }));
    const scroller = host.querySelector('[data-testid="scroller"]') as HTMLElement;
    const row = document.createElement("div");
    row.dataset["index"] = "1";
    Object.defineProperty(row, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ x: 0, y: 0, width: 0, height: 70, top: 0, left: 0, right: 0, bottom: 70 }),
    });
    scroller.append(row);
    act(() => {
      virtualizer?.measureElement(row);
    });
    const items = virtualizer?.getVirtualItems() ?? [];
    expect(items[0]?.size).toBe(70);
    expect(items[1]?.size).toBe(70);
    expect(items[3]?.start).toBe(70);
  });

  it("horizontal windows on the width", () => {
    const virtualizer = ready({ count: 100, itemSize: 50, horizontal: true });
    // A 100px-wide viewport of 50px items is two of them, plus the default overscan.
    expect(virtualizer.getTotalSize()).toBe(5000);
    expect(virtualizer.getVirtualItems().length).toBeGreaterThan(0);
  });

  it("the handle is one object across renders", () => {
    // A host captures the handle once — in an effect, an event handler, a memoised child — and
    // asks it later. A fresh object per render makes that capture answer from the render it was
    // made in, which is the bug this pins. A window-after-scroll assertion does not catch it:
    // with a stable *ref* the captured object still reads the latest state either way, so the
    // test has to compare identities across renders.
    const handles: ReactVirtualizer[] = [];
    function Counting(): React.ReactElement {
      const scroller = useRef<HTMLDivElement | null>(null);
      const virtualizer = useVirtualizer({
        count: 100,
        getScrollElement: () => scroller.current,
        estimateSize: () => 20,
      });
      handles.push(virtualizer);
      return createElement("div", { ref: scroller });
    }
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root?.render(createElement(Counting));
    });
    act(() => {
      root?.render(createElement(Counting));
    });
    act(() => {
      root?.render(createElement(Counting));
    });
    expect(handles.length).toBeGreaterThan(1);
    expect(new Set(handles).size).toBe(1);
  });

  it("offsetOf and indexAt agree", () => {
    const virtualizer = ready({ count: 1000, itemSize: 20 });
    expect(virtualizer.offsetOf(10)).toBe(200);
    expect(virtualizer.indexAt(200)).toBe(10);
  });
});

describe("rangeExtractor", () => {
  it("keeps a pinned row mounted outside the window", async () => {
    const { virtualizer, scroller } = mountReady({
      count: 1000,
      itemSize: 20,
      rangeExtractor: withStickyIndices([0]),
    });
    // The engine binds after mount, so scroll the host and let the frame run.
    act(() => {
      scroller.scrollTop = 500;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await frame();
    const items = virtualizer.getVirtualItems();
    expect(items[0]?.index).toBe(0);
    // Everything else is the window, and the answer is ascending.
    const indices = items.map((item) => item.index);
    expect(indices).toEqual([...indices].sort((left, right) => left - right));
    expect(indices).toContain(25);
  });

  it("a pinned row reports its real offset, not the window's", async () => {
    const { virtualizer, scroller } = mountReady({
      count: 1000,
      itemSize: 20,
      rangeExtractor: withStickyIndices([0]),
    });
    act(() => {
      scroller.scrollTop = 500;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await frame();
    const items = virtualizer.getVirtualItems();
    // Row 0 is at zero even though the window is at 480 (500 less the default overscan of
    // one row). The pinned row's offset comes from the engine, not from the window.
    expect(items[0]?.start).toBe(0);
    expect(items.find((item) => item.index === 25)?.start).toBe(500);
  });

  it("normalises a host extractor's duplicates and out-of-range indices", () => {
    let virtualizer: ReactVirtualizer | undefined;
    mount(
      createElement(Harness, {
        count: 10,
        itemSize: 20,
        rangeExtractor: () => [0, 0, 99, -1, 1.5, 1],
        onReady: (value) => { virtualizer = value; },
      }),
    );
    expect(virtualizer?.getVirtualItems().map((item) => item.index)).toEqual([0, 1]);
  });

  it("without an extractor the items are exactly the window", () => {
    const virtualizer = ready({ count: 100, itemSize: 20 });
    const items = virtualizer.getVirtualItems();
    const start = items[0]?.index ?? 0;
    expect(items.map((item) => item.index)).toEqual(
      Array.from({ length: items.length }, (_, offset) => start + offset),
    );
  });
});

describe("scrollMargin", () => {
  it("shifts the window by the margin", async () => {
    const { virtualizer: withMargin, scroller } = mountReady({ count: 100, itemSize: 20, scrollMargin: 100 });
    act(() => {
      scroller.scrollTop = 300;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await frame();
    // 300 in the scroller is 200 into the list, which is row 10. The default overscan puts the
    // window one row above it, so the first rendered item is 9 and row 10 starts at 200.
    const items = withMargin.getVirtualItems();
    expect(items[0]?.index).toBe(9);
    expect(items.find((item) => item.index === 10)?.start).toBe(200);
  });
});

describe("end anchoring", () => {
  it("isAtEnd, getDistanceFromEnd and scrollToEnd delegate to the engine", async () => {
    const { virtualizer, scroller } = mountReady({ count: 100, itemSize: 20 });
    // 100 rows of 20 in a 100px viewport: total 2000, scrollable 1900.
    act(() => {
      scroller.scrollTop = 1900;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await frame();
    expect(virtualizer.getDistanceFromEnd()).toBe(0);
    expect(virtualizer.isAtEnd()).toBe(true);

    act(() => {
      scroller.scrollTop = 0;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await frame();
    expect(virtualizer.getDistanceFromEnd()).toBe(1900);
    expect(virtualizer.isAtEnd()).toBe(false);

    act(() => {
      virtualizer.scrollToEnd();
    });
    expect(scroller.scrollTop).toBe(1900);
    expect(virtualizer.isAtEnd()).toBe(true);
  });

  it("followOnAppend keeps a pinned chat at the newest row across a count change", async () => {
    let virtualizer: ReactVirtualizer | undefined;
    const host = mount(
      createElement(Harness, {
        count: 10,
        itemSize: 20,
        followOnAppend: true,
        onReady: (value) => { virtualizer = value; },
      }),
    );
    const scroller = scrollerOf(host);
    // 10 rows of 20 in a 100px viewport: scrollable 100. Park at the end.
    act(() => {
      scroller.scrollTop = 100;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await frame();
    expect(virtualizer?.isAtEnd()).toBe(true);

    // Ten more messages arrive: a re-render, not a scroll. The hook's count effect
    // asks the engine to update, and the follow moves the scroller to the new max
    // (20 rows = 400 total, 300 scrollable).
    act(() => {
      root?.render(
        createElement(Harness, {
          count: 20,
          itemSize: 20,
          followOnAppend: true,
          onReady: (value) => { virtualizer = value; },
        }),
      );
    });
    await frame();
    expect(scroller.scrollTop).toBe(300);
    expect(virtualizer?.isAtEnd()).toBe(true);
    expect(virtualizer?.getTotalSize()).toBe(400);
  });

  it("an append does not follow a reader who scrolled into history", async () => {
    let virtualizer: ReactVirtualizer | undefined;
    const host = mount(
      createElement(Harness, {
        count: 10,
        itemSize: 20,
        followOnAppend: true,
        onReady: (value) => { virtualizer = value; },
      }),
    );
    const scroller = scrollerOf(host);
    act(() => {
      scroller.scrollTop = 0;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await frame();
    expect(virtualizer?.isAtEnd()).toBe(false);

    act(() => {
      root?.render(
        createElement(Harness, {
          count: 20,
          itemSize: 20,
          followOnAppend: true,
          onReady: (value) => { virtualizer = value; },
        }),
      );
    });
    await frame();
    expect(scroller.scrollTop).toBe(0);
  });
});

describe("useWindowVirtualizer", () => {
  function WindowHarness(props: { count: number; onReady?: (virtualizer: ReactVirtualizer) => void }): React.ReactElement {
    const virtualizer = useWindowVirtualizer({ count: props.count, estimateSize: () => 30 });
    props.onReady?.(virtualizer);
    return createElement("div", { "data-testid": "page" });
  }

  it("binds to the document and reports a total", () => {
    let virtualizer: ReactVirtualizer | undefined;
    mount(createElement(WindowHarness, { count: 200, onReady: (value) => { virtualizer = value; } }));
    expect(virtualizer?.getTotalSize()).toBe(6000);
    expect(virtualizer?.getVirtualItems().length).toBeGreaterThan(0);
    expect(virtualizer?.offsetOf(0)).toBe(0);
  });

  it("reports document-relative geometry", () => {
    let virtualizer: ReactVirtualizer | undefined;
    mount(createElement(WindowHarness, { count: 200, onReady: (value) => { virtualizer = value; } }));
    // jsdom has no layout, so the page cannot scroll and an assertion about `scrollTop` would
    // be about jsdom rather than about this hook. What the hook owns is the *geometry*: rows
    // in document coordinates, which is what a host positions against.
    expect(virtualizer?.offsetOf(50)).toBe(1500);
    expect(virtualizer?.indexAt(1500)).toBe(50);
    expect(virtualizer?.getVirtualItems().length).toBeGreaterThan(0);
  });

  it("does not throw when the page cannot scroll", () => {
    let virtualizer: ReactVirtualizer | undefined;
    mount(createElement(WindowHarness, { count: 200, onReady: (value) => { virtualizer = value; } }));
    expect(() => {
      act(() => {
        virtualizer?.scrollToIndex(50);
        virtualizer?.scrollToOffset(300);
        virtualizer?.measure();
      });
    }).not.toThrow();
  });
});
