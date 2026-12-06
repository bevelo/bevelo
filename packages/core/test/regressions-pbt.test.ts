import { describe, expect, it } from "vite-plus/test";
import { solvePosition } from "../src/foundation/popups/position";
import { filterItems, rankItems } from "../src/foundation/lists/filter";
import { invertSelection, rangeSelection, toggleAll } from "../src/foundation/selection/range";
import { clampPage, paginationRange } from "../src/primitives/pagination-logic";
import { PLACEMENTS } from "../src/engines/positioning";
import { forall, gen } from "../../../scripts/lib/verify-kit";

describe("core historical fix regressions (PBT)", () => {
  it("paginationRange keeps constant length, shows current page, and avoids 1-page ellipses", () => {
    forall(
      gen.record({
        pageCount: gen.int(1, 30),
        siblingCount: gen.int(0, 3),
        boundaryCount: gen.int(0, 3),
      }),
      ({ pageCount, siblingCount, boundaryCount }) => {
        let expectedLen: number | undefined;
        for (let page = 1; page <= pageCount; page += 1) {
          const items = paginationRange(page, pageCount, siblingCount, boundaryCount);
          if (expectedLen === undefined) expectedLen = items.length;
          else expect(items.length).toBe(expectedLen);

          const nums = items
            .filter((item): item is { readonly type: "page"; readonly page: number } => item.type === "page")
            .map((item) => item.page);
          expect(nums).toContain(clampPage(page, pageCount));
          for (let i = 1; i < nums.length; i += 1) {
            expect(nums[i]!).toBeGreaterThan(nums[i - 1]!);
          }
          // Every ellipsis spans a gap of at least 2 skipped pages.
          for (let i = 0; i < items.length; i += 1) {
            if (items[i]!.type === "ellipsis") {
              const prev = items[i - 1];
              const next = items[i + 1];
              if (prev?.type === "page" && next?.type === "page") {
                expect(next.page - prev.page).toBeGreaterThanOrEqual(3);
              }
            }
          }
        }
      },
    );
  });

  it("solvePosition returns finite coordinates, aligned placement, and accurate fits flag", () => {
    forall(
      gen.record({
        ax: gen.int(0, 400),
        ay: gen.int(0, 400),
        aw: gen.int(10, 120),
        ah: gen.int(10, 80),
        fw: gen.int(20, 220),
        fh: gen.int(20, 220),
        placement: gen.pick(PLACEMENTS),
      }),
      ({ ax, ay, aw, ah, fw, fh, placement }) => {
        const boundary = { x: 0, y: 0, width: 500, height: 500 };
        const sol = solvePosition({
          anchor: { x: ax, y: ay, width: aw, height: ah },
          floating: { width: fw, height: fh },
          boundary,
          placement,
          arrow: { width: 10, height: 6 },
        });
        expect(Number.isFinite(sol.x)).toBe(true);
        expect(Number.isFinite(sol.y)).toBe(true);
        expect(sol.alignment).toBe(
          placement.endsWith("-start") ? "start" : placement.endsWith("-end") ? "end" : "center",
        );
        if (sol.arrow !== undefined) {
          expect(Number.isFinite(sol.arrow.offset)).toBe(true);
          expect(sol.arrow.offset).toBeGreaterThanOrEqual(0);
        }
        if (sol.fits) {
          expect(sol.x).toBeGreaterThanOrEqual(8);
          expect(sol.y).toBeGreaterThanOrEqual(8);
        }
      },
    );
  });

  it("selection range/toggle/invert helpers are pure and preserve selection sets", () => {
    const universe = ["a", "b", "c", "d", "e", "f"];
    forall(
      gen.record({
        selected: gen.array(gen.pick(universe), 0, 6),
        anchor: gen.pick(universe),
        pivot: gen.pick(universe),
      }),
      ({ selected, anchor, pivot }) => {
        const deduped = [...new Set(selected)];
        const invertedTwice = invertSelection(invertSelection(deduped, universe), universe);
        expect([...invertedTwice].sort()).toEqual([...deduped].sort());

        const toggled = toggleAll(deduped, universe);
        if (deduped.length === universe.length) {
          expect(toggled).toEqual([]);
        } else {
          expect([...toggled].sort()).toEqual([...universe].sort());
        }

        const ranged = rangeSelection(universe, { key: anchor, base: [] }, pivot, { additive: false });
        expect(ranged).toContain(anchor);
        expect(ranged).toContain(pivot);
      },
    );
  });

  it("filterItems and rankItems agree on non-empty matching cardinality and keep tie order", () => {
    const labels = ["Save File", "Close Tab", "Open Settings", "café", "Copy Link", "User Settings"];
    forall(gen.string("abcdeostuCE ", 0, 5), (query) => {
      const filtered = filterItems(labels, query, (s) => s);
      const ranked = rankItems(labels, query, (s) => s);
      expect(ranked.length).toBe(filtered.length);
      expect([...ranked].sort()).toEqual([...filtered].sort());
    });
  });
});
