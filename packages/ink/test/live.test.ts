import { beforeAll, describe, expect, it } from "vite-plus/test";
import {
  buildSamples, createInkGpu, sharedInkGpu, createInkRenderer, createLiveStroke, INK_BRUSHES, inkInputsFromPointer,
  type InkContext, type InkInput, type InkStroke,
} from "../src/index";
import { createStampWalker } from "../src/pure/stamps";
import { createInstancePacker, fitRaster, growOutput, nibFrame, SEGMENT_STRIDE, STAMP_STRIDE } from "../src/live/instances";
import type { InkCanvas } from "../src/live/surface";
import { fakeContext, fakeFactory, installPath2D, type Recorded } from "./support/fake-canvas";

beforeAll(installPath2D);

const inputs = (n: number, dx = 4): InkInput[] => Array.from({ length: n }, (_, i) => ({ x: i * dx, y: Math.sin(i / 3) * 10, time: i * 8, pressure: 0.5 }));

const stroke = (id: string, brush: InkStroke["brush"] = "pen", offset = 0): InkStroke => ({
  id, brush, color: "#335", opacity: 1, size: 6, nibAngle: 0, seed: 3,
  samples: buildSamples(inputs(30).map((p) => ({ ...p, y: p.y + offset })), INK_BRUSHES[brush], 6),
});

const screen = (scale = 1) => {
  const log: Recorded[] = [];
  const ctx = fakeContext(log, { width: 800, height: 600 });
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  return { ctx: ctx as unknown as InkContext, log };
};

describe("renderer", () => {
  it("rasterises a stroke once and redraws it from the cache", () => {
    const { factory, made } = fakeFactory();
    const renderer = createInkRenderer({ createCanvas: factory, gpu: false });
    const strokes = [stroke("a"), stroke("b", "crayon", 40), stroke("c", "watercolor", 80)];
    const { ctx, log } = screen();
    renderer.draw(ctx, strokes);
    const afterFirst = made.count;
    renderer.draw(ctx, strokes);
    renderer.draw(ctx, strokes);
    expect(made.count).toBe(afterFirst);
    expect(log.filter((c) => c.op === "drawImage")).toHaveLength(9);
    expect(renderer.gpu).toBe(false);
  });

  it("redraws only a stroke whose object changed", () => {
    const { factory, made } = fakeFactory();
    const renderer = createInkRenderer({ createCanvas: factory, gpu: false });
    const strokes = [stroke("a"), stroke("b", "pen", 40)];
    const { ctx } = screen();
    renderer.draw(ctx, strokes);
    const before = made.count;
    renderer.draw(ctx, [strokes[0]!, { ...strokes[1]!, color: "#f00" }]);
    expect(made.count).toBe(before + 1);
  });

  it("stays within its byte budget across many strokes", () => {
    const { factory } = fakeFactory();
    const renderer = createInkRenderer({ createCanvas: factory, gpu: false, maxBytes: 400_000 });
    const { ctx } = screen();
    for (let i = 0; i < 40; i += 1) renderer.draw(ctx, [stroke(`s${i}`, "pen", i * 30)]);
    expect(renderer.bytes).toBeLessThanOrEqual(400_000);
    expect(renderer.bytes).toBeGreaterThan(0);
  });

  it("re-rasterises at most the budget per frame after a zoom and reports it is not done", () => {
    const { factory, made } = fakeFactory();
    const renderer = createInkRenderer({ createCanvas: factory, gpu: false, rasterBudget: 4 });
    const strokes = Array.from({ length: 10 }, (_, i) => stroke(`s${i}`, "pen", i * 30));
    expect(renderer.draw(screen(1).ctx, strokes)).toBe(false);
    const base = made.count;
    expect(renderer.draw(screen(3).ctx, strokes)).toBe(true);
    expect(made.count - base).toBe(4);
    renderer.draw(screen(3).ctx, strokes);
    expect(renderer.draw(screen(3).ctx, strokes)).toBe(false);
    expect(made.count - base).toBe(10);
  });

  it("does not re-rasterise for a zoom inside the same half octave", () => {
    const { factory, made } = fakeFactory();
    const renderer = createInkRenderer({ createCanvas: factory, gpu: false });
    const strokes = [stroke("a")];
    renderer.draw(screen(1).ctx, strokes);
    const base = made.count;
    renderer.draw(screen(1.15).ctx, strokes);
    expect(made.count).toBe(base);
  });

  it("skips strokes outside the view and frees what retain drops", () => {
    const { factory } = fakeFactory();
    const renderer = createInkRenderer({ createCanvas: factory, gpu: false });
    const strokes = [stroke("a"), stroke("far", "pen", 5000)];
    const { ctx, log } = screen();
    renderer.draw(ctx, strokes, { x: -50, y: -50, width: 300, height: 300 });
    expect(log.filter((c) => c.op === "drawImage")).toHaveLength(1);
    const bytes = renderer.bytes;
    renderer.retain([]);
    expect(renderer.bytes).toBe(0);
    expect(bytes).toBeGreaterThan(0);
  });

  it("draws fills as one even-odd path", () => {
    const renderer = createInkRenderer({ createCanvas: fakeFactory().factory, gpu: false });
    const { ctx, log } = screen();
    const fill = { id: "f", color: "#0a0", opacity: 0.5, rings: [[{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]], bounds: { x: 0, y: 0, width: 10, height: 10 } };
    renderer.drawFills(ctx, [fill]);
    renderer.drawFills(ctx, [fill], { x: 100, y: 100, width: 5, height: 5 });
    expect(log.filter((c) => c.op === "fill").map((c) => c.args[1])).toEqual(["evenodd"]);
  });
});

describe("live stroke", () => {
  it.each(["pen", "crayon", "marker"] as const)("%s: each frame paints only new samples", (brush) => {
    const { factory, log, made } = fakeFactory();
    const live = createLiveStroke({ brush, color: "#123", opacity: 1, size: 8, seed: 2, scale: 1, createCanvas: factory });
    const all = inputs(60, 2);
    const { ctx } = screen();
    let painted = 0;
    const perFrame: number[] = [];
    for (let i = 0; i < all.length; i += 6) {
      live.add(...all.slice(i, i + 6));
      const before = log.length;
      live.draw(ctx);
      perFrame.push(log.length - before);
      painted += 1;
    }
    expect(painted).toBe(10);
    // Work per frame stays flat instead of growing with the stroke, relayouts included.
    expect(Math.max(...perFrame.slice(1))).toBeLessThanOrEqual(Math.min(...perFrame.slice(1)) * 2.5);
    expect(made.count).toBeLessThanOrEqual(12);
    const done = live.finish("s");
    expect(done?.samples.length).toBeGreaterThan(10);
    expect(live.bounds.width).toBeGreaterThan(100);
  });

  it("finishes to nothing without samples", () => {
    const live = createLiveStroke({ brush: "pen", color: "#000", opacity: 1, size: 4, seed: 1, scale: 1, createCanvas: fakeFactory().factory });
    live.draw(screen().ctx);
    expect(live.finish("x")).toBeUndefined();
  });
});

describe("pointer", () => {
  const toWorld = (x: number, y: number) => ({ x: x / 2, y: y / 2 });

  it("reads coalesced pen samples with pressure and tilt", () => {
    const sample = (x: number) => ({ clientX: x, clientY: 0, timeStamp: x, pointerType: "pen", pressure: 0.7, altitudeAngle: Math.PI / 4 });
    const event = { ...sample(10), getCoalescedEvents: () => [sample(2), sample(6), sample(10)] };
    const read = inkInputsFromPointer(event, toWorld);
    expect(read.map((p) => p.x)).toEqual([1, 3, 5]);
    expect(read[0]!.pressure).toBe(0.7);
    expect(read[0]!.tilt).toBeCloseTo(Math.PI / 4, 6);
  });

  it("gives a mouse no pressure and a pen tilt from tiltX/Y", () => {
    expect(inkInputsFromPointer({ clientX: 4, clientY: 4, timeStamp: 1, pointerType: "mouse", pressure: 0.5 }, toWorld)[0]).toEqual({ x: 2, y: 2, time: 1 });
    const pen = inkInputsFromPointer({ clientX: 0, clientY: 0, timeStamp: 1, pointerType: "pen", pressure: 0.3, tiltX: 30, tiltY: 0 }, toWorld)[0]!;
    expect(pen.tilt).toBeCloseTo(Math.PI / 6, 6);
    expect(inkInputsFromPointer({ clientX: 0, clientY: 0, timeStamp: 1, pointerType: "touch", pressure: 0.5 }, toWorld)[0]!.pressure).toBeUndefined();
  });
});

describe("gpu", () => {
  it("is absent where there is no WebGL2", () => {
    expect(createInkGpu({ createCanvas: fakeFactory().factory })).toBeUndefined();
    expect(sharedInkGpu(fakeFactory().factory)).toBeUndefined();
  });
});

describe("gpu instances", () => {
  const samples = buildSamples(inputs(12), INK_BRUSHES.pen, 6);

  it("packs each segment from the sample before it, with both radii", () => {
    const { data, count } = createInstancePacker().segments(samples, 1, 4);
    expect(count).toBe(3);
    expect(Array.from(data.subarray(0, SEGMENT_STRIDE))).toEqual(
      [samples[0]!.x, samples[0]!.y, samples[1]!.x, samples[1]!.y, samples[0]!.width / 2, samples[1]!.width / 2].map(Math.fround),
    );
  });

  it("packs dabs and erasures in the shared layout", () => {
    const pack = createInstancePacker();
    const dabs = pack.stamps(samples, samples.length, createStampWalker({ kind: "stamped", texture: "wax", spacing: 0.2, alpha: 1, scatter: 0, stretch: 1, spin: "travel" }, 1));
    expect(dabs.count).toBeGreaterThan(3);
    expect(dabs.data[STAMP_STRIDE * (dabs.count - 1) + 5]).toBeLessThanOrEqual(1);
    const cut = pack.erasures([{ id: "e", width: 8, path: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }]);
    expect(cut.count).toBe(2);
    expect(Array.from(cut.data.subarray(SEGMENT_STRIDE, 2 * SEGMENT_STRIDE))).toEqual([0, 0, 10, 0, 4, 4]);
  });

  it("fits rasters to the largest side, grows outputs by powers of two, and frames nibs", () => {
    expect(fitRaster({ x: 0, y: 0, width: 1000, height: 10 }, 4, 2000)).toEqual({ scale: 2, width: 2000, height: 20 });
    const canvas = { width: 1, height: 1 } as InkCanvas;
    growOutput(canvas, 300, 70);
    expect([canvas.width, canvas.height]).toEqual([512, 128]);
    expect(nibFrame(INK_BRUSHES.calligraphy, { nibAngle: 1 })).toEqual({ rotation: 0, aspect: 0.06 });
    expect(nibFrame(INK_BRUSHES.pen, { nibAngle: 1 })).toEqual({ rotation: 0, aspect: 1 });
  });
});
