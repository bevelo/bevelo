import { describe, expect, it } from "vite-plus/test";
import {
  gaugeAngle,
  gaugeAngleRange,
  gaugePointAtAngle,
  gaugeValueAtAngle,
  gaugeValueAtPoint,
} from "../../src/foundation/gauge";

const full = { min: 0, max: 100 } as const;

describe("gaugeAngleRange", () => {
  it("starts at 12 o'clock and sweeps a full turn by default", () => {
    expect(gaugeAngleRange(full)).toEqual({ startAngle: -90, sweepAngle: 360 });
  });

  it("keeps the caller's start as written, not folded into [0, 360)", () => {
    expect(gaugeAngleRange({ ...full, startAngle: -180, sweepAngle: 90 })).toEqual({
      startAngle: -180,
      sweepAngle: 90,
    });
  });

  it("clamps a sweep to one turn in either direction", () => {
    expect(gaugeAngleRange({ ...full, sweepAngle: 720 }).sweepAngle).toBe(360);
    expect(gaugeAngleRange({ ...full, sweepAngle: -720 }).sweepAngle).toBe(-360);
  });

  it("reads a broken start or sweep as the default", () => {
    expect(gaugeAngleRange({ ...full, startAngle: Number.NaN, sweepAngle: Number.NaN })).toEqual({
      startAngle: -90,
      sweepAngle: 360,
    });
    expect(gaugeAngleRange({ ...full, sweepAngle: Number.POSITIVE_INFINITY }).sweepAngle).toBe(360);
  });
});

describe("gaugeAngle", () => {
  it("maps the value onto the sweep from 12 o'clock", () => {
    expect(gaugeAngle(0, full)).toBe(-90);
    expect(gaugeAngle(25, full)).toBe(0);
    expect(gaugeAngle(50, full)).toBe(90);
    expect(gaugeAngle(75, full)).toBe(180);
    expect(gaugeAngle(100, full)).toBe(270);
  });

  it("maps onto a partial sweep", () => {
    const half = { ...full, startAngle: 0, sweepAngle: 180 } as const;
    expect(gaugeAngle(0, half)).toBe(0);
    expect(gaugeAngle(50, half)).toBe(90);
    expect(gaugeAngle(100, half)).toBe(180);
  });

  it("sweeps counter-clockwise for a negative sweep", () => {
    expect(gaugeAngle(100, { ...full, startAngle: 0, sweepAngle: -180 })).toBe(-180);
    expect(gaugeAngle(50, { ...full, startAngle: 0, sweepAngle: -180 })).toBe(-90);
  });

  it("clamps the value into the range first", () => {
    expect(gaugeAngle(150, full)).toBe(270);
    expect(gaugeAngle(-50, full)).toBe(-90);
    expect(gaugeAngle(Number.NaN, full)).toBe(-90);
  });

  it("puts every value at the start of a collapsed range", () => {
    expect(gaugeAngle(50, { min: 50, max: 50 })).toBe(-90);
  });

  it("puts every value at the start of a zero sweep", () => {
    expect(gaugeAngle(50, { ...full, sweepAngle: 0 })).toBe(-90);
  });

  it("does not round the share before multiplying, so the end is exact", () => {
    // Two decimals of a 359-degree sweep would land a third of a degree short.
    expect(gaugeAngle(1, { ...full, sweepAngle: 359 })).toBeCloseTo(-90 + 3.59, 10);
  });
});

describe("gaugeValueAtAngle", () => {
  it("inverts a full turn's angles", () => {
    expect(gaugeValueAtAngle(-90, full)).toBe(0);
    expect(gaugeValueAtAngle(0, full)).toBe(25);
    expect(gaugeValueAtAngle(90, full)).toBe(50);
    expect(gaugeValueAtAngle(180, full)).toBe(75);
  });

  it("reads a full turn's seam as the minimum: its end is its start", () => {
    expect(gaugeAngle(100, full)).toBe(270);
    expect(gaugeValueAtAngle(270, full)).toBe(0);
  });

  it("inverts a half gauge and clamps outside it to the nearer end", () => {
    const half = { ...full, startAngle: -90, sweepAngle: 180 } as const;
    expect(gaugeValueAtAngle(-90, half)).toBe(0);
    expect(gaugeValueAtAngle(0, half)).toBe(50);
    expect(gaugeValueAtAngle(90, half)).toBe(100);
    // 10 degrees past the end is the maximum; 10 degrees before the start the minimum.
    expect(gaugeValueAtAngle(100, half)).toBe(100);
    expect(gaugeValueAtAngle(-100, half)).toBe(0);
    // Equidistant from both ends: the end wins, deterministically.
    expect(gaugeValueAtAngle(180, half)).toBe(100);
  });

  it("inverts a counter-clockwise sweep", () => {
    const backwards = { ...full, startAngle: 0, sweepAngle: -180 } as const;
    expect(gaugeValueAtAngle(0, backwards)).toBe(0);
    expect(gaugeValueAtAngle(-90, backwards)).toBe(50);
    expect(gaugeValueAtAngle(-180, backwards)).toBe(100);
    expect(gaugeValueAtAngle(-190, backwards)).toBe(100);
    expect(gaugeValueAtAngle(10, backwards)).toBe(0);
  });

  it("folds a whole turn of difference back onto the start", () => {
    expect(gaugeValueAtAngle(360, { ...full, startAngle: 0 })).toBe(0);
    expect(gaugeValueAtAngle(-720, { ...full, startAngle: 0 })).toBe(0);
  });

  it("answers the minimum for a broken angle or a gauge with no sweep", () => {
    expect(gaugeValueAtAngle(Number.NaN, full)).toBe(0);
    expect(gaugeValueAtAngle(Number.POSITIVE_INFINITY, full)).toBe(0);
    expect(gaugeValueAtAngle(180, { ...full, sweepAngle: 0 })).toBe(0);
  });

  it("round-trips a value through its angle for a partial sweep", () => {
    const options = { min: 10, max: 90, startAngle: 20, sweepAngle: 300 } as const;
    for (const value of [10, 30, 55, 90]) {
      expect(gaugeValueAtAngle(gaugeAngle(value, options), options)).toBeCloseTo(value, 8);
    }
  });
});

describe("gaugeValueAtPoint", () => {
  const centre = { x: 100, y: 100 } as const;
  const ring = { min: 0, max: 100, startAngle: 0, sweepAngle: 360 } as const;

  it("reads the direction of the pointer, not its distance", () => {
    expect(gaugeValueAtPoint({ x: 200, y: 100 }, centre, ring)).toBe(0);
    expect(gaugeValueAtPoint({ x: 50, y: 100 }, centre, ring)).toBe(50);
    expect(gaugeValueAtPoint({ x: 100, y: 200 }, centre, ring)).toBe(25);
    expect(gaugeValueAtPoint({ x: 100, y: 0 }, centre, ring)).toBe(75);
  });

  it("answers the minimum for a pointer on the centre, where there is no direction", () => {
    expect(gaugeValueAtPoint(centre, centre, ring)).toBe(0);
  });

  it("answers the minimum for a broken coordinate", () => {
    expect(gaugeValueAtPoint({ x: Number.NaN, y: 100 }, centre, ring)).toBe(0);
    expect(gaugeValueAtPoint({ x: 100, y: 100 }, { x: 0, y: Number.NaN }, ring)).toBe(0);
  });
});

describe("gaugePointAtAngle", () => {
  it("places a point on the circle", () => {
    expect(gaugePointAtAngle(0, { x: 0, y: 0 }, 10)).toEqual({ x: 10, y: 0 });
    const down = gaugePointAtAngle(90, { x: 0, y: 0 }, 10);
    expect(down.x).toBeCloseTo(0, 10);
    expect(down.y).toBeCloseTo(10, 10);
    const up = gaugePointAtAngle(-90, { x: 5, y: 5 }, 10);
    expect(up.x).toBeCloseTo(5, 10);
    expect(up.y).toBeCloseTo(-5, 10);
  });

  it("puts a broken angle or a zero radius at the centre", () => {
    expect(gaugePointAtAngle(Number.NaN, { x: 3, y: 4 }, 10)).toEqual({ x: 13, y: 4 });
    expect(gaugePointAtAngle(90, { x: 3, y: 4 }, 0)).toEqual({ x: 3, y: 4 });
    expect(gaugePointAtAngle(90, { x: 3, y: 4 }, -5)).toEqual({ x: 3, y: 4 });
  });
});