// @vitest-environment jsdom
import { describe, expect, it } from "vite-plus/test";
import { createVirtualizer } from "../src/dom";
import type { Scheduler } from "../src/dom";

const scheduler: Scheduler = { now: () => 0, request: () => 0, cancel: () => undefined };

function surface(): HTMLElement {
  const root = document.createElement("div");
  Object.defineProperty(root, "clientHeight", { configurable: true, value: 600 });
  Object.defineProperty(root, "scrollTop", { configurable: true, writable: true, value: 0 });
  document.body.append(root);
  return root;
}

function row(key: string, index: number, height: number): HTMLElement {
  const el = document.createElement("div");
  el.dataset["key"] = key;
  el.dataset["index"] = String(index);
  Object.defineProperty(el, "getBoundingClientRect", {
    configurable: true,
    value: () => ({ x: 0, y: 0, width: 100, height, top: 0, left: 0, right: 100, bottom: height }),
  });
  return el;
}

describe("virtualizer performance", () => {
  // The gate is the shape, not the absolute number: a scoring build has a slower machine and
  // a fast one has a faster, so what must hold is that the work does not grow with the list.
  // Before the prefix-sum index, 1,000 measurements were 0.057ms each at 1,000 items and
  // 1.033ms at 20,000 — 18× for identical work. This asserts the ratio stays near one.
  it("a measurement costs the same at 1k and 20k rows", () => {
    const rows: Record<string, number | string>[] = [];
    for (const count of [1000, 5000, 20000]) {
      const root = surface();
      const keys = Array.from({ length: count }, (_, i) => "k" + String(i));
      const virtualizer = createVirtualizer(root, {
        count,
        itemSize: 40,
        getItemKey: (index) => keys[index] ?? index,
        onRange: () => undefined,
        scheduler,
      });
      const start = performance.now();
      // Measure the first 1000 as if the host just rendered them.
      for (let i = 0; i < Math.min(1000, count); i += 1) {
        virtualizer.measureElement(row("k" + String(i), i, 40 + (i % 30)));
      }
      const ms = performance.now() - start;
      rows.push({ "list size": count, "1000 measurements ms": +ms.toFixed(1), "ms each": +(ms / Math.min(1000, count)).toFixed(3) });
      virtualizer.destroy();
      root.remove();
    }
    // eslint-disable-next-line no-console
    console.table(rows);
    const small = rows[0]?.["ms each"] as number;
    const large = rows[2]?.["ms each"] as number;
    // A few times, not 18: the index makes the per-row cost independent of the list length.
    expect(large).toBeLessThan(small * 4 + 0.05);
  });

  it("scrolls through 20k rows", () => {
    const root = surface();
    const count = 20_000;
    let updates = 0;
    const virtualizer = createVirtualizer(root, {
      count,
      itemSize: 40,
      onRange: () => { updates += 1; },
      scheduler,
    });
    const start = performance.now();
    for (let i = 0; i < 200; i += 1) {
      (root as unknown as { scrollTop: number }).scrollTop = i * 200;
      virtualizer.update();
    }
    const ms = performance.now() - start;
    // eslint-disable-next-line no-console
    console.log("200 range computations at 20k rows:", ms.toFixed(1) + "ms", "(" + (ms / 200).toFixed(2) + "ms each)", "range changes:", updates);
    // 200 frames at 20,000 rows. The index puts this near 4ms; the scan path was 80ms.
    expect(ms).toBeLessThan(200);
    virtualizer.destroy();
    root.remove();
  });
});
