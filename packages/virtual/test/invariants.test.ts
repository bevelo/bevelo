import { describe, expect, it } from "vite-plus/test";
import {
  alignedOffset,
  anchoredStart,
  captureAnchor,
  computeRange,
  createSizeIndex,
  restoreAnchor,
  toRangeIndex,
} from "../src/live/index";
import { exploreModel, forall, gen } from "../../../scripts/lib/verify-kit";

type IndexOp =
  | { readonly type: "set"; readonly index: number; readonly size: number }
  | { readonly type: "reset"; readonly index: number }
  | { readonly type: "clear" };

describe("virtual SizeIndex and computeRange invariants", () => {
  it("SizeIndex matches brute-force prefix oracle under arbitrary set/reset/clear sequences", () => {
    const countGen = gen.int(0, 18);
    const opGen = gen.oneOf(
      gen.record({ type: gen.constant("set" as const), index: gen.int(-1, 20), size: gen.oneOf(gen.constant(0), gen.int(1, 120), gen.constant(Number.NaN)) }),
      gen.record({ type: gen.constant("reset" as const), index: gen.int(-1, 20) }),
      gen.record({ type: gen.constant("clear" as const) }),
    );

    forall(
      gen.record({
        count: countGen,
        estimates: gen.array(gen.int(0, 60), 18, 18),
        ops: gen.array(opGen, 0, 30),
        probes: gen.array(gen.int(-20, 1200), 1, 10),
      }),
      ({ count, estimates, ops, probes }) => {
        const base = estimates.slice(0, count);
        const measured: Array<number | undefined> = new Array(count).fill(undefined);
        const index = createSizeIndex({ count, estimate: (i) => base[i] ?? 0 });

        for (const op of ops as IndexOp[]) {
          if (op.type === "set") {
            index.set(op.index, op.size);
            if (op.index >= 0 && op.index < count && Number.isFinite(op.size) && op.size >= 0) {
              measured[op.index] = op.size;
            }
          } else if (op.type === "reset") {
            index.reset(op.index);
            if (op.index >= 0 && op.index < count) {
              measured[op.index] = undefined;
            }
          } else {
            index.clear();
            measured.fill(undefined);
          }
        }

        const currentSizes = base.map((b, i) => measured[i] ?? b);
        const prefixes = [0];
        for (const s of currentSizes) prefixes.push(prefixes[prefixes.length - 1]! + s);
        const expectedTotal = prefixes[count]!;

        expect(index.total()).toBeCloseTo(expectedTotal, 8);
        expect(index.offsetOf(0)).toBe(0);
        expect(index.offsetOf(count)).toBeCloseTo(expectedTotal, 8);

        for (let i = 0; i < count; i += 1) {
          expect(index.hasMeasured(i)).toBe(measured[i] !== undefined);
          expect(index.sizeOf(i)).toBeCloseTo(currentSizes[i]!, 8);
          expect(index.offsetOf(i)).toBeCloseTo(prefixes[i]!, 8);
        }

        for (const offset of probes) {
          if (count === 0) {
            expect(index.indexAt(offset)).toBe(-1);
            expect(index.lowerBound(offset)).toBe(0);
          } else {
            let expectedIdx = 0;
            if (offset >= expectedTotal) {
              expectedIdx = count - 1;
            } else if (offset > 0) {
              for (let i = count - 1; i >= 0; i -= 1) {
                if (prefixes[i]! <= offset) {
                  expectedIdx = i;
                  break;
                }
              }
            }
            expect(index.indexAt(offset)).toBe(expectedIdx);

            let expectedLb = count;
            for (let i = 0; i <= count; i += 1) {
              if (prefixes[i]! >= Math.max(0, offset)) {
                expectedLb = i;
                break;
              }
            }
            expect(index.lowerBound(offset)).toBe(expectedLb);
          }
        }
      },
    );
  });

  it("SizeIndex.total stays consistent with offsetOf(count) even after large-small cancellation", () => {
    const index = createSizeIndex({ count: 3, estimate: () => 10 });
    index.set(0, 1e9);
    index.set(1, 0.1);
    index.set(0, 0);
    expect(index.total()).toBeCloseTo(index.offsetOf(index.count), 5);
    expect(index.total()).toBeCloseTo(10.1, 5);
  });

  it("computeRange scan path and SizeIndex path agree across zero-height items, scroll margins, and viewports", () => {
    const sizeGen = gen.oneOf(gen.constant(0), gen.int(1, 80));
    forall(
      gen.record({
        sizes: gen.array(sizeGen, 0, 25),
        scroll: gen.int(-20, 1200),
        viewport: gen.oneOf(gen.constant(0), gen.int(1, 400)),
        overscan: gen.int(0, 4),
        scrollMargin: gen.int(0, 150),
      }),
      ({ sizes, scroll, viewport, overscan, scrollMargin }) => {
        const count = sizes.length;
        const sizeIndex = createSizeIndex({ count, estimate: (i) => sizes[i] ?? 0 });
        const scanned = computeRange({
          count,
          scroll,
          viewport,
          overscan,
          scrollMargin,
          estimate: (i) => sizes[i] ?? 0,
        });
        const indexed = computeRange({
          count,
          scroll,
          viewport,
          overscan,
          scrollMargin,
          estimate: (i) => sizes[i] ?? 0,
          index: toRangeIndex(sizeIndex),
        });
        expect(indexed).toEqual(scanned);
        expect(scanned.start).toBeGreaterThanOrEqual(0);
        expect(scanned.end).toBeGreaterThanOrEqual(scanned.start);
        expect(scanned.end).toBeLessThanOrEqual(count);
        expect(scanned.size).toBeGreaterThanOrEqual(0);
      },
    );
  });

  it("bounded model check of anchor capture, measure/prepend mutations, and scroll clamping", () => {
    interface ModelState {
      readonly keys: readonly string[];
      readonly sizes: readonly number[];
      readonly scroll: number;
      readonly viewport: number;
      readonly mode: "start" | "end";
    }
    type Action =
      | { readonly type: "scroll"; readonly to: number }
      | { readonly type: "resize"; readonly at: number; readonly size: number }
      | { readonly type: "prepend"; readonly key: string; readonly size: number }
      | { readonly type: "align"; readonly at: number; readonly align: "start" | "center" | "end" | "auto" }
      | { readonly type: "toggleMode" };

    const buildIndex = (s: ModelState) => createSizeIndex({ count: s.keys.length, estimate: (i) => s.sizes[i] ?? 20 });

    const res = exploreModel<ModelState, Action>({
      initial: () => ({
        keys: ["a", "b", "c"],
        sizes: [20, 40, 60],
        scroll: 25,
        viewport: 50,
        mode: "end",
      }),
      key: (s) => `${s.keys.join(",")}|${s.sizes.join(",")}|${s.scroll}|${s.mode}`,
      maxDepth: 4,
      maxStates: 400,
      actions: (s) => [
        { type: "scroll", to: 0 },
        { type: "scroll", to: Math.max(0, buildIndex(s).total() - s.viewport) },
        { type: "resize", at: 0, size: 70 },
        { type: "resize", at: s.keys.length - 1, size: 10 },
        { type: "prepend", key: `p${s.keys.length}`, size: 30 },
        { type: "align", at: Math.min(1, s.keys.length - 1), align: "auto" },
        { type: "toggleMode" },
      ],
      step: (s, a) => {
        const index = buildIndex(s);
        const view = { start: s.scroll, size: s.viewport };
        if (a.type === "scroll") {
          const maxStart = Math.max(0, index.total() - s.viewport);
          return { ...s, scroll: Math.min(Math.max(0, a.to), maxStart) };
        }
        if (a.type === "toggleMode") {
          return { ...s, mode: s.mode === "end" ? "start" : "end" };
        }
        if (a.type === "align") {
          return { ...s, scroll: alignedOffset(index, a.at, a.align, view, { start: 0, end: 0 }) };
        }
        const wasAtEnd = s.scroll >= Math.max(0, index.total() - s.viewport);
        const anchor = captureAnchor(index, (i) => s.keys[i]!, view);
        let nextKeys = s.keys;
        let nextSizes = s.sizes;
        if (a.type === "resize") {
          nextSizes = s.sizes.map((v, i) => (i === a.at ? a.size : v));
        } else {
          nextKeys = [a.key, ...s.keys];
          nextSizes = [a.size, ...s.sizes];
        }
        const nextIndex = createSizeIndex({ count: nextKeys.length, estimate: (i) => nextSizes[i] ?? 20 });
        const nextScroll = anchoredStart({
          mode: s.mode,
          wasAtEnd,
          anchor,
          index: nextIndex,
          view,
          indexOf: (k) => nextKeys.indexOf(k),
        });
        return { ...s, keys: nextKeys, sizes: nextSizes, scroll: nextScroll };
      },
      invariants: [
        {
          name: "scroll stays within finite [0, maxStart]",
          check: (s) => {
            const total = s.sizes.reduce((acc, v) => acc + v, 0);
            const maxStart = Math.max(0, total - s.viewport);
            return Number.isFinite(s.scroll) && s.scroll >= 0 && s.scroll <= maxStart;
          },
        },
        {
          name: "captureAnchor + restoreAnchor round-trips view.start on unchanged index",
          check: (s) => {
            const index = buildIndex(s);
            const anchor = captureAnchor(index, (i) => s.keys[i]!, { start: s.scroll, size: s.viewport });
            if (anchor === null) return s.keys.length === 0;
            const restored = restoreAnchor(anchor, index, (k) => s.keys.indexOf(k));
            return restored !== null && Math.abs(restored - s.scroll) < 1e-9;
          },
        },
      ],
    });

    expect(res.ok, res.ok ? "" : `${res.violation}: ${res.detail}`).toBe(true);
    expect(res.statesExplored).toBeGreaterThan(20);
  });
});
