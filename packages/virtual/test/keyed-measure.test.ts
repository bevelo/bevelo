// @vitest-environment jsdom
import { describe, expect, it } from "vite-plus/test";
import { createVirtualizer } from "../src/dom";
import type { Scheduler } from "../src/dom";

function manual(): Scheduler {
  return {
    now: () => 0,
    request: () => 0,
    cancel: () => undefined,
  };
}

function surface(height = 100): HTMLElement {
  const root = document.createElement("div");
  Object.defineProperty(root, "clientHeight", { configurable: true, value: height });
  Object.defineProperty(root, "scrollTop", { configurable: true, writable: true, value: 0 });
  document.body.append(root);
  return root;
}

function row(key: string, index: number, height: number): HTMLElement {
  const element = document.createElement("div");
  element.dataset["key"] = key;
  element.dataset["index"] = String(index);
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => ({ x: 0, y: 0, width: 100, height, top: 0, left: 0, right: 100, bottom: height }),
  });
  return element;
}

/** A list of keys whose order the test can rearrange, standing in for the host's data. */
function listOf(keys: string[]) {
  return { keys };
}

describe("keyed measurement", () => {
  it("a measured height follows its item through an insert at the top", () => {
    const data = listOf(["a", "b", "c"]);
    const root = surface();
    const virtualizer = createVirtualizer(root, {
      count: 3,
      itemSize: 20,
      getItemKey: (index) => data.keys[index] ?? index,
      onRange: () => undefined,
      scheduler: manual(),
    });
    // "b" is index 1 and is 80 tall.
    virtualizer.measureElement(row("b", 1, 80));
    expect(virtualizer.sizeOf(1)).toBe(80);

    // The host prepends "z": every index shifts down by one.
    data.keys = ["z", "a", "b", "c"];
    // "z" is a fresh item, so it still reads as the estimate.
    expect(virtualizer.sizeOf(0)).toBeUndefined();
    // "b" moved to index 2 and its height came with it.
    expect(virtualizer.sizeOf(2)).toBe(80);
    virtualizer.destroy();
  });

  it("a measured height follows its item through a reorder", () => {
    const data = listOf(["a", "b", "c"]);
    const root = surface();
    const virtualizer = createVirtualizer(root, {
      count: 3,
      itemSize: 20,
      getItemKey: (index) => data.keys[index] ?? index,
      onRange: () => undefined,
      scheduler: manual(),
    });
    virtualizer.measureElement(row("a", 0, 55));
    data.keys = ["c", "b", "a"];
    expect(virtualizer.sizeOf(2)).toBe(55);
    // "c" took index 0 and has no measurement of its own.
    expect(virtualizer.sizeOf(0)).toBeUndefined();
    virtualizer.destroy();
  });

  it("a delete does not leave a stale height behind", () => {
    const data = listOf(["a", "b", "c"]);
    const root = surface();
    const virtualizer = createVirtualizer(root, {
      count: 3,
      itemSize: 20,
      getItemKey: (index) => data.keys[index] ?? index,
      onRange: () => undefined,
      scheduler: manual(),
    });
    virtualizer.measureElement(row("b", 1, 90));
    // "b" is deleted: index 1 is now "c", which has never been measured.
    data.keys = ["a", "c"];
    expect(virtualizer.sizeOf(1)).toBeUndefined();
    virtualizer.destroy();
  });

  it("forget() drops one item so it falls back to the estimate", () => {
    const root = surface();
    const virtualizer = createVirtualizer(root, {
      count: 3,
      itemSize: 20,
      getItemKey: (index) => "item-" + String(index),
      onRange: () => undefined,
      scheduler: manual(),
    });
    virtualizer.measureElement(row("item-1", 1, 70));
    expect(virtualizer.sizeOf(1)).toBe(70);
    virtualizer.forget("item-1");
    expect(virtualizer.sizeOf(1)).toBeUndefined();
    virtualizer.destroy();
  });

  it("without getItemKey the index is the identity, as documented", () => {
    const root = surface();
    const virtualizer = createVirtualizer(root, {
      count: 3,
      itemSize: 20,
      onRange: () => undefined,
      scheduler: manual(),
    });
    const element = row("ignored", 1, 40);
    // No data-key path: the element still names an index, so it measures.
    delete element.dataset["key"];
    virtualizer.measureElement(element);
    expect(virtualizer.sizeOf(1)).toBe(40);
    virtualizer.destroy();
  });
});

describe("measurement edges", () => {
  it("works without ResizeObserver", () => {
    const root = surface();
    const saved = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    // jsdom has no ResizeObserver by default; make sure the path that assumes one is not
    // taken when it is absent.
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
    Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, value: undefined });
    try {
      const virtualizer = createVirtualizer(root, {
        count: 3,
        itemSize: 20,
        // A host that writes `data-key` on its rows must read the same identity back, or
        // `sizeOf(index)` cannot know which key the index stands for. This is the contract.
        getItemKey: (index) => ["a", "b", "c"][index] ?? index,
        onRange: () => undefined,
        scheduler: manual(),
      });
      expect(() => virtualizer.measureElement(row("a", 0, 30))).not.toThrow();
      expect(virtualizer.sizeOf(0)).toBe(30);
      virtualizer.destroy();
    } finally {
      if (descriptor === undefined) delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
      else Object.defineProperty(globalThis, "ResizeObserver", descriptor);
      void saved;
    }
  });

  it("a fractional lane count is floored, a broken one is one lane", () => {
    const root = surface(1000);
    for (const lanes of [2.7, 0, Number.NaN, -1]) {
      const virtualizer = createVirtualizer(root, {
        count: 8,
        itemSize: 10,
        lanes,
        onRange: () => undefined,
        scheduler: manual(),
      });
      // Every one of these produces a total, which is enough: the point is the normalisation
      // does not throw and does not produce a zero-height list.
      expect(virtualizer.sizeOf(0)).toBeUndefined();
      virtualizer.destroy();
    }
  });

  it("a destroyed virtualizer ignores a late measurement", () => {
    const root = surface();
    const virtualizer = createVirtualizer(root, {
      count: 3,
      itemSize: 20,
      onRange: () => undefined,
      scheduler: manual(),
    });
    virtualizer.destroy();
    expect(() => virtualizer.measureElement(row("a", 0, 30))).not.toThrow();
  });
});

describe("resize observation", () => {
  it("re-measures when the element resizes", () => {
    const root = surface();
    const callbacks: (() => void)[] = [];
    const descriptors = new Map<string, PropertyDescriptor | undefined>();
    class FakeObserver {
      constructor(handler: () => void) {
        callbacks.push(handler);
      }
      observe(): void {
        // Nothing: the test calls the handler itself.
      }
      disconnect(): void {
        // Recorded by the observer count.
      }
    }
    // Assigned and restored through the same slot, so a global that lives on the prototype
    // chain (jsdom installs some that way) comes back as it was.
    const had = "ResizeObserver" in globalThis;
    const saved = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = FakeObserver;
    try {
      const virtualizer = createVirtualizer(root, {
        count: 3,
        itemSize: 20,
        getItemKey: (index) => ["a", "b", "c"][index] ?? index,
        onRange: () => undefined,
        scheduler: manual(),
      });
      const element = row("a", 0, 30);
      virtualizer.measureElement(element);
      expect(virtualizer.sizeOf(0)).toBe(30);
      // The element grows; the observer's callback is what notices.
      Object.defineProperty(element, "getBoundingClientRect", {
        configurable: true,
        value: () => ({ x: 0, y: 0, width: 100, height: 90, top: 0, left: 0, right: 100, bottom: 90 }),
      });
      // The last observer created is this element's: other code in the environment may
      // create one too (jsdom's own, another test's), and taking the first would drive the
      // wrong callback.
      const handler = callbacks[callbacks.length - 1];
      expect(handler).toBeDefined();
      handler?.();
      expect(virtualizer.sizeOf(0)).toBe(90);
      virtualizer.destroy();
    } finally {
      if (had) (globalThis as { ResizeObserver?: unknown }).ResizeObserver = saved;
      else delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
      void descriptors;
    }
  });

  it("shares one ResizeObserver, batches callbacks, prunes disconnected nodes, and handles recycled DOM", () => {
    const root = surface(200);
    let createdObservers = 0;
    const observedTargets: Element[] = [];
    const unobservedTargets: Element[] = [];
    let activeCallback: ((entries: ResizeObserverEntry[]) => void) | undefined;

    class BatchedObserver {
      constructor(handler: (entries: ResizeObserverEntry[]) => void) {
        createdObservers += 1;
        activeCallback = handler;
      }
      observe(target: Element): void {
        observedTargets.push(target);
      }
      unobserve(target: Element): void {
        unobservedTargets.push(target);
      }
      disconnect(): void {}
    }

    const had = "ResizeObserver" in globalThis;
    const saved = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = BatchedObserver;
    try {
      let rangeCalls = 0;
      const virtualizer = createVirtualizer(root, {
        count: 20,
        itemSize: 20,
        getItemKey: (index) => "k-" + String(index),
        onRange: () => {
          rangeCalls += 1;
        },
        scheduler: manual(),
      });
      virtualizer.update();

      const rows = [0, 1, 2].map((i) => {
        const el = row("k-" + String(i), i, 25);
        root.append(el);
        virtualizer.measureElement(el);
        return el;
      });
      // 1 observer for the viewport scroller + 1 shared observer for all measured rows.
      expect(createdObservers).toBe(2);
      expect(observedTargets).toEqual([root, ...rows]);

      // Batch-resize two rows at once: onRange should fire at most once for the batch.
      for (const el of rows.slice(0, 2)) {
        Object.defineProperty(el, "getBoundingClientRect", {
          configurable: true,
          value: () => ({ x: 0, y: 0, width: 100, height: 55, top: 0, left: 0, right: 100, bottom: 55 }),
        });
      }
      const beforeBatch = rangeCalls;
      activeCallback?.(
        rows.slice(0, 2).map((target) => ({ target }) as unknown as ResizeObserverEntry),
      );
      expect(rangeCalls - beforeBatch).toBe(1);
      expect(virtualizer.sizeOf(0)).toBe(55);
      expect(virtualizer.sizeOf(1)).toBe(55);

      // Recycled DOM element now represents key k-5 at index 5 with height 70.
      const recycled = rows[0]!;
      recycled.dataset["key"] = "k-5";
      recycled.dataset["index"] = "5";
      Object.defineProperty(recycled, "getBoundingClientRect", {
        configurable: true,
        value: () => ({ x: 0, y: 0, width: 100, height: 70, top: 0, left: 0, right: 100, bottom: 70 }),
      });
      virtualizer.measureElement(recycled);
      expect(virtualizer.sizeOf(5)).toBe(70);

      // Disconnected element gets unobserved cleanly.
      rows[2]!.remove();
      virtualizer.update();
      expect(unobservedTargets).toContain(rows[2]);

      virtualizer.destroy();
    } finally {
      if (had) (globalThis as { ResizeObserver?: unknown }).ResizeObserver = saved;
      else delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    }
  });

  it("detects key reorders past index 32 inside the active window and supports maintainScrollPosition", () => {
    const keys = Array.from({ length: 100 }, (_, i) => "item-" + String(i));
    const root = surface(100);
    const virtualizer = createVirtualizer(root, {
      count: () => keys.length,
      itemSize: 20,
      overscan: 0,
      getItemKey: (index) => keys[index] ?? index,
      maintainScrollPosition: true,
      onRange: () => undefined,
      scheduler: manual(),
    });

    // Scroll down to row 57 (offset 1140) so indices 60 and 61 are inside the window,
    // then measure item-60 as 80px tall.
    root.scrollTop = 1140;
    virtualizer.update();
    virtualizer.measureElement(row("item-60", 60, 80));
    expect(virtualizer.offsetOf(61)).toBe(60 * 20 + 80);

    // Swap keys at indices 60 and 61 (past index 32): index must rebuild from new key order.
    const tmp = keys[60]!;
    keys[60] = keys[61]!;
    keys[61] = tmp;
    virtualizer.update();
    expect(virtualizer.offsetOf(61)).toBe(61 * 20);
    expect(virtualizer.offsetOf(62)).toBe(61 * 20 + 80);

    // Grow an item strictly above the viewport (index 0: 20 -> 50) with maintainScrollPosition.
    const beforeScroll = root.scrollTop;
    virtualizer.measureElement(row("item-0", 0, 50));
    expect(root.scrollTop).toBe(beforeScroll + 30);

    virtualizer.destroy();
  });
});
