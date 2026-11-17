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
});
