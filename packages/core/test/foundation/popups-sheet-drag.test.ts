import { describe, expect, it } from "vite-plus/test";
import {
  SHEET_BAND,
  dragTravel,
  decideSheetRelease,
  rubberBand,
  sheetAxis,
  sheetDraggable,
  sheetExtent,
  sheetTranslate,
} from "../../src/foundation/popups/sheet-drag";
import type { SheetBand, SheetDirection, SheetRelease } from "../../src/foundation/popups/sheet-drag";
import { resolveDetents } from "../../src/foundation/popups/sheet-detents";
import type { ResolvedDetent } from "../../src/foundation/popups/sheet-detents";

/** Half of an 800px space and all of it: the shape a sheet with two stops has. */
const half: readonly ResolvedDetent[] = resolveDetents([0.5, 1], {
  container: 800,
  content: 800,
});

/** One place and no way out: a sheet with nothing a drag can do. */
const fixed: readonly ResolvedDetent[] = resolveDetents(["content"], {
  container: 800,
  content: 500,
});

/** A release on the half detent, unless a case says otherwise. */
function release(
  detents: readonly ResolvedDetent[],
  input: {
    origin?: number;
    extent: number;
    velocity?: number;
    dismissible?: boolean;
  },
): SheetRelease {
  return decideSheetRelease({ detents, origin: input.origin ?? 0, ...input });
}

describe("where the finger has put the sheet", () => {
  it("follows the finger one to one between its places", () => {
    expect(sheetExtent({ detents: half, from: 800, travel: 300 })).toEqual({
      extent: 500,
      draggable: true,
    });
    expect(sheetExtent({ detents: half, from: 400, travel: -150 }).extent).toBe(550);
  });

  it("resists past the last place instead of stopping dead", () => {
    const extent = sheetExtent({ detents: half, from: 800, travel: -100 }).extent;
    expect(extent).toBe(800 + rubberBand(100));
    expect(extent).toBeGreaterThan(800);
    expect(extent).toBeLessThan(800 + SHEET_BAND.dimension);
  });

  it("carries the finger to closed when the sheet can be closed, never past it", () => {
    expect(sheetExtent({ detents: half, from: 800, travel: 700 }).extent).toBe(100);
    expect(sheetExtent({ detents: half, from: 400, travel: 900 }).extent).toBe(0);
    expect(sheetExtent({ detents: half, from: 400, travel: 900 }).draggable).toBe(true);
  });

  it("drags freely between its places when it cannot be closed", () => {
    // The resistance is only past the limits: inside them the sheet still
    // follows the finger, or a sheet that cannot close could never be resized.
    expect(sheetExtent({ detents: half, from: 800, travel: 300, dismissible: false })).toEqual({
      extent: 500,
      draggable: true,
    });
  });

  it("resists below its lowest place when it cannot be closed", () => {
    const extent = sheetExtent({ detents: half, from: 400, travel: 100, dismissible: false }).extent;
    expect(extent).toBe(400 - rubberBand(100));
    expect(extent).toBeLessThan(400);
    expect(extent).toBeGreaterThan(400 - SHEET_BAND.dimension);
  });

  it("moves nothing when there is nowhere to drag, and says so", () => {
    expect(sheetDraggable(fixed, false)).toBe(false);
    expect(sheetExtent({ detents: fixed, from: 500, travel: 400, dismissible: false })).toEqual({
      extent: 500,
      draggable: false,
    });
    expect(sheetDraggable([], true)).toBe(false);
    expect(sheetExtent({ detents: [], from: 0, travel: 200 })).toEqual({
      extent: 0,
      draggable: false,
    });
  });

  it("is draggable with one place as long as it can close", () => {
    expect(sheetDraggable(fixed, true)).toBe(true);
    expect(sheetExtent({ detents: fixed, from: 500, travel: 120 }).extent).toBe(380);
  });

  it("moves nothing for a travel that is not a number", () => {
    for (const travel of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(sheetExtent({ detents: half, from: 800, travel })).toEqual({
        extent: 800,
        draggable: true,
      });
    }
  });

  it("takes a host's own band", () => {
    const band: SheetBand = { coefficient: 1, dimension: 60 };
    const pulled = sheetExtent({ detents: half, from: 800, travel: -10_000, band }).extent;
    expect(pulled).toBeGreaterThan(859);
    expect(pulled).toBeLessThan(860);
    expect(sheetExtent({ detents: half, from: 800, travel: -1_000, band }).extent).toBeLessThan(pulled);
  });
});

describe("the rubber band", () => {
  it("approaches its dimension and never reaches it", () => {
    expect(rubberBand(0)).toBe(0);
    expect(rubberBand(-20)).toBe(0);
    expect(rubberBand(1_000_000)).toBeLessThan(SHEET_BAND.dimension);
    expect(rubberBand(1_000_000)).toBeGreaterThan(SHEET_BAND.dimension - 0.01);
  });

  it("resists more the further it is pulled, and is 1:1 for no pull", () => {
    const shown = [10, 40, 160, 640].map((overshoot) => rubberBand(overshoot));
    expect(shown[1]).toBeGreaterThan(shown[0] ?? 0);
    expect(shown[2]).toBeGreaterThan(shown[1] ?? 0);
    expect(shown[3]).toBeGreaterThan(shown[2] ?? 0);
    expect(shown.every((value) => value < SHEET_BAND.dimension)).toBe(true);
    // The band shows less than the finger travelled for any real overshoot.
    expect(rubberBand(160)).toBeLessThan(160);
  });

  it("takes the dimension of the band it is given, including a zero one", () => {
    expect(rubberBand(1_000_000, { coefficient: 1.9, dimension: 60 })).toBeGreaterThan(59.9);
    expect(rubberBand(1_000_000, { coefficient: 1.9, dimension: 60 })).toBeLessThan(60);
    expect(rubberBand(10, { coefficient: 1.9, dimension: 0 })).toBe(0);
  });
});

describe("what letting go does", () => {
  it("settles on the place nearest the release", () => {
    expect(release(half, { origin: 0, extent: 650 })).toEqual({
      action: "settle",
      index: 1,
      extent: 800,
    });
    expect(release(half, { origin: 1, extent: 380 })).toEqual({
      action: "settle",
      index: 0,
      extent: 400,
    });
    // A release 100px past the lowest place is past the threshold as well as
    // past the last stop, so it closes rather than settling back on it.
    expect(release(half, { origin: 1, extent: 300 })).toEqual({
      action: "dismiss",
      cause: "distance",
    });
  });

  it("snaps back when the nearest place is the one it came from", () => {
    expect(release(half, { origin: 1, extent: 780 })).toEqual({
      action: "snap-back",
      index: 1,
      extent: 800,
      reason: "nearest",
    });
  });

  it("takes a tie halfway between two places to the smaller one", () => {
    expect(release(half, { origin: 0, extent: 600 })).toEqual({
      action: "snap-back",
      index: 0,
      extent: 400,
      reason: "nearest",
    });
  });

  it("closes on a slow drag past the threshold below the lowest place", () => {
    expect(release(half, { origin: 0, extent: 400 - 45 })).toEqual({
      action: "dismiss",
      cause: "distance",
    });
    expect(release(half, { origin: 0, extent: 400 - 39 })).toEqual({
      action: "snap-back",
      index: 0,
      extent: 400,
      reason: "nearest",
    });
  });

  it("closes on a fast flick well below the distance threshold", () => {
    expect(release(half, { origin: 0, extent: 392, velocity: 1.2 })).toEqual({
      action: "dismiss",
      cause: "flick",
    });
  });

  it("lands an opening flick a place further even when its momentum stops short", () => {
    // 1px/ms projects 99px from 420, which is nearest the place it came from;
    // a fling is read as intent, so it still moves the sheet one place.
    expect(release(half, { origin: 0, extent: 420, velocity: -1 })).toEqual({
      action: "settle",
      index: 1,
      extent: 800,
    });
  });

  it("lets a hard opening flick skip over a place", () => {
    const three = resolveDetents([0.5, 0.75, 1], { container: 800, content: 800 });
    expect(release(three, { origin: 0, extent: 400, velocity: -4 })).toEqual({
      action: "settle",
      index: 2,
      extent: 800,
    });
  });

  it("refuses to close a sheet that cannot be closed, and snaps it back", () => {
    expect(release(half, { origin: 0, extent: 392, velocity: 1.2, dismissible: false })).toEqual({
      action: "snap-back",
      index: 0,
      extent: 400,
      reason: "refused",
    });
  });

  it("says locked when there is nowhere to drag at all", () => {
    expect(release(fixed, { origin: 0, extent: 500, dismissible: false })).toEqual({
      action: "snap-back",
      index: 0,
      extent: 500,
      reason: "locked",
    });
    expect(release([], { origin: 0, extent: 0 })).toEqual({
      action: "snap-back",
      index: -1,
      extent: 0,
      reason: "locked",
    });
  });

  it("settles for a drag caught between places, which can never snap back", () => {
    expect(release(half, { origin: -1, extent: 700 })).toEqual({
      action: "settle",
      index: 1,
      extent: 800,
    });
  });

  it("reads an unusable extent as the place it started on", () => {
    expect(release(half, { origin: 0, extent: Number.NaN })).toEqual({
      action: "snap-back",
      index: 0,
      extent: 400,
      reason: "nearest",
    });
  });

  it("settles on each detent when released exactly on it", () => {
    const places = quartersForRelease();
    for (let index = 0; index < places.length; index += 1) {
      const detent = places[index];
      if (detent === undefined) {
        continue;
      }
      // Origin -1 so that a release on a place is always a settle, which is
      // what a host reports as a resting-place change.
      expect(release(places, { origin: -1, extent: detent.extent })).toEqual({
        action: "settle",
        index,
        extent: detent.extent,
      });
    }
  });
});

/** Three places a release can settle on, for the boundary table. */
function quartersForRelease(): readonly ResolvedDetent[] {
  return resolveDetents([0.25, 0.5, 0.75], { container: 1000, content: 1000 });
}

describe("the direction", () => {
  const edges: readonly SheetDirection[] = ["bottom", "top", "left", "right"];

  it("reduces a pointer movement to closing travel for every edge", () => {
    // bottom and top read y; left and right read x. Positive x is toward
    // closing for a right sheet and away from it for a left one.
    expect(edges.map((edge) => dragTravel(edge, { x: 30, y: 30 }))).toEqual([30, -30, -30, 30]);
    expect(
      edges.map((edge) =>
        dragTravel(edge, {
          x: edge === "left" ? -30 : 30,
          y: edge === "top" ? -30 : 30,
        }),
      ),
    ).toEqual([30, 30, 30, 30]);
  });

  it("ignores the movement across the axis", () => {
    expect(dragTravel("bottom", { x: 900, y: 30 })).toBe(30);
    expect(dragTravel("left", { x: -30, y: 900 })).toBe(30);
  });

  it("mirrors the translation of the four edges", () => {
    expect(edges.map((edge) => sheetTranslate(edge, 50))).toEqual([
      { x: 0, y: 50 },
      { x: 0, y: -50 },
      { x: -50, y: 0 },
      { x: 50, y: 0 },
    ]);
  });

  it("reports the axis each edge travels along", () => {
    expect(edges.map(sheetAxis)).toEqual(["y", "y", "x", "x"]);
  });

  it("runs one drag model on every edge: the same travel gives the same extent", () => {
    const pointer = { x: 300, y: 300 };
    const extents = edges.map(
      (edge) =>
        sheetExtent({
          detents: half,
          from: 800,
          travel: Math.abs(dragTravel(edge, edge === "left" || edge === "top" ? { x: -300, y: -300 } : pointer)),
        }).extent,
    );
    expect(extents).toEqual([500, 500, 500, 500]);
  });
});
