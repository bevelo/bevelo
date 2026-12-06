import { describe, expect, it } from "vite-plus/test";
import {
  anchoredStart,
  computeRange,
  createSizeIndex,
  toRangeIndex,
} from "../src/live/index";
import { forall, gen } from "../../../scripts/lib/verify-kit";

describe("virtual historical fix regressions (PBT)", () => {
  it("end-anchored view stays pinned at the new end as trailing items grow or shrink", () => {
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

  it("rejected invalid measurements never overwrite valid sizes in SizeIndex", () => {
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
});
