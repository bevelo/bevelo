import { describe, expect, it } from "vite-plus/test";
import {
  buildSamples, createSpatialIndex, createStampWalker, createStrokeBuilder, erasePixels, expandToGroups, fillRegion, groupStrokes,
  hash01, hitStroke, INK_BRUSH_ORDER, INK_BRUSHES, isBrushId, lassoTakesStroke, recolorStrokes, removeStrokes, selectionOutline,
  snapToRuler, strokeBounds, strokeFillBarrier, strokesTouchedBy, sweepStroke, transformFills, transformStrokes, ungroupStrokes,
  type InkInput, type InkPathSink, type InkStroke, type Point,
} from "../src/index";
import { combineResponses, responseValue, type InkBezierResponse } from "../src/pure/responses";

const line = (from: Point, to: Point, steps = 20, pressure?: number): InkInput[] =>
  Array.from({ length: steps + 1 }, (_, i) => ({
    x: from.x + ((to.x - from.x) * i) / steps,
    y: from.y + ((to.y - from.y) * i) / steps,
    time: i * 8,
    ...(pressure === undefined ? {} : { pressure }),
  }));

const stroke = (id: string, inputs: readonly InkInput[], brush: InkStroke["brush"] = "pen", size = 4): InkStroke => ({
  id, brush, color: "#000", opacity: 1, size, nibAngle: 0, seed: 1, samples: buildSamples(inputs, INK_BRUSHES[brush], size),
});

/** The four sides of a square as strokes, with a gap in the top side when `gap` > 0. */
const square = (size: number, gap = 0): InkStroke[] => [
  stroke("top-a", line({ x: 0, y: 0 }, { x: size / 2 - gap / 2, y: 0 })),
  stroke("top-b", line({ x: size / 2 + gap / 2, y: 0 }, { x: size, y: 0 })),
  stroke("right", line({ x: size, y: 0 }, { x: size, y: size })),
  stroke("bottom", line({ x: size, y: size }, { x: 0, y: size })),
  stroke("left", line({ x: 0, y: size }, { x: 0, y: 0 })),
];

describe("brushes", () => {
  it("lists every brush once and recognises ids", () => {
    expect(new Set(INK_BRUSH_ORDER).size).toBe(Object.keys(INK_BRUSHES).length);
    for (const id of INK_BRUSH_ORDER) expect(INK_BRUSHES[id].id).toBe(id);
    expect(isBrushId("crayon")).toBe(true);
    expect(isBrushId("airbrush")).toBe(false);
  });

  it("models marker as a fixed horizontal chisel with denser overlap on horizontal travel", () => {
    const vertical = stroke("mv", line({ x: 0, y: 0 }, { x: 0, y: 120 }, 24), "marker", 24);
    const horizontal = stroke("mh", line({ x: 0, y: 0 }, { x: 120, y: 0 }, 24), "marker", 24);
    const vStamps: { rotation: number; width: number; length: number }[] = [];
    const hStamps: { rotation: number; width: number; length: number }[] = [];
    const paint = INK_BRUSHES.marker.paint;
    if (paint.kind !== "stamped") throw new Error("marker should be stamped");
    createStampWalker(paint, vertical.seed).walk(vertical.samples, vertical.samples.length, (s) => vStamps.push(s));
    createStampWalker(paint, horizontal.seed).walk(horizontal.samples, horizontal.samples.length, (s) => hStamps.push(s));
    expect(vStamps.length).toBeGreaterThan(20);
    expect(hStamps.length).toBeGreaterThan(20);
    for (const s of [...vStamps, ...hStamps]) {
      expect(s.rotation).toBe(0);
      expect(s.length / s.width).toBeCloseTo(1 / 0.375, 2);
    }
    expect(INK_BRUSHES.marker.widthScale).toBeCloseTo(1.45, 2);
    expect(INK_BRUSHES.marker.paint.kind).toBe("stamped");
  });
});


describe("descriptor responses", () => {
  const state = { force: 0, altitude: 0, velocity: 0, direction: 0, durationToStart: 0, durationToEnd: 0, inkAzimuth: 0, weight: 0 };
  const smooth: readonly (readonly [number, number])[] = [[0, 0], [0.25, 0], [0.75, 1], [1, 1]];
  const bezier = (overrides: Partial<InkBezierResponse>): InkBezierResponse => ({ kind: "bezier-points", input: "force", points: smooth, output: [0.4, 1], ...overrides });

  it("maps curve progress into the output range instead of scaling from zero", () => {
    expect(responseValue(bezier({}), state)).toBeCloseTo(0.4, 6);
    expect(responseValue(bezier({}), { ...state, force: 1 })).toBeCloseTo(1, 6);
  });

  it("uses fixed input domains and wide-weight output ranges", () => {
    const response = bezier({ input: "durationToEnd", maxInput: [0, 0.4], maxOutput: [0.2, 0.8] });
    expect(responseValue(response, { ...state, durationToEnd: 0.4, weight: -1 })).toBeCloseTo(1, 6);
    expect(responseValue(response, { ...state, durationToEnd: 0.4, weight: 1 })).toBeCloseTo(0.8, 6);
  });

  it("multiplies descriptor responses by default and follows non-monotonic curves in parameter order", () => {
    const half = bezier({ output: [0.5, 0.5] });
    expect(combineResponses([half, half], state)).toBeCloseTo(0.25, 6);
    const looping = bezier({ input: "velocity", points: [[0, 1], [0.25, 1], [0, 0], [1, 0]], output: [0, 1] });
    expect(responseValue(looping, { ...state, velocity: 0.01 })).toBeGreaterThan(0.95);
  });

  it("starts explicit additive responses at zero", () => {
    const quarter = bezier({ output: [0.25, 0.25], combine: "add" });
    expect(combineResponses([quarter], state)).toBeCloseTo(0.25, 6);
    expect(combineResponses([quarter, quarter], state)).toBeCloseTo(0.5, 6);
  });
});

describe("stroke builder", () => {
  it.each(INK_BRUSH_ORDER)("%s: keeps finite samples ending at the last input", (brush) => {
    const inputs = line({ x: 0, y: 0 }, { x: 100, y: 40 }, 30, 0.6);
    const samples = buildSamples(inputs, INK_BRUSHES[brush], 6);
    expect(samples.length).toBeGreaterThan(5);
    for (const s of samples) for (const v of [s.x, s.y, s.width, s.alpha, s.angle]) expect(Number.isFinite(v)).toBe(true);
    expect(samples.at(-1)).toMatchObject({ x: 100, y: 40 });
  });

  it("keeps pressure visible in fast watercolor and varies pencil opacity", () => {
    const fast = line({ x: 0, y: 0 }, { x: 1600, y: 0 }, 40, 0.8);
    const water = buildSamples(fast, INK_BRUSHES.watercolor, 40);
    expect(water.filter((sample) => sample.alpha > 0.01).length).toBeGreaterThan(20);
    const pencilInputs = (pressure: number) => line({ x: 0, y: 0 }, { x: 60, y: 0 }, 20, pressure).map((input) => ({ ...input, tilt: 0 }));
    const light = buildSamples(pencilInputs(0.2), INK_BRUSHES.pencil, 3).at(-1)!;
    const heavy = buildSamples(pencilInputs(0.8), INK_BRUSHES.pencil, 3).at(-1)!;
    expect(heavy.alpha).toBeGreaterThan(light.alpha);
    expect(light.edgeWidth ?? 0).toBe(0);
  });

  it("keeps stylus watercolor opacity on force alone while touch watercolor responds to velocity", () => {
    expect(INK_BRUSHES.watercolor.widthScale).toBe(2);
    const stylusLow = buildSamples(line({ x: 0, y: 0 }, { x: 80, y: 0 }, 20, 0.25).map((i) => ({ ...i, kind: "stylus" as const, tilt: Math.PI / 4 })), INK_BRUSHES.watercolor, 40);
    const stylusHigh = buildSamples(line({ x: 0, y: 0 }, { x: 80, y: 0 }, 20, 1).map((i) => ({ ...i, kind: "stylus" as const, tilt: Math.PI / 4 })), INK_BRUSHES.watercolor, 40);
    const slowTouch = buildSamples(line({ x: 0, y: 0 }, { x: 60, y: 0 }, 20).map((i, idx) => ({ ...i, time: idx * 25, kind: "touch" as const })), INK_BRUSHES.watercolor, 40);
    const fastTouch = buildSamples(line({ x: 0, y: 0 }, { x: 60, y: 0 }, 20).map((i, idx) => ({ ...i, time: idx * 2, kind: "touch" as const })), INK_BRUSHES.watercolor, 40);
    const mid = <T>(xs: readonly T[]) => xs[Math.floor(xs.length / 2)]!;
    expect(mid(stylusLow).alpha).toBeGreaterThan(0);
    expect(mid(stylusHigh).alpha).toBeLessThanOrEqual(0.25);
    expect(mid(stylusHigh).alpha).toBeGreaterThan(mid(stylusLow).alpha);
    expect(mid(slowTouch).alpha).toBeGreaterThan(mid(fastTouch).alpha);
    const paint = INK_BRUSHES.watercolor.paint;
    if (paint.kind !== "stamped") throw new Error("watercolor should be stamped");
    expect(paint.particleBlend).toBe("add");
    const normalTouch = buildSamples(line({ x: 0, y: 0 }, { x: 140, y: 0 }, 20).map((i, idx) => ({ ...i, time: idx * 20, kind: "touch" as const })), INK_BRUSHES.watercolor, 40);
    expect(mid(normalTouch).width).toBeGreaterThanOrEqual(0.85 * 40 * INK_BRUSHES.watercolor.widthScale);
  });

  it("maps reed azimuth through one full turn at every width", () => {
    const response = INK_BRUSHES.calligraphy.dynamics.azimuth?.[0];
    if (response === undefined) throw new Error("reed azimuth response");
    const values = [-1, 0, 1].map((weight) => responseValue(response, { force: 0, altitude: 0, velocity: 0, direction: 0, durationToStart: 0, durationToEnd: 0, inkAzimuth: 0.5, weight }));
    expect(values[0]).toBeCloseTo(values[1]!, 8);
    expect(values[0]).toBeCloseTo(values[2]!, 8);
    expect(values[0]).toBeCloseTo(Math.PI, 3);
  });

  it("keeps reed calligraphy threshold gentle across normal strokes", () => {
    const paint = INK_BRUSHES.calligraphy.paint;
    if (paint.kind !== "stamped") throw new Error("calligraphy should be stamped");
    const samples = buildSamples(line({ x: 0, y: 0 }, { x: 140, y: 140 }, 24).map((i, idx) => ({ ...i, time: idx * 16, kind: "touch" as const })), INK_BRUSHES.calligraphy, 29);
    const thresholds: number[] = [];
    createStampWalker(paint, 1, Math.PI / 4).walk(samples, samples.length, (s) => thresholds.push(s.threshold));
    expect(thresholds.length).toBeGreaterThan(20);
    expect(Math.max(...thresholds)).toBeLessThanOrEqual(0.35);
  });

  it("never revises a sample once added, so a live stroke paints each once", () => {
    const builder = createStrokeBuilder(INK_BRUSHES.pen, 4);
    const inputs = line({ x: 0, y: 0 }, { x: 80, y: 0 }, 16, 0.5);
    const seen: number[] = [];
    for (const input of inputs) {
      builder.add(input);
      seen.push(...builder.samples.slice(seen.length).map((s) => s.width));
    }
    expect(builder.samples.map((s) => s.width)).toEqual(seen);
  });

  it("previews the unsettled tail up to the pointer without settling it", () => {
    const builder = createStrokeBuilder(INK_BRUSHES.pen, 4);
    for (const input of line({ x: 0, y: 0 }, { x: 80, y: 0 }, 16, 0.5)) builder.add(input);
    const settled = builder.samples.map((s) => ({ ...s }));
    const tail = builder.tail();
    expect(tail.at(-1)).toMatchObject({ x: 80, y: 0 });
    expect(builder.samples).toEqual(settled);
    expect(builder.tail()).toEqual(tail);
    expect(builder.finish().slice(0, settled.length).map((s) => s.x)).toEqual(settled.map((s) => s.x));
  });

  it("presses harder into a wider pen", () => {
    const light = buildSamples(line({ x: 0, y: 0 }, { x: 100, y: 0 }, 30, 0.1), INK_BRUSHES.pen, 6);
    const hard = buildSamples(line({ x: 0, y: 0 }, { x: 100, y: 0 }, 30, 1), INK_BRUSHES.pen, 6);
    const mid = (s: typeof light) => s[Math.floor(s.length / 2)]!.width;
    expect(mid(hard)).toBeGreaterThan(mid(light));
  });


  it("treats missing stylus tilt as an absent response instead of upright input", () => {
    const move = line({ x: 0, y: 0 }, { x: 100, y: 0 }, 30, 0.5).map((input) => ({ ...input, kind: "stylus" as const }));
    const missing = buildSamples(move, INK_BRUSHES.crayon, 30);
    const upright = buildSamples(move.map((input) => ({ ...input, tilt: 0 })), INK_BRUSHES.crayon, 30);
    const mid = (samples: typeof missing) => samples[Math.floor(samples.length / 2)]!.width;
    expect(mid(missing)).toBeGreaterThan(mid(upright));
  });

  it("varies crayon deposit and width across stylus pressure, tilt and touch velocity", () => {
    const light = buildSamples(line({ x: 0, y: 0 }, { x: 100, y: 0 }, 30, 0.15).map((i) => ({ ...i, kind: "stylus" as const, tilt: 0.2 })), INK_BRUSHES.crayon, 30);
    const heavy = buildSamples(line({ x: 0, y: 0 }, { x: 100, y: 0 }, 30, 0.95).map((i) => ({ ...i, kind: "stylus" as const, tilt: 0.2 })), INK_BRUSHES.crayon, 30);
    const flat = buildSamples(line({ x: 0, y: 0 }, { x: 100, y: 0 }, 30, 0.6).map((i) => ({ ...i, kind: "stylus" as const, tilt: 1.3 })), INK_BRUSHES.crayon, 30);
    const upright = buildSamples(line({ x: 0, y: 0 }, { x: 100, y: 0 }, 30, 0.6).map((i) => ({ ...i, kind: "stylus" as const, tilt: 0.05 })), INK_BRUSHES.crayon, 30);
    const slowTouch = buildSamples(line({ x: 0, y: 0 }, { x: 80, y: 0 }, 20).map((i, idx) => ({ ...i, time: idx * 25, kind: "touch" as const })), INK_BRUSHES.crayon, 30);
    const fastTouch = buildSamples(line({ x: 0, y: 0 }, { x: 80, y: 0 }, 20).map((i, idx) => ({ ...i, time: idx * 2, kind: "touch" as const })), INK_BRUSHES.crayon, 30);
    const mid = <T>(xs: readonly T[]) => xs[Math.floor(xs.length / 2)]!;
    expect(mid(heavy).alpha).toBeGreaterThan(mid(light).alpha);
    expect(mid(flat).width).toBeGreaterThan(mid(upright).width);
    expect(mid(flat).alpha).toBeLessThan(mid(upright).alpha);
    expect(mid(slowTouch).alpha).toBeGreaterThan(mid(fastTouch).alpha);
  });

  it("maps normalized force-touch pressure onto the pencil force domain", () => {
    const move = line({ x: 0, y: 0 }, { x: 100, y: 0 }, 30, 1).map((input) => ({ ...input, kind: "forceTouch" as const }));
    const samples = buildSamples(move, INK_BRUSHES.pencil, 8);
    expect(samples[Math.floor(samples.length / 2)]!.alpha).toBeGreaterThan(0.6);
  });

  it("keeps ribbon pen and fineliner exits blunt", () => {
    const pen = buildSamples(line({ x: 0, y: 0 }, { x: 100, y: 0 }, 30, 0.6), INK_BRUSHES.pen, 6);
    const fine = buildSamples(line({ x: 0, y: 0 }, { x: 100, y: 0 }, 30, 0.6), INK_BRUSHES.fineliner, 6);
    expect(pen.at(-1)!.width).toBeCloseTo(pen[Math.floor(pen.length / 2)]!.width, 5);
    expect(fine.at(-1)!.width).toBeCloseTo(fine[Math.floor(fine.length / 2)]!.width, 5);
  });
});

describe("geometry", () => {
  const recordingSink = () => {
    const calls: string[] = [];
    const sink: InkPathSink = {
      moveTo: () => calls.push("move"), lineTo: () => calls.push("line"), closePath: () => calls.push("close"),
      ellipse: () => calls.push("ellipse"),
    };
    return { calls, sink };
  };

  it("sweeps a nib per sample and a hull per segment, in slices that add up", () => {
    const samples = buildSamples(line({ x: 0, y: 0 }, { x: 100, y: 0 }, 40), INK_BRUSHES.fountain, 6);
    const whole = recordingSink();
    sweepStroke(whole.sink, samples, INK_BRUSHES.fountain.paint.kind === "swept" ? INK_BRUSHES.fountain.paint.nib : { kind: "round" }, 0);
    const halves = recordingSink();
    const nib = INK_BRUSHES.fountain.paint.kind === "swept" ? INK_BRUSHES.fountain.paint.nib : { kind: "round" as const };
    const cut = Math.floor(samples.length / 2);
    sweepStroke(halves.sink, samples, nib, 0, 0, cut);
    sweepStroke(halves.sink, samples, nib, 0, cut, samples.length);
    expect(whole.calls.filter((c) => c === "ellipse")).toHaveLength(samples.length);
    expect(halves.calls.sort()).toEqual(whole.calls.sort());
  });

  it("hits a stroke near its line and misses far from it", () => {
    const s = stroke("s", line({ x: 0, y: 0 }, { x: 100, y: 0 }));
    expect(hitStroke({ x: 50, y: 1 }, s)).toBe(true);
    expect(hitStroke({ x: 50, y: 30 }, s)).toBe(false);
  });

  it("lasso takes a stroke that lies mostly inside it", () => {
    const s = stroke("s", line({ x: 10, y: 10 }, { x: 40, y: 10 }));
    const ring = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }];
    expect(lassoTakesStroke(ring, s)).toBe(true);
    expect(lassoTakesStroke(ring.map((p) => ({ x: p.x + 200, y: p.y })), s)).toBe(false);
  });

  it("handles one-point hits, empty lassos and lasso crossings", () => {
    const dot = stroke("dot", [{ x: 0, y: 0, time: 0, pressure: 0.5 }]);
    expect(hitStroke({ x: 1, y: 0 }, dot)).toBe(true);
    expect(lassoTakesStroke([], dot)).toBe(false);
    const crossing = stroke("crossing", line({ x: -10, y: 10 }, { x: 60, y: 10 }));
    const ring = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }];
    expect(lassoTakesStroke(ring, crossing)).toBe(true);
  });


  it("hit-tests a swept oval in its own frame instead of as a disc", () => {
    const s = stroke("oval", line({ x: 0, y: 0 }, { x: 160, y: 0 }, 40, 0.5), "fountain", 6);
    const width = s.samples[Math.floor(s.samples.length / 2)]!.width;
    expect(strokesTouchedBy([s], [{ x: 80, y: width * 0.3 }], 0)).toEqual([]);
    expect(strokesTouchedBy([s], [{ x: 80, y: width * 0.08 }], 0)).toEqual(["oval"]);
  });

  it("bounds randomly rotated particles by their diagonal and their edge scatter", () => {
    const water = stroke("water-bound", line({ x: 0, y: 0 }, { x: 10, y: 0 }, 2, 0.5), "watercolor", 40);
    const squareDab = { ...water, samples: [{ x: 0, y: 0, time: 0, width: 40, alpha: 1, angle: 0 }] };
    expect(strokeBounds(squareDab).height).toBeGreaterThanOrEqual(40 * Math.SQRT2 - 0.01);
    const pencil = stroke("pencil-bound", line({ x: 0, y: 0 }, { x: 10, y: 0 }, 2, 0.5), "pencil", 10);
    const edged = { ...pencil, samples: [{ x: 0, y: 0, time: 0, width: 10, edgeWidth: 30, alpha: 1, angle: 0 }] };
    expect(strokeBounds(edged).height).toBeGreaterThanOrEqual(72);
  });

  it("hit-tests terminal ribbon caps beyond the last sample", () => {
    const s = stroke("capped", line({ x: 0, y: 0 }, { x: 100, y: 0 }, 30, 0.5), "pen", 6);
    const width = s.samples.at(-1)!.width;
    expect(strokesTouchedBy([s], [{ x: 100 + width * 1.2, y: 0 }], 0)).toEqual(["capped"]);
  });

  it("snaps to a ruler's edge only within the threshold", () => {
    const ruler = { center: { x: 0, y: 0 }, angle: 0, length: 400 };
    const near = snapToRuler({ x: 10, y: 3 }, ruler, 8);
    expect(near?.y).toBeCloseTo(0, 6);
    expect(snapToRuler({ x: 10, y: 30 }, ruler, 8)).toBeUndefined();
  });
});

describe("stamps", () => {
  const paint = INK_BRUSHES.crayon.paint;
  if (paint.kind !== "stamped") throw new Error("crayon stamps");

  it("lays the same dabs whether walked at once or sample by sample", () => {
    const samples = buildSamples(line({ x: 0, y: 0 }, { x: 120, y: 30 }, 40, 0.5), INK_BRUSHES.crayon, 10);
    const once: unknown[] = [];
    createStampWalker(paint, 7).walk(samples, samples.length, (s) => once.push(s));
    const stepped: unknown[] = [];
    const walker = createStampWalker(paint, 7);
    for (let i = 1; i <= samples.length; i += 1) walker.walk(samples, i, (s) => stepped.push(s));
    expect(stepped).toEqual(once);
    expect(once.length).toBeGreaterThan(20);
  });


  it("keeps dual-particle emission independent of input batching", () => {
    const paint = INK_BRUSHES.watercolor.paint;
    if (paint.kind !== "stamped") throw new Error("watercolor stamps");
    const samples = buildSamples(line({ x: 0, y: 0 }, { x: 180, y: 30 }, 50, 0.5), INK_BRUSHES.watercolor, 40);
    const once: unknown[] = [];
    createStampWalker(paint, 7).walk(samples, samples.length, (s) => once.push(s), true);
    const chunked: unknown[] = [];
    const walker = createStampWalker(paint, 7);
    walker.walk(samples, 17, (s) => chunked.push(s), false);
    walker.walk(samples, samples.length, (s) => chunked.push(s), true);
    expect(chunked).toEqual(once);
  });

  it("uses a zero stylus azimuth instead of the default nib angle", () => {
    const paint = INK_BRUSHES.calligraphy.paint;
    if (paint.kind !== "stamped") throw new Error("calligraphy stamps");
    const sample = { x: 0, y: 0, time: 0, width: 20, alpha: 1, angle: 0, azimuth: 0 };
    const stamps: { rotation: number }[] = [];
    createStampWalker(paint, 7, Math.PI / 4).walk([sample], 1, (s) => stamps.push({ rotation: s.rotation }));
    expect(stamps.some((s) => Math.abs(s.rotation) < 1e-6)).toBe(true);
  });

  it("is a pure function of the seed", () => {
    expect(hash01(3, 4, 5)).toBe(hash01(3, 4, 5));
    expect(hash01(3, 4, 5)).not.toBe(hash01(4, 4, 5));
  });

  it("uses small ribbon sections and emits terminal caps only at the end", () => {
    const paint = INK_BRUSHES.chalk.paint;
    if (paint.kind !== "stamped") throw new Error("chalk stamps");
    const samples = [0, 1, 2].map((i) => ({ x: i * 8, y: 0, time: i, width: 4, alpha: 1, angle: 0 }));
    const open: { variant: number; uvStart: number }[] = [];
    createStampWalker(paint, 2).walk(samples, samples.length, (s) => open.push({ variant: s.variant, uvStart: s.uvStart }), false);
    const closed: { variant: number; uvStart: number }[] = [];
    createStampWalker(paint, 2).walk(samples, samples.length, (s) => closed.push({ variant: s.variant, uvStart: s.uvStart }), true);
    expect(open.some((s) => s.variant === 6)).toBe(true);
    expect(open.some((s) => s.variant === 7)).toBe(false);
    expect(closed.some((s) => s.variant === 7)).toBe(true);
    expect(closed.some((s) => s.variant >= 3 && s.variant < 6 && s.uvStart >= 0)).toBe(true);
  });
});

describe("spatial index", () => {
  it("finds boxes near a query and forgets deleted ones", () => {
    const index = createSpatialIndex(64);
    index.set("a", { x: 0, y: 0, width: 10, height: 10 });
    index.set("b", { x: 500, y: 500, width: 10, height: 10 });
    index.set("huge", { x: -1e6, y: -1e6, width: 2e6, height: 2e6 });
    expect(index.query({ x: -5, y: -5, width: 20, height: 20 }).sort()).toEqual(["a", "huge"]);
    index.delete("a");
    index.set("b", { x: 0, y: 0, width: 4, height: 4 });
    expect(index.query({ x: 0, y: 0, width: 1, height: 1 }).sort()).toEqual(["b", "huge"]);
    expect(index.size).toBe(2);
  });
});

describe("document edits", () => {
  const a = stroke("a", line({ x: 0, y: 0 }, { x: 50, y: 0 }));
  const b = stroke("b", line({ x: 0, y: 100 }, { x: 50, y: 100 }));
  const c = stroke("c", line({ x: 0, y: 200 }, { x: 50, y: 200 }));
  const strokes = [a, b, c];

  it("keeps untouched strokes as the same objects", () => {
    const erased = erasePixels(strokes, { id: "e", path: [{ x: 25, y: -5 }, { x: 25, y: 5 }], width: 6 });
    expect(erased[0]).not.toBe(a);
    expect(erased[0]!.erasures).toHaveLength(1);
    expect(erased[1]).toBe(b);
    expect(recolorStrokes(strokes, ["b"], "#f00")[0]).toBe(a);
    expect(removeStrokes(strokes, ["a", "c"])).toEqual([b]);
  });

  it("selects whole groups and ungroups them", () => {
    const grouped = groupStrokes(strokes, ["a", "b"], "g");
    expect([...expandToGroups(grouped, ["a"])].sort()).toEqual(["a", "b"]);
    expect(ungroupStrokes(grouped, "g").every((s) => s.group === undefined)).toBe(true);
  });

  it("the object eraser takes what its path crosses", () => {
    expect(strokesTouchedBy(strokes, [{ x: 10, y: -20 }, { x: 10, y: 120 }], 3)).toEqual(["a", "b"]);
  });

  it("moves strokes, their widths, nibs and erasures with a matrix", () => {
    const erased = erasePixels([a], { id: "e", path: [{ x: 25, y: 0 }], width: 4 });
    const [moved] = transformStrokes(erased, ["a"], { a: 2, b: 0, c: 0, d: 2, e: 10, f: 0 });
    expect(moved!.size).toBe(a.size * 2);
    expect(moved!.samples[0]!.x).toBeCloseTo(a.samples[0]!.x * 2 + 10, 6);
    expect(moved!.erasures![0]!.path[0]).toEqual({ x: 60, y: 0 });
    const water = stroke("water", line({ x: 0, y: 0 }, { x: 50, y: 0 }, 20, 0.5), "watercolor", 40);
    const [scaledWater] = transformStrokes([water], ["water"], { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 });
    expect(scaledWater!.samples[0]!.width2).toBeCloseTo(water.samples[0]!.width2! * 2, 6);
    expect(strokeBounds(moved!).width).toBeGreaterThan(strokeBounds(a).width);
  });

  it("moves fills and their bounds", () => {
    const fill = { id: "f", color: "#0f0", opacity: 1, rings: [[{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]], bounds: { x: 0, y: 0, width: 10, height: 10 } };
    expect(transformFills([fill], ["f"], { a: 1, b: 0, c: 0, d: 1, e: 5, f: 5 })[0]!.bounds).toEqual({ x: 5, y: 5, width: 10, height: 10 });
  });
});

describe("fill", () => {
  const barriers = (strokes: readonly InkStroke[]) => strokes.map((s) => ({ path: s.samples }));

  it("fills a closed square up to and under its ink", () => {
    const region = fillRegion({ x: 50, y: 50 }, barriers(square(100)));
    expect(region).toBeDefined();
    const { bounds } = region!;
    expect(bounds.x).toBeLessThan(3);
    expect(bounds.x + bounds.width).toBeGreaterThan(97);
    expect(bounds.width).toBeLessThan(104);
  });

  it("closes a hairline gap but leaks through a wide one", () => {
    expect(fillRegion({ x: 50, y: 50 }, barriers(square(100, 1)))).toBeDefined();
    expect(fillRegion({ x: 50, y: 50 }, barriers(square(100, 30)), { maxExtent: 1024 })).toBeUndefined();
  });

  it("finds a small enclosure next to a far-away stroke without coarsening", () => {
    const far = stroke("far", line({ x: 5000, y: 5000 }, { x: 5100, y: 5000 }));
    const region = fillRegion({ x: 10, y: 10 }, barriers([...square(20), far]));
    expect(region?.bounds.width).toBeLessThan(24);
  });


  it("extends a stroke barrier into its terminal caps", () => {
    const s = stroke("cap", line({ x: 0, y: 0 }, { x: 100, y: 0 }, 30, 0.5), "pen", 6);
    const barrier = strokeFillBarrier(s);
    expect(barrier.path.at(-1)!.x).toBeGreaterThan(100 + s.samples.at(-1)!.width);
  });

  it("refuses a click on ink", () => {
    expect(fillRegion({ x: 50, y: 0 }, barriers(square(100)))).toBeUndefined();
  });

  it("finds a large enclosure by widening the search", () => {
    expect(fillRegion({ x: 1000, y: 1000 }, barriers(square(2000)))?.bounds.width).toBeGreaterThan(1990);
  });

  it("outlines selected ink with a ring around it", () => {
    const outline = selectionOutline(barriers([stroke("s", line({ x: 0, y: 0 }, { x: 100, y: 0 }))]), { gap: 6 });
    expect(outline!.rings.length).toBe(1);
    expect(outline!.bounds.height).toBeGreaterThan(10);
    expect(selectionOutline([], { gap: 6 })).toBeUndefined();
  });
});
