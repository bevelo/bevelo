import { describe, expect, it } from "vite-plus/test";
import {
  DETENT_MERGE_DISTANCE,
  detentIndexAt,
  largestDetent,
  resolveDetents,
  smallestDetent,
} from "../../src/foundation/popups/sheet-detents";
import type { ResolvedDetent, SheetDetent } from "../../src/foundation/popups/sheet-detents";

/** A viewport 800px tall along the sheet's axis, with a 900px sheet in it. */
const tall = { container: 800, content: 900 };

/** The extents of a resolved list, which is what most cases care about. */
function extents(detents: readonly ResolvedDetent[]): number[] {
  return detents.map((detent) => detent.extent);
}

/** Three places: a quarter, a half and three quarters of a 1000px space. */
const quarters = resolveDetents([0.25, 0.5, 0.75], { container: 1000, content: 1000 });

describe("resolving a detent", () => {
  it("reads a fraction against the space, a number above 1 as px, and content as the sheet", () => {
    const resolved = resolveDetents([0.25, 320, "content"], tall);
    expect(extents(resolved)).toEqual([200, 320, 900]);
    expect(resolved.map((detent) => detent.id)).toEqual(["0.25", "320", "content"]);
    expect(resolved.map((detent) => detent.value)).toEqual([0.25, 320, "content"]);
  });

  it("treats 1 as the whole space, not one pixel", () => {
    expect(extents(resolveDetents([1], { container: 720, content: 720 }))).toEqual([720]);
  });

  it("caps every detent at the sheet, so a short sheet makes 1 and content one place", () => {
    const resolved = resolveDetents([0.25, 0.5, 1], { container: 800, content: 380 });
    expect(extents(resolved)).toEqual([200, 380]);
    // The later writer names the merged place: a host asking for 1 gets 1.
    expect(resolved.map((detent) => detent.id)).toEqual(["0.25", "1"]);
  });

  it("sorts the places ascending whatever order they were written in", () => {
    const resolved = resolveDetents([640, 0.25, 0.5], { container: 1000, content: 1000 });
    expect(extents(resolved)).toEqual([250, 500, 640]);
    expect(resolved.map((detent) => detent.id)).toEqual(["0.25", "0.5", "640"]);
  });

  it("rounds to a hundredth of a pixel, which is as fine as a layout got", () => {
    expect(extents(resolveDetents([1 / 3], { container: 1000, content: 1000 }))).toEqual([333.33]);
  });

  it("drops what is not a place: zero, a negative, and a number that is not one", () => {
    const resolved = resolveDetents([0, -120, Number.NaN, 0.5], { container: 1000, content: 1000 });
    expect(extents(resolved)).toEqual([500]);
  });

  it("resolves an infinite detent to the sheet itself, per the cap", () => {
    expect(extents(resolveDetents([Number.POSITIVE_INFINITY], tall))).toEqual([900]);
  });

  it("answers no places at all for an empty list or an unmeasured container", () => {
    expect(resolveDetents([], tall)).toEqual([]);
    expect(resolveDetents([0.5, 1], { container: Number.NaN, content: 400 })).toEqual([]);
    expect(resolveDetents([0.5], { container: 0, content: 400 })).toEqual([]);
  });
});

describe("merging two detents that are one place", () => {
  it("merges places within a pixel, with the later writer naming the entry", () => {
    const resolved = resolveDetents([250, 250.4], { container: 1000, content: 1000 });
    expect(resolved).toEqual([{ id: "250.4", value: 250.4, extent: 250.4 }]);
    expect(DETENT_MERGE_DISTANCE).toBe(1);
  });

  it("keeps places a pixel apart, because a finger can tell them apart", () => {
    const resolved = resolveDetents([250, 251], { container: 1000, content: 1000 });
    expect(extents(resolved)).toEqual([250, 251]);
  });

  it("collapses an exact duplicate to one entry", () => {
    expect(extents(resolveDetents([400, 400], { container: 1000, content: 1000 }))).toEqual([400]);
  });

  it("leaves the caller's array alone, order included", () => {
    const written: SheetDetent[] = [0.5, 0.25];
    resolveDetents(written, { container: 1000, content: 1000 });
    expect(written).toEqual([0.5, 0.25]);
  });
});

describe("the detent boundary", () => {
  it("lands on the place an extent is exactly on", () => {
    expect(detentIndexAt(quarters, 250)).toBe(0);
    expect(detentIndexAt(quarters, 500)).toBe(1);
    expect(detentIndexAt(quarters, 750)).toBe(2);
  });

  it("stays on a place just inside either side of it", () => {
    expect(detentIndexAt(quarters, 249.9)).toBe(0);
    expect(detentIndexAt(quarters, 250.1)).toBe(0);
    expect(detentIndexAt(quarters, 499.9)).toBe(1);
    expect(detentIndexAt(quarters, 749.9)).toBe(2);
  });

  it("takes the halfway line to the smaller place, so a release does not open back up", () => {
    expect(detentIndexAt(quarters, 375)).toBe(0);
    expect(detentIndexAt(quarters, 375.1)).toBe(1);
    expect(detentIndexAt(quarters, 625)).toBe(1);
    expect(detentIndexAt(quarters, 625.1)).toBe(2);
  });

  it("takes the nearest place past either end of the list", () => {
    expect(detentIndexAt(quarters, -50)).toBe(0);
    expect(detentIndexAt(quarters, 5000)).toBe(2);
  });

  it("answers -1 for no places, and for an extent that is not a number", () => {
    expect(detentIndexAt([], 500)).toBe(-1);
    expect(detentIndexAt(quarters, Number.NaN)).toBe(-1);
  });

  it("reports the lowest and highest place, and 0 when there is none", () => {
    expect(smallestDetent(quarters)).toBe(250);
    expect(largestDetent(quarters)).toBe(750);
    expect(smallestDetent([])).toBe(0);
    expect(largestDetent([])).toBe(0);
  });
});
