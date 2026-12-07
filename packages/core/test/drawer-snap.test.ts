// The drawer's snap points as arithmetic: what a point is in px, which places
// survive, where a step lands, what a release decides, and the spring it runs on.
// A browser proves the gesture; these prove the numbers it is decided with.

import { describe, expect, it } from "vite-plus/test";
import {
  closedExtent,
  decideDrawerRelease,
  drawerSpring,
  nearestSnapIndex,
  projectFling,
  resolveSnapPoints,
  snapExtent,
  snapIndexOf,
  stepSnapIndex,
} from "../src/foundation/popups/drawer-snap";
import type { ResolvedSnapPoint } from "../src/foundation/popups/drawer-snap";

const context = { container: 800, content: 400, rem: 16 };

/** Builds resolved places from extents, the way the engine hands them to the release. */
function places(...extents: number[]): ResolvedSnapPoint[] {
  return extents.map((extent, index) => ({ id: String(index), value: extent, extent }));
}

describe("snapExtent", () => {
  it("reads a fraction up to 1 against the container, and px above it", () => {
    expect(snapExtent(0.5, context)).toBe(400);
    expect(snapExtent(1, context)).toBe(800);
    expect(snapExtent(320, context)).toBe(320);
  });

  it("reads content as the panel's own size", () => {
    expect(snapExtent("content", context)).toBe(400);
  });

  it("reads px, rem and percentage strings", () => {
    expect(snapExtent("240px", context)).toBe(240);
    expect(snapExtent("2rem", context)).toBe(32);
    expect(snapExtent("25%", context)).toBe(200);
  });

  it("reads rem against the root font size the host measured, not a fixed 16px", () => {
    expect(snapExtent("2rem", { ...context, rem: 20 })).toBe(40);
  });

  it("answers NaN for a string it does not read", () => {
    expect(snapExtent("half" as never, context)).toBeNaN();
  });
});

describe("resolveSnapPoints", () => {
  it("sorts ascending and caps every place at the panel's size", () => {
    const resolved = resolveSnapPoints([1, 0.25, 0.5], context);
    expect(resolved.map((point) => point.extent)).toEqual([200, 400]);
  });

  it("merges places within a pixel, and the later one names the place", () => {
    const resolved = resolveSnapPoints([0.25, 200.4], { container: 800, content: 800, rem: 16 });
    expect(resolved).toHaveLength(1);
    expect(resolved[0]!.id).toBe("200.4");
  });

  it("drops zero, negative and unreadable points, which are not places", () => {
    const resolved = resolveSnapPoints([0, -20, "nonsense" as never, 0.5], context);
    expect(resolved.map((point) => point.id)).toEqual(["0.5"]);
  });

  it("does not reorder the caller's list", () => {
    const input = [1, 0.5];
    resolveSnapPoints(input, context);
    expect(input).toEqual([1, 0.5]);
  });

  it("gives each place the id the host wrote", () => {
    expect(resolveSnapPoints(["content"], context)[0]!.id).toBe("content");
    // 0.5 and 1 both resolve to 400px, so the later one, 1, names the merged place.
    const merged = resolveSnapPoints([0.25, 0.5, 1], context);
    expect(snapIndexOf(merged, "1")).toBe(1);
    expect(snapIndexOf(merged, "0.5")).toBe(-1);
    expect(snapIndexOf(resolveSnapPoints([0.25], context), "1")).toBe(-1);
  });
});

describe("nearestSnapIndex", () => {
  it("picks the nearest place, and a tie goes to the smaller one", () => {
    const points = places(100, 300);
    expect(nearestSnapIndex(points, 120)).toBe(0);
    expect(nearestSnapIndex(points, 200)).toBe(0);
    expect(nearestSnapIndex(points, 260)).toBe(1);
  });

  it("answers -1 for no places and for a position that is not a number", () => {
    expect(nearestSnapIndex([], 10)).toBe(-1);
    expect(nearestSnapIndex(places(100), Number.NaN)).toBe(-1);
  });
});

describe("stepSnapIndex", () => {
  it("moves one place, and does not wrap for an arrow key", () => {
    expect(stepSnapIndex(3, 0, 1, false)).toBe(1);
    expect(stepSnapIndex(3, 2, 1, false)).toBe(2);
    expect(stepSnapIndex(3, 0, -1, false)).toBe(0);
  });

  it("wraps a handle press from the largest place to the smallest", () => {
    expect(stepSnapIndex(3, 0, 1, true)).toBe(1);
    expect(stepSnapIndex(3, 2, 1, true)).toBe(0);
  });

  it("answers -1 with no places", () => {
    expect(stepSnapIndex(0, 0, 1, true)).toBe(-1);
  });
});

describe("closedExtent", () => {
  it("is further off the edge on a bottom or top sheet than on a side one", () => {
    expect(closedExtent("bottom")).toBe(-120);
    expect(closedExtent("top")).toBe(-120);
    expect(closedExtent("left")).toBe(-32);
    expect(closedExtent("right")).toBe(-32);
  });
});

describe("decideDrawerRelease", () => {
  const one = places(400);
  const three = places(100, 400, 700);

  it("settles on the nearest place for a slow release", () => {
    expect(decideDrawerRelease({ points: three, extent: 420, velocity: 0, dismissible: true })).toEqual({
      action: "settle",
      index: 1,
      refused: false,
    });
  });

  it("closes a slow release nearer to closed than to any place", () => {
    expect(decideDrawerRelease({ points: one, extent: 100, velocity: 0, dismissible: true })).toEqual({
      action: "close",
    });
  });

  it("closes a fast fling down from the smallest place", () => {
    expect(decideDrawerRelease({ points: one, extent: 320, velocity: 1.6, dismissible: true })).toEqual({
      action: "close",
    });
  });

  it("stops a fling down from the largest place at a lower place, not at closed", () => {
    const release = decideDrawerRelease({ points: three, extent: 700, velocity: 0.6, dismissible: true });
    expect(release).toEqual({ action: "settle", index: 1, refused: false });
  });

  it("lets a fling up from the smallest place pass the middle one", () => {
    const release = decideDrawerRelease({ points: three, extent: 100, velocity: -5, dismissible: true });
    expect(release).toEqual({ action: "settle", index: 2, refused: false });
  });

  it("refuses a close that the drawer may not make, and springs back to the nearest place", () => {
    expect(decideDrawerRelease({ points: one, extent: 300, velocity: 0, dismissible: false })).toEqual({
      action: "settle",
      index: 0,
      refused: true,
    });
    expect(decideDrawerRelease({ points: one, extent: 300, velocity: 2, dismissible: false })).toEqual({
      action: "settle",
      index: 0,
      refused: true,
    });
  });

  it("does not refuse a release that never went below the smallest place", () => {
    expect(decideDrawerRelease({ points: one, extent: 399.8, velocity: 0, dismissible: false })).toEqual({
      action: "settle",
      index: 0,
      refused: false,
    });
  });

  it("closes a slow release that travelled the explicit threshold below the smallest place", () => {
    expect(
      decideDrawerRelease({ points: one, extent: 300, velocity: 0, dismissible: true, dismissThreshold: 96 }),
    ).toEqual({ action: "close" });
  });

  it("treats a velocity exactly at the flick as a drag, not a fling", () => {
    const release = decideDrawerRelease({ points: three, extent: 700, velocity: 0.5, dismissible: true });
    expect(release).toEqual({ action: "settle", index: 2, refused: false });
  });
});

describe("projectFling", () => {
  it("projects a fling a hundred times its velocity, the sheet's momentum rate", () => {
    expect(projectFling(1)).toBeCloseTo(99, 6);
    expect(projectFling(0)).toBe(0);
  });
});

describe("drawerSpring", () => {
  it("is critically damped at 0.34s, and rises stiffer and less damped for a fast release", () => {
    const slow = drawerSpring();
    const omega = (2 * Math.PI) / 0.34;
    expect(slow.stiffness).toBeCloseTo(omega * omega, 6);
    expect(slow.damping).toBeCloseTo(2 * omega, 6);
    const fast = drawerSpring({ fast: true });
    expect(fast.damping).toBeCloseTo(2 * 0.88 * omega, 6);
  });

  it("settles without overshoot and in 0.2s under reduced motion", () => {
    const reduced = drawerSpring({ reduced: true, fast: true });
    const omega = (2 * Math.PI) / 0.2;
    expect(reduced.damping).toBeCloseTo(2 * omega, 6);
  });
});
