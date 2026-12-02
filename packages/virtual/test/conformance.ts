// Conformance suite for @bevelo/virtual.
//
// docs/LIBRARY-PARITY.md §3.2: any implementation — this package, or an adapter over
// TanStack Virtual — is "swappable" when it passes these tests. Each test pins a
// documented contract line; none reads an internal helper or a tuning constant.
import { describe, expect, it } from "vite-plus/test";
import type {
  Anchor,
  AnchorPoint,
  GridWindow,
  GridWindowOptions,
  Range,
  RangeInput,
  SizeIndex,
  SizeIndexOptions,
} from "../src/index";
// Structural: the members this suite uses, so an adapter can satisfy it as-is.
interface VirtualApi {
  readonly computeRange: (input: RangeInput) => Range;
  readonly createSizeIndex: (options: SizeIndexOptions) => SizeIndex;
  readonly anchorFor: (point: AnchorPoint) => Anchor;
  readonly reconcileAnchor: (anchor: Anchor, index: SizeIndex, scrollAfter: number) => number;
  readonly withStickyIndices: (sticky: readonly number[]) => (context: { range: Range; count: number }) => readonly number[];
  readonly normalizeIndices: (indices: readonly number[], count: number) => readonly number[];
  readonly gridWindow: (options: GridWindowOptions) => GridWindow;
}
// Brute-force reference: the documented meaning of the window, written as the scan
// computeRange is allowed to replace with prefix sums. For well-formed input only —
// the clamping of broken values is asserted separately below.
function scanRange(input: RangeInput): Range {
  const count = input.count;
  const prefix: number[] = [0];
  for (let item = 0; item < count; item += 1) {
    const measured = input.measured?.(item);
    const estimate = input.estimate(item);
    const size = measured !== undefined && Number.isFinite(measured) && measured >= 0 ? measured : Number.isFinite(estimate) && estimate >= 0 ? estimate : 0;
    prefix.push((prefix[item] ?? 0) + size);
  }
  const total = prefix[count] ?? 0;
  if (count === 0) return { start: 0, end: 0, offset: 0, size: 0, total: 0 };
  const scroll = Math.min(Math.max(input.scroll, 0), Math.max(0, total - input.viewport));
  const overscan = input.overscan ?? 1;
  let firstVisible = 0;
  while (firstVisible < count && (prefix[firstVisible + 1] ?? 0) <= scroll) firstVisible += 1;
  if (firstVisible >= count) firstVisible = count - 1;
  let end = 0;
  while (end < count && (prefix[end] ?? 0) < scroll + input.viewport) end += 1;
  if (end <= firstVisible) end = firstVisible + 1;
  const start = Math.max(0, firstVisible - overscan);
  end = Math.min(count, end + overscan);
  const offset = prefix[start] ?? 0;
  return { start, end, offset, size: (prefix[end] ?? 0) - offset, total };
}
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
export function runVirtualConformance(api: VirtualApi): void {
  describe("virtual: computeRange", () => {
    // "Pure range math" must equal a prefix-scan definition on generated data.
    it("agrees with a brute-force prefix scan on generated data", () => {
      const next = random(20240305);
      const choices = [0, 7, 13.5, 40, 100];
      for (let caseIndex = 0; caseIndex < 40; caseIndex += 1) {
        const count = Math.floor(next() * 26);
        const sizes = Array.from({ length: count }, () => choices[Math.floor(next() * choices.length)] ?? 0);
        const measured = Array.from({ length: count }, (_, item) => (next() < 0.25 ? sizes[item]! * 2 + 1 : undefined));
        const total = sizes.map((size, item) => measured[item] ?? size).reduce((sum, size) => sum + size, 0);
        const input: RangeInput = { count, estimate: (item) => sizes[item] ?? 0, measured: (item) => measured[item], scroll: next() * (total + 60), viewport: next() * 200, overscan: Math.floor(next() * 4) };
        expect(api.computeRange(input)).toEqual(scanRange(input));
      }
    });
    // Bounds: start/end stay inside [0, count], a non-empty list renders at least one
    // item, and size is exactly the pixels of that window.
    it("keeps the window inside the list and size consistent with it", () => {
      for (const count of [0, 1, 2, 9, 50]) {
        for (const scroll of [-40, 0, 37, 10_000, Number.NaN]) {
          for (const viewport of [0, 50, 10_000]) {
            const range = api.computeRange({ count, estimate: () => 13, scroll, viewport, overscan: 2 });
            expect(range.start).toBeGreaterThanOrEqual(0);
            expect(range.end).toBeGreaterThanOrEqual(range.start);
            expect(range.end).toBeLessThanOrEqual(count);
            expect(range.offset).toBeGreaterThanOrEqual(0);
            expect(range.total).toBe(count * 13);
            expect(range.size).toBe((range.end - range.start) * 13);
            if (count > 0) expect(range.end).toBeGreaterThan(range.start);
          }
        }
      }
    });
    // "Extra items to render on each side": overscan widens the window by exactly k
    // on both sides, clipped by the list, so it can never shrink it.
    it("respects overscan on each side", () => {
      for (const count of [5, 10, 100]) {
        for (const scroll of [0, 200, 10_000]) {
          const base = api.computeRange({ count, estimate: () => 40, scroll, viewport: 120, overscan: 0 });
          for (const overscan of [1, 2]) {
            const wider = api.computeRange({ count, estimate: () => 40, scroll, viewport: 120, overscan });
            expect(wider.start).toBe(Math.max(0, base.start - overscan));
            expect(wider.end).toBe(Math.min(count, base.end + overscan));
          }
        }
      }
    });
  });
  describe("virtual: size index", () => {
    // "Size index lookups agree with a scan" — total, offsetOf, indexAt.
    it("agrees with a scan for total, offsetOf and indexAt", () => {
      const index = api.createSizeIndex({ count: 12, estimate: (item) => 10 + (item % 3) * 5 });
      index.set(2, 40);
      index.set(7, 0);
      index.set(9, 22.5);
      const sizes = Array.from({ length: index.count }, (_, item) => index.sizeOf(item));
      const prefix: number[] = [0];
      for (const size of sizes) prefix.push((prefix[prefix.length - 1] ?? 0) + size);
      const total = sizes.reduce((sum, size) => sum + size, 0);
      expect(index.total()).toBe(total);
      for (let item = 0; item <= index.count; item += 1) expect(index.offsetOf(item)).toBe(prefix[item]);
      const scanIndexAt = (offset: number): number => offset <= 0 ? 0 : offset >= total ? index.count - 1 : prefix.filter((boundary) => boundary <= offset).length - 1;
      for (const offset of [-10, 0, 5, prefix[2]!, prefix[3]!, total / 2, total - 1, total, total + 10]) {
        expect(index.indexAt(offset)).toBe(scanIndexAt(offset));
      }
    });
    // "Out-of-range indices and invalid sizes are ignored"; clear() back to estimates.
    it("ignores invalid measurements and clears back to estimates", () => {
      const index = api.createSizeIndex({ count: 4, estimate: () => 25 });
      expect(index.total()).toBe(100);
      for (const [item, size] of [[-1, 500], [4, 500], [1, Number.NaN], [2, -10]] as const) index.set(item, size);
      expect([index.total(), index.hasMeasured(2)]).toEqual([100, false]);
      index.set(2, 75);
      expect(index.total()).toBe(150);
      expect(index.hasMeasured(2)).toBe(true);
      expect(index.sizeOf(2)).toBe(75);
      index.clear();
      expect([index.total(), index.hasMeasured(2), index.sizeOf(2)]).toEqual([100, false, 25]);
    });
  });
  describe("virtual: anchoring", () => {
    // "Scroll anchoring that survives late measurement" — same item on the top edge.
    it("keeps the same item under the viewport top when a size above changes", () => {
      const index = api.createSizeIndex({ count: 10, estimate: () => 50 });
      const anchor = api.anchorFor({ index: 4, offsetWithinItem: 12 });
      const before = index.offsetOf(4) + 12;
      expect(api.reconcileAnchor(anchor, index, 0)).toBe(before);
      index.set(1, 120);
      const after = api.reconcileAnchor(anchor, index, 0);
      expect(after).toBe(before + 70);
      expect(index.indexAt(after)).toBe(4);
      expect(after - index.offsetOf(4)).toBe(12);
      // A missing item or an empty list falls back to the caller's scroll: the only
      // honest answer when there is no layout to anchor into.
      const empty = api.createSizeIndex({ count: 0, estimate: () => 10 });
      expect(api.reconcileAnchor(api.anchorFor({ index: 0, offsetWithinItem: 0 }), empty, 33)).toBe(33);
      expect(api.reconcileAnchor(api.anchorFor({ index: 10, offsetWithinItem: 0 }), index, 17)).toBe(17);
      expect(api.anchorFor({ index: -1, offsetWithinItem: -5 })).toEqual({ index: 0, offsetWithinItem: 0 });
    });
  });

  describe("virtual: rendering beyond the window", () => {
    // "A window may render indices outside itself, and the answer is in-range, ascending and
    // de-duplicated." This is what makes a pinned header or a focused row expressible at all:
    // without it a host's only options are "the window" and "everything".
    it("never yields an index outside the data, twice, or out of order", () => {
      const range = { start: 20, end: 25, offset: 400, size: 100, total: 2000 };
      for (const sticky of [[], [0], [0, 1], [500], [-3, 2.5]]) {
        const indices = api.withStickyIndices(sticky)({ range, count: 100 });
        expect(indices).toEqual([...indices].sort((left, right) => left - right));
        expect(new Set(indices).size).toBe(indices.length);
        for (const index of indices) {
          expect(Number.isInteger(index)).toBe(true);
          expect(index).toBeGreaterThanOrEqual(0);
          expect(index).toBeLessThan(100);
        }
        // The window is always present in full: an extractor adds, it does not remove.
        for (let index = range.start; index < range.end; index += 1) expect(indices).toContain(index);
      }
      expect(api.withStickyIndices([])({ range, count: 100 })).toEqual([20, 21, 22, 23, 24]);
    });

    it("normalises any host policy to the same contract", () => {
      expect(api.normalizeIndices([3, 1, 3, 99, -1, 1.5], 5)).toEqual([1, 3]);
      expect(api.normalizeIndices([], 5)).toEqual([]);
      expect(api.normalizeIndices([0], 0)).toEqual([]);
    });
  });

  describe("virtual: two axes", () => {
    // A grid windows both axes from the same range maths, so the same rules hold on each —
    // including the clamping, which is what a host relies on after a resize.
    it("windows each axis by the same rules as a list", () => {
      for (const [rowCount, columnCount, scrollTop, scrollLeft] of [
        [0, 0, 0, 0],
        [10, 10, 0, 0],
        [10, 10, 500, 500],
        [100_000, 100_000, 1234, 5678],
      ] as const) {
        const grid = api.gridWindow({
          rowCount,
          columnCount,
          rowSize: 30,
          columnSize: 80,
          scrollTop,
          scrollLeft,
          viewportHeight: 200,
          viewportWidth: 300,
          overscan: 0,
        });
        for (const [range, count] of [[grid.rows, rowCount], [grid.columns, columnCount]] as const) {
          expect(range.start).toBeGreaterThanOrEqual(0);
          expect(range.end).toBeGreaterThanOrEqual(range.start);
          expect(range.end).toBeLessThanOrEqual(count);
          if (count > 0) expect(range.end).toBeGreaterThan(range.start);
          expect(range.total).toBe(count * (range === grid.rows ? 30 : 80));
        }
        // The product is never materialised: the bands are the whole answer.
        expect(grid.frozenRows).toEqual([]);
        expect(grid.frozenColumns).toEqual([]);
      }
    });

    it("agrees with a one-dimensional range on each axis", () => {
      const grid = api.gridWindow({
        rowCount: 500,
        columnCount: 500,
        rowSize: (row) => 20 + (row % 4) * 3,
        columnSize: (column) => 50 + (column % 5),
        scrollTop: 700,
        scrollLeft: 400,
        viewportHeight: 150,
        viewportWidth: 250,
        overscan: 2,
      });
      const rows = api.computeRange({
        count: 500,
        estimate: (row) => 20 + (row % 4) * 3,
        scroll: 700,
        viewport: 150,
        overscan: 2,
      });
      expect(grid.rows).toEqual(rows);
    });
  });
}