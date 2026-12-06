import { describe, expect, it } from "vite-plus/test";
import {
  autoscrollVelocity,
  clampPoint,
  distanceBetween,
  intersection,
  intersectionArea,
  rectContains,
  slotAt,
  trackFromRects,
  type Rect,
} from "../src/pure/geometry";
import { forall, gen } from "../../../scripts/lib/verify-kit";

const finiteRect = gen.record({
  x: gen.int(-200, 200),
  y: gen.int(-200, 200),
  width: gen.int(-100, 300),
  height: gen.int(-100, 300),
});

const nonDegenerateRect = gen.record({
  x: gen.int(-200, 200),
  y: gen.int(-200, 200),
  width: gen.int(0, 300),
  height: gen.int(0, 300),
});

const finitePoint = gen.record({
  x: gen.int(-300, 300),
  y: gen.int(-300, 300),
});

describe("runtime geometry invariants", () => {
  it("rectContains(r, clampPoint(p, r)) always holds for any finite rect (even negative bounds)", () => {
    forall(gen.record({ r: finiteRect, p: finitePoint }), ({ r, p }) => {
      const clamped = clampPoint(p, r);
      expect(rectContains(r, clamped)).toBe(true);
      expect(clampPoint(clamped, r)).toEqual(clamped);
    });
  });

  it("intersection is commutative, positive-area, and bounded by input areas", () => {
    forall(gen.record({ a: nonDegenerateRect, b: nonDegenerateRect }), ({ a, b }) => {
      const ab = intersection(a, b);
      const ba = intersection(b, a);
      expect(ab).toEqual(ba);
      const area = intersectionArea(a, b);
      if (ab === undefined) {
        expect(area).toBe(0);
      } else {
        expect(ab.width).toBeGreaterThan(0);
        expect(ab.height).toBeGreaterThan(0);
        expect(area).toBeCloseTo(ab.width * ab.height, 8);
        expect(area).toBeLessThanOrEqual(Math.min(a.width * a.height, b.width * b.height) + 1e-9);
        const mid = { x: ab.x + ab.width / 2, y: ab.y + ab.height / 2 };
        expect(rectContains(a, mid)).toBe(true);
        expect(rectContains(b, mid)).toBe(true);
      }
      expect(distanceBetween(a, b)).toBeCloseTo(distanceBetween(b, a), 8);
    });
  });

  it("trackFromRects keeps keyAt/indexOf bijective and startOf finite & non-decreasing even with duplicate or NaN rects", () => {
    const keyGen = gen.pick(["a", "b", "c", "d", "e", "f"]);
    const itemGen = gen.record({
      key: keyGen,
      broken: gen.bool(0.15),
      missing: gen.bool(0.15),
      start: gen.int(-20, 400),
      size: gen.int(0, 80),
      cross: gen.int(0, 120),
    });

    forall(gen.record({ items: gen.array(itemGen, 0, 14), axis: gen.pick(["x", "y"] as const) }), ({ items, axis }) => {
      const rectMap = new Map<string, Rect>();
      const keys: string[] = [];
      for (const item of items) {
        keys.push(item.key);
        if (!item.missing && !rectMap.has(item.key)) {
          const pos = item.broken ? Number.NaN : item.start;
          const dim = item.broken ? Number.NaN : item.size;
          rectMap.set(
            item.key,
            axis === "y"
              ? { x: item.cross, y: pos, width: 40, height: dim }
              : { x: pos, y: item.cross, width: dim, height: 40 },
          );
        }
      }

      const track = trackFromRects(keys, (k) => rectMap.get(k), axis, 1);

      expect(Number.isFinite(track.total)).toBe(true);
      let prevStart = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < track.count; i += 1) {
        const key = track.keyAt(i);
        expect(track.indexOf(key)).toBe(i);
        const s = track.startOf(i);
        expect(Number.isFinite(s)).toBe(true);
        expect(s).toBeGreaterThanOrEqual(prevStart);
        prevStart = s;
      }

      if (track.count > 0) {
        const probed = slotAt(track, -50, 0.5);
        expect(probed).toBeGreaterThanOrEqual(0);
        expect(probed).toBeLessThan(track.count);
        const probedEnd = slotAt(track, track.total + 50, 0.99);
        expect(probedEnd).toBeGreaterThanOrEqual(0);
        expect(probedEnd).toBeLessThan(track.count);
      } else {
        expect(track.indexAt(0)).toBe(-1);
        expect(slotAt(track, 0, 0.5)).toBe(-1);
      }
    });
  });

  it("autoscrollVelocity respects bounds, signs, and exhausted axes", () => {
    forall(
      gen.record({
        frame: nonDegenerateRect,
        pointer: finitePoint,
        canScroll: gen.record({
          up: gen.bool(),
          down: gen.bool(),
          left: gen.bool(),
          right: gen.bool(),
        }),
        threshold: gen.int(1, 80),
        maxSpeed: gen.int(10, 1000),
      }),
      ({ frame, pointer, canScroll, threshold, maxSpeed }) => {
        const v = autoscrollVelocity(pointer, frame, canScroll, { threshold, maxSpeed });
        expect(Number.isFinite(v.x)).toBe(true);
        expect(Number.isFinite(v.y)).toBe(true);
        expect(Math.abs(v.x)).toBeLessThanOrEqual(maxSpeed + 1e-9);
        expect(Math.abs(v.y)).toBeLessThanOrEqual(maxSpeed + 1e-9);
        if (!canScroll.left) expect(v.x).toBeGreaterThanOrEqual(0);
        if (!canScroll.right) expect(v.x).toBeLessThanOrEqual(0);
        if (!canScroll.up) expect(v.y).toBeGreaterThanOrEqual(0);
        if (!canScroll.down) expect(v.y).toBeLessThanOrEqual(0);
      },
    );
  });
});
