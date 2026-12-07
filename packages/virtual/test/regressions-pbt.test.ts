/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import {
  anchoredStart,
  computeRange,
  createSizeIndex,
  createVirtualizer,
  toRangeIndex,
} from "../src/live/index";
import { forall, gen } from "../../../scripts/lib/verify-kit";

describe("virtual historical fix regressions (PBT)", () => {
  it("bfab4fca: end-anchored view stays pinned at the new end as trailing items grow or shrink", () => {
    forall(
      gen.record({
        estimates: gen.array(gen.int(15, 60), 3, 20),
        viewport: gen.int(60, 220),
        trailingDelta: gen.int(-10, 80),
      }),
      ({ estimates, viewport, trailingDelta }) => {
        const count = estimates.length;
        const keys = Array.from({ length: count }, (_, i) => `row-${i}`);
        const index = createSizeIndex({ count, estimate: (i) => estimates[i] ?? 20 });

        const last = count - 1;
        const nextLastSize = Math.max(1, estimates[last]! + trailingDelta);
        index.set(last, nextLastSize);

        const nextStart = anchoredStart({
          mode: "end",
          wasAtEnd: true,
          anchor: null,
          index,
          view: { start: Math.max(0, estimates.reduce((a, b) => a + b, 0) - viewport), size: viewport },
          indexOf: (k) => keys.indexOf(k),
        });

        expect(nextStart).toBeCloseTo(Math.max(0, index.total() - viewport), 8);
      },
    );
  });

  it("420dee83: rejected invalid measurements never overwrite valid sizes in SizeIndex", () => {
    forall(
      gen.record({
        count: gen.int(2, 15),
        target: gen.int(0, 14),
        goodSize: gen.int(12, 120),
        badSize: gen.oneOf(gen.constant(-1), gen.constant(-50), gen.constant(Number.NaN), gen.constant(Number.POSITIVE_INFINITY)),
      }),
      ({ count, target, goodSize, badSize }) => {
        const idx = target % count;
        const index = createSizeIndex({ count, estimate: () => 25 });
        index.set(idx, goodSize);
        const totalBefore = index.total();
        index.set(idx, badSize);
        expect(index.sizeOf(idx)).toBe(goodSize);
        expect(index.total()).toBe(totalBefore);
      },
    );
  });

  it("multi-lane computeRange honors row-max height and keeps indices within bounds", () => {
    forall(
      gen.record({
        sizes: gen.array(gen.int(10, 90), 0, 24),
        lanes: gen.int(1, 5),
        scroll: gen.int(0, 600),
        viewport: gen.int(20, 200),
        overscan: gen.int(0, 3),
      }),
      ({ sizes, lanes, scroll, viewport, overscan }) => {
        const count = sizes.length;
        const res = computeRange({
          count,
          lanes,
          scroll,
          viewport,
          overscan,
          estimate: (i) => sizes[i] ?? 20,
          ...(lanes === 1 ? { index: toRangeIndex(createSizeIndex({ count, estimate: (i) => sizes[i] ?? 20 })) } : {}),
        });
        expect(res.start).toBeGreaterThanOrEqual(0);
        expect(res.end).toBeGreaterThanOrEqual(res.start);
        expect(res.end).toBeLessThanOrEqual(count);
        if (count > 0) {
          let expectedTotal = 0;
          for (let i = 0; i < count; i += lanes) {
            let rowMax = 0;
            for (let j = i; j < Math.min(count, i + lanes); j += 1) {
              rowMax = Math.max(rowMax, sizes[j]!);
            }
            expectedTotal += rowMax;
          }
          expect(res.total).toBe(expectedTotal);
        } else {
          expect(res.total).toBe(0);
        }
      },
    );
  });

  it("5fc339da, 420dee83: disconnected row 0x0 ResizeObserver delivery never overwrites its measured size across random item heights", () => {
    vi.useFakeTimers();
    const OriginalRO = globalThis.ResizeObserver;
    const OriginalWinRO = window.ResizeObserver;
    let roCallback: ((entries: ResizeObserverEntry[]) => void) | undefined;
    class FakeObserver {
      constructor(cb: (entries: ResizeObserverEntry[]) => void) {
        roCallback = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", FakeObserver);
    Object.assign(window, { ResizeObserver: FakeObserver });

    try {
      forall(
        gen.record({
          count: gen.int(5, 15),
          targetIdx: gen.int(0, 4),
          measuredSize: gen.int(30, 90),
        }),
        ({ count, targetIdx, measuredSize }) => {
          const backing = { x: 0, y: 0 };
          const scroller = document.createElement("div");
          Object.defineProperties(scroller, {
            scrollLeft: { get: () => backing.x, configurable: true },
            scrollTop: { get: () => backing.y, configurable: true },
            clientWidth: { get: () => 300, configurable: true },
            clientHeight: { get: () => 100, configurable: true },
          });
          (scroller as unknown as { scrollTo: (opts: ScrollToOptions) => void }).scrollTo = (o) => {
            if (o.top !== undefined) backing.y = o.top;
          };
          document.body.append(scroller);

          const loop = createManualFrameLoop();
          const v = createVirtualizer({
            scroller,
            count,
            key: (i) => `k${i}`,
            estimate: 20,
            frame: loop,
          });
          const key = `k${targetIdx}`;
          const row = document.createElement("div");
          row.setAttribute("data-key", key);
          scroller.append(row);
          v.measure(row);
          roCallback?.([
            {
              target: row,
              borderBoxSize: [{ inlineSize: 300, blockSize: measuredSize }],
              contentRect: { width: 300, height: measuredSize },
            } as unknown as ResizeObserverEntry,
          ]);
          vi.advanceTimersByTime(32);
          loop.advance(16);
          const expectedTotal = (count - 1) * 20 + measuredSize;
          expect(v.get().total).toBe(expectedTotal);

          // Removing the element from DOM before ResizeObserver delivers 0x0 preserves measured size.
          row.remove();
          v.measure(null);
          roCallback?.([
            {
              target: row,
              borderBoxSize: [{ inlineSize: 0, blockSize: 0 }],
              contentRect: { width: 0, height: 0 },
            } as unknown as ResizeObserverEntry,
          ]);
          vi.advanceTimersByTime(32);
          loop.advance(16);
          expect(v.get().total).toBe(expectedTotal);
          v.dispose();
          scroller.remove();
        },
        { runs: 25, seed: 0x5fc33 },
      );
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      globalThis.ResizeObserver = OriginalRO;
      Object.assign(window, { ResizeObserver: OriginalWinRO });
    }
  });
});
