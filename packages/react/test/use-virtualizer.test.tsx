import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { useVirtualizer } from "../src/virtual";
import type { ReactVirtualizer } from "../src/virtual";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

function Harness(props: {
  count: number;
  itemSize?: number;
  lanes?: number;
  onReady?: (virtualizer: ReactVirtualizer) => void;
}): React.ReactElement {
  const scroller = useRef<HTMLDivElement | null>(null);
  const virtualizer = useVirtualizer({
    count: props.count,
    getScrollElement: () => scroller.current,
    estimateSize: () => props.itemSize ?? 20,
    ...(props.lanes === undefined ? {} : { lanes: props.lanes }),
  });
  props.onReady?.(virtualizer);
  return createElement("div", {
    ref: (node: HTMLDivElement | null) => {
      scroller.current = node;
      if (node !== null) {
        Object.defineProperty(node, "clientHeight", { configurable: true, value: 100 });
      }
    },
    "data-testid": "scroller",
  });
}

describe("useVirtualizer", () => {
  it("reports a window once it has a scroller", () => {
    let virtualizer: ReactVirtualizer | undefined;
    mount(createElement(Harness, { count: 100, onReady: (value) => { virtualizer = value; } }));
    // Two effects deep: the ref runs, then the virtualizer binds and asks for its first window.
    expect(virtualizer).toBeDefined();
    expect(typeof virtualizer?.getTotalSize()).toBe("number");
  });

  it("total size is count times the estimate before anything is measured", () => {
    let virtualizer: ReactVirtualizer | undefined;
    mount(createElement(Harness, { count: 50, itemSize: 20, onReady: (value) => { virtualizer = value; } }));
    expect(virtualizer?.getTotalSize()).toBe(1000);
  });

  it("a multi-lane list divides the rows", () => {
    let virtualizer: ReactVirtualizer | undefined;
    mount(createElement(Harness, { count: 30, itemSize: 20, lanes: 3, onReady: (value) => { virtualizer = value; } }));
    // Ten rows of 20.
    expect(virtualizer?.getTotalSize()).toBe(200);
  });

  it("reports lane and start per item", () => {
    let virtualizer: ReactVirtualizer | undefined;
    mount(createElement(Harness, { count: 9, itemSize: 20, lanes: 3, onReady: (value) => { virtualizer = value; } }));
    const items = virtualizer?.getVirtualItems() ?? [];
    expect(items.length).toBeGreaterThan(0);
    const first = items[0];
    expect(first?.lane).toBe(0);
    // Items 0, 1, 2 share a row, so the first three start at the same offset.
    const sameRow = items.slice(0, 3).map((item) => item.start);
    expect(new Set(sameRow).size).toBe(1);
  });

  it("measureElement records a row's real height", () => {
    let virtualizer: ReactVirtualizer | undefined;
    const host = mount(createElement(Harness, { count: 100, onReady: (value) => { virtualizer = value; } }));
    const scroller = host.querySelector('[data-testid="scroller"]') as HTMLElement;
    const row = document.createElement("div");
    row.dataset["index"] = "3";
    Object.defineProperty(row, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ x: 0, y: 0, width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64 }),
    });
    scroller.append(row);
    act(() => {
      virtualizer?.measureElement(row);
    });
    // A measured row changes the total: 100 rows of 20 is 2000, plus 44 for this one.
    expect(virtualizer?.getTotalSize()).toBe(2044);
  });

  it("forget drops one measurement", () => {
    let virtualizer: ReactVirtualizer | undefined;
    const host = mount(createElement(Harness, { count: 10, onReady: (value) => { virtualizer = value; } }));
    const scroller = host.querySelector('[data-testid="scroller"]') as HTMLElement;
    const row = document.createElement("div");
    row.dataset["key"] = "row-2";
    row.dataset["index"] = "2";
    Object.defineProperty(row, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ x: 0, y: 0, width: 100, height: 50, top: 0, left: 0, right: 100, bottom: 50 }),
    });
    scroller.append(row);
    act(() => {
      virtualizer?.measureElement(row);
    });
    const measured = virtualizer?.getTotalSize();
    act(() => {
      virtualizer?.forget("row-2");
    });
    expect(virtualizer?.getTotalSize()).toBeLessThan(measured ?? 0);
  });

  it("measure() re-runs the window", () => {
    let virtualizer: ReactVirtualizer | undefined;
    mount(createElement(Harness, { count: 10, onReady: (value) => { virtualizer = value; } }));
    expect(() => virtualizer?.measure()).not.toThrow();
  });

  it("measureElement with a null element is a no-op", () => {
    let virtualizer: ReactVirtualizer | undefined;
    mount(createElement(Harness, { count: 10, onReady: (value) => { virtualizer = value; } }));
    expect(() => virtualizer?.measureElement(null)).not.toThrow();
  });

  it("scrollToIndex moves without throwing", () => {
    let virtualizer: ReactVirtualizer | undefined;
    mount(createElement(Harness, { count: 100, onReady: (value) => { virtualizer = value; } }));
    expect(() => virtualizer?.scrollToIndex(50, "center")).not.toThrow();
  });

  it("does not infinite-loop when measureElement is passed as an inline ref callback", () => {
    let renders = 0;
    function InlineRefHarness(): React.ReactElement {
      renders += 1;
      const scroller = useRef<HTMLDivElement | null>(null);
      const virtualizer = useVirtualizer({
        count: 5,
        getScrollElement: () => scroller.current,
        estimateSize: () => 20,
      });
      return createElement(
        "div",
        { ref: scroller },
        createElement(
          "div",
          {
            "data-index": "0",
            ref: (el: HTMLDivElement | null) => virtualizer.measureElement(el),
          },
          "row 0",
        ),
      );
    }

    mount(createElement(InlineRefHarness));
    expect(renders).toBeLessThanOrEqual(4);
  });
});
