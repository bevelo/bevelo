// The ink codec with pressure: a stroke whose pressure varies carries it, one that does not is written
// in the plain layout byte for byte, and bytes the plain encoder wrote decode as they always did.

import { describe, expect, it } from "vite-plus/test";
import { decodeStroke, encodeStroke, INK_PRECISION, INK_PRESSURE_PRECISION, pressureVaries } from "../src/draw";
import type { InkPoint } from "../src/draw";

/** The 200-point curve the plain codec's size is measured on, optionally with a pressure that rises and falls. */
function stroke(count: number, withPressure: boolean): InkPoint[] {
  const points: InkPoint[] = [];
  for (let index = 0; index < count; index += 1) {
    const t = index / count;
    const x = 300 + Math.cos(t * Math.PI * 1.5) * 120;
    const y = 400 + Math.sin(t * Math.PI * 1.5) * 90;
    points.push(withPressure ? { x, y, pressure: 0.3 + 0.5 * Math.sin(t * Math.PI) + 0.05 * Math.sin(index * 0.7) } : { x, y });
  }
  return points;
}

describe("the ink codec: old byte strings", () => {
  // Written by encodeStroke before pressure existed, for these four points.
  const OLD_BYTES = [128, 10, 128, 20, 64, 95, 207, 13, 224, 20, 144, 203, 1, 253, 39];
  const OLD_POINTS: InkPoint[] = [
    { x: 10, y: 20 },
    { x: 10.5, y: 19.25 },
    { x: -3.125, y: 40 },
    { x: 200, y: 0.015625 },
  ];

  it("decode to the same points, with no pressure field", () => {
    const decoded = decodeStroke(Uint8Array.from(OLD_BYTES));
    expect(decoded).toEqual(OLD_POINTS);
    for (const point of decoded) expect("pressure" in point).toBe(false);
  });

  it("are still what the encoder writes for a stroke without pressure", () => {
    expect(Array.from(encodeStroke(OLD_POINTS))).toEqual(OLD_BYTES);
  });

  it("are what the encoder writes for a stroke of one pressure", () => {
    const flat = OLD_POINTS.map((point) => ({ ...point, pressure: 0.8 }));
    expect(pressureVaries(flat)).toBe(false);
    expect(Array.from(encodeStroke(flat))).toEqual(OLD_BYTES);
  });
});

describe("the ink codec: pressure", () => {
  it("round-trips coordinates and pressure within the format's precision", () => {
    const original = stroke(200, true);
    expect(pressureVaries(original)).toBe(true);
    const decoded = decodeStroke(encodeStroke(original));
    expect(decoded).toHaveLength(original.length);
    for (let index = 0; index < original.length; index += 1) {
      const before = original[index];
      const after = decoded[index];
      if (before === undefined || after === undefined) throw new Error("missing point");
      expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(0.5 / INK_PRECISION);
      expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(0.5 / INK_PRECISION);
      expect(Math.abs((after.pressure ?? -1) - (before.pressure ?? 0))).toBeLessThanOrEqual(0.5 / INK_PRESSURE_PRECISION);
    }
  });

  it("round-trips a stroke without pressure as points without pressure", () => {
    const decoded = decodeStroke(encodeStroke(stroke(50, false)));
    expect(decoded).toHaveLength(50);
    for (const point of decoded) expect(point.pressure).toBeUndefined();
  });

  it("stores a sample with no pressure at the nominal one when its neighbours vary", () => {
    const decoded = decodeStroke(encodeStroke([{ x: 0, y: 0, pressure: 0.1 }, { x: 1, y: 1 }, { x: 2, y: 2, pressure: 1 }]));
    expect(decoded.map((point) => point.pressure)).toEqual([26 / 255, 128 / 255, 1]);
  });

  it("starts a varying stroke with the version header, and the pressure costs about a byte a point", () => {
    const plain = encodeStroke(stroke(200, false));
    const pressured = encodeStroke(stroke(200, true));
    expect(Array.from(pressured.slice(0, 3))).toEqual([0x80, 0x00, 1]);
    expect(pressured.length - plain.length).toBeGreaterThan(200);
    expect(pressured.length - plain.length).toBeLessThanOrEqual(3 + 200 * 1.1);
    expect(pressured.length / 200).toBeLessThan(5);
  });

  it("skips non-finite samples with their pressure", () => {
    const decoded = decodeStroke(
      encodeStroke([{ x: 0, y: 0, pressure: 0.2 }, { x: Number.NaN, y: 1, pressure: 0.9 }, { x: 4, y: 4, pressure: 0.6 }]),
    );
    expect(decoded).toEqual([{ x: 0, y: 0, pressure: 51 / 255 }, { x: 4, y: 4, pressure: 153 / 255 }]);
  });

  it("a truncated versioned stream decodes the points it fully contains", () => {
    const full = encodeStroke([{ x: 0, y: 0, pressure: 0.1 }, { x: 10, y: 10, pressure: 0.5 }, { x: 20, y: 20, pressure: 0.9 }]);
    const partial = decodeStroke(full.slice(0, full.length - 1));
    expect(partial).toHaveLength(2);
    expect(decodeStroke(full.slice(0, 2))).toEqual([]);
  });

  it("an unknown version decodes to no points rather than garbage", () => {
    expect(decodeStroke(Uint8Array.from([0x80, 0x00, 7, 2, 2, 2]))).toEqual([]);
  });
});
