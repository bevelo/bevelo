import { describe, expect, it } from "vite-plus/test";
import {
  gaugeIndeterminate,
  gaugeRegionArcs,
  gaugeTicks,
  MAX_GAUGE_TICKS,
} from "../../src/foundation/gauge";

const full = { min: 0, max: 100 } as const;

describe("gaugeTicks", () => {
  it("lays ticks out from the minimum to the maximum, ends included", () => {
    const ticks = gaugeTicks({ ...full, startAngle: 0, sweepAngle: 180, count: 3 });
    expect(ticks).toEqual([
      { index: 0, fraction: 0, value: 0, angle: 0, major: true },
      { index: 1, fraction: 0.5, value: 50, angle: 90, major: true },
      { index: 2, fraction: 1, value: 100, angle: 180, major: true },
    ]);
  });

  it("marks every nth tick major, and always the ends", () => {
    const ticks = gaugeTicks({ ...full, count: 5, majorEvery: 2 });
    expect(ticks.map((tick) => tick.major)).toEqual([true, false, true, false, true]);
  });

  it("keeps the ends major even when they do not fall on the mark", () => {
    const ticks = gaugeTicks({ ...full, count: 4, majorEvery: 5 });
    expect(ticks.map((tick) => tick.major)).toEqual([true, false, false, true]);
  });

  it("needs two ticks to be a scale", () => {
    expect(gaugeTicks({ ...full, count: 1 })).toEqual([]);
    expect(gaugeTicks({ ...full, count: 0 })).toEqual([]);
    expect(gaugeTicks({ ...full, count: -3 })).toEqual([]);
    expect(gaugeTicks({ ...full, count: Number.NaN })).toEqual([]);
  });

  it("floors a fractional count", () => {
    expect(gaugeTicks({ ...full, count: 2.9 })).toHaveLength(2);
  });

  it("guards against a runaway count", () => {
    const ticks = gaugeTicks({ ...full, count: 10_000 });
    expect(ticks).toHaveLength(MAX_GAUGE_TICKS);
    expect(ticks[ticks.length - 1]?.fraction).toBe(1);
  });

  it("reads a broken major step as every tick", () => {
    expect(gaugeTicks({ ...full, count: 3, majorEvery: 0 }).every((tick) => tick.major)).toBe(true);
    expect(gaugeTicks({ ...full, count: 3, majorEvery: Number.NaN }).every((tick) => tick.major)).toBe(true);
  });

  it("puts every tick at one value for a collapsed range", () => {
    const ticks = gaugeTicks({ min: 50, max: 50, count: 3 });
    expect(ticks.map((tick) => tick.value)).toEqual([50, 50, 50]);
  });

  it("follows a counter-clockwise sweep's angles", () => {
    const ticks = gaugeTicks({ ...full, startAngle: 90, sweepAngle: -180, count: 3 });
    expect(ticks.map((tick) => tick.angle)).toEqual([90, 0, -90]);
  });
});

describe("gaugeRegionArcs", () => {
  it("is one optimal band for a plain meter with no thresholds", () => {
    const arcs = gaugeRegionArcs({ ...full, startAngle: 0, sweepAngle: 360 });
    expect(arcs).toHaveLength(1);
    expect(arcs[0]).toEqual({
      region: "middle",
      fromValue: 0,
      toValue: 100,
      fromFraction: 0,
      toFraction: 1,
      startAngle: 0,
      endAngle: 360,
      state: "optimal",
    });
  });

  it("cuts a middle-optimum meter into critical, optimal and critical bands", () => {
    const arcs = gaugeRegionArcs({ ...full, low: 30, high: 70, optimum: 50, startAngle: 0, sweepAngle: 180 });
    expect(arcs.map((arc) => arc.region)).toEqual(["low", "middle", "high"]);
    expect(arcs.map((arc) => arc.state)).toEqual(["critical", "optimal", "critical"]);
    expect(arcs[1]?.fromFraction).toBeCloseTo(0.3, 10);
    expect(arcs[1]?.endAngle).toBeCloseTo(126, 10);
  });

  it("follows the optimum to the low end", () => {
    const arcs = gaugeRegionArcs({ ...full, low: 30, high: 70, optimum: 10 });
    expect(arcs.map((arc) => arc.state)).toEqual(["optimal", "suboptimal", "critical"]);
  });

  it("follows the optimum to the high end", () => {
    const arcs = gaugeRegionArcs({ ...full, low: 30, high: 70, optimum: 90 });
    expect(arcs.map((arc) => arc.state)).toEqual(["critical", "suboptimal", "optimal"]);
  });

  it("leaves out a band with no width", () => {
    const arcs = gaugeRegionArcs({ ...full, low: 0, high: 70 });
    expect(arcs.map((arc) => arc.region)).toEqual(["middle", "high"]);
    expect(arcs.map((arc) => arc.fromValue)).toEqual([0, 70]);
  });

  it("draws nothing for a range with no span", () => {
    expect(gaugeRegionArcs({ min: 50, max: 50 })).toEqual([]);
  });

  it("clamps thresholds into the range before cutting bands", () => {
    const arcs = gaugeRegionArcs({ ...full, low: 300, high: 400, optimum: 50, startAngle: 0, sweepAngle: 360 });
    expect(arcs.map((arc) => arc.region)).toEqual(["low"]);
    expect(arcs[0]?.toFraction).toBe(1);
  });

  it("follows a counter-clockwise sweep's angles", () => {
    const arcs = gaugeRegionArcs({ ...full, low: 30, high: 70, optimum: 50, startAngle: 0, sweepAngle: -180 });
    expect(arcs[0]?.startAngle).toBe(0);
    expect(arcs[0]?.endAngle).toBeCloseTo(-54, 10);
    expect(arcs[2]?.endAngle).toBeCloseTo(-180, 10);
  });
});

describe("gaugeIndeterminate", () => {
  it("is true where no value is known", () => {
    expect(gaugeIndeterminate(null)).toBe(true);
    expect(gaugeIndeterminate(undefined)).toBe(true);
    expect(gaugeIndeterminate(Number.NaN)).toBe(true);
    expect(gaugeIndeterminate(Number.POSITIVE_INFINITY)).toBe(true);
  });

  it("is false for any number, zero included", () => {
    expect(gaugeIndeterminate(0)).toBe(false);
    expect(gaugeIndeterminate(-1)).toBe(false);
    expect(gaugeIndeterminate(50)).toBe(false);
  });
});
