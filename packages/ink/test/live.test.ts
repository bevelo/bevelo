import { beforeAll, describe, expect, it } from "vite-plus/test";
import {
  buildSamples, createInkGpu, sharedInkGpu, createInkRenderer, createLiveStroke, INK_BRUSHES, inkInputsFromPointer,
  type InkContext, type InkInput, type InkStroke,
} from "../src/index";
import { createStampWalker } from "../src/pure/stamps";
import { createInstancePacker, fitRaster, growOutput, nibFrame, SEGMENT_STRIDE, STAMP_STRIDE } from "../src/live/instances";
import { colorParser } from "../src/live/raster/color";
import { createCoverageState } from "../src/live/raster/coverage";
import { maskParameters, normalisedWeight, planCover } from "../src/live/raster/plans";
import { createInkRasterTarget } from "../src/live/raster/target";
import { finishLayer, paintCoverage, prepareCoverage, walkerFor, type InkLayer } from "../src/live/paint";
import { dabAtlas, maskTexture, paperTexture, texturePixels } from "../src/live/textures";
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
    expect(inkInputsFromPointer({ clientX: 4, clientY: 4, timeStamp: 1, pointerType: "mouse", pressure: 0.5 }, toWorld)[0]).toEqual({ x: 2, y: 2, time: 1, kind: "touch" });
    const pen = inkInputsFromPointer({ clientX: 0, clientY: 0, timeStamp: 1, pointerType: "pen", pressure: 0.3, tiltX: 30, tiltY: 0 }, toWorld)[0]!;
    expect(pen.tilt).toBeCloseTo(Math.PI / 6, 6);
    expect(inkInputsFromPointer({ clientX: 0, clientY: 0, timeStamp: 1, pointerType: "pen", pressure: 0.3, tiltX: 0, tiltY: 0 }, toWorld)[0]!.tilt).toBe(0);
    expect(inkInputsFromPointer({ clientX: 0, clientY: 0, timeStamp: 1, pointerType: "pen", pressure: 0.3 }, toWorld)[0]!.tilt).toBeUndefined();
    expect(inkInputsFromPointer({ clientX: 0, clientY: 0, timeStamp: 1, pointerType: "mouse", pressure: 1, azimuthAngle: 0 }, toWorld)[0]!.azimuth).toBeUndefined();
    expect(inkInputsFromPointer({ clientX: 0, clientY: 0, timeStamp: 1, pointerType: "pen", pressure: 0.3, azimuthAngle: 0 }, toWorld)[0]!.azimuth).toBe(0);
    expect(inkInputsFromPointer({ clientX: 0, clientY: 0, timeStamp: 1, pointerType: "touch", pressure: 0.5 }, toWorld)[0]!.pressure).toBeUndefined();
  });
});

describe("gpu", () => {
  it("is absent where there is no WebGL2", () => {
    expect(createInkGpu({ createCanvas: fakeFactory().factory })).toBeUndefined();
    expect(sharedInkGpu(fakeFactory().factory)).toBeUndefined();
  });

  it("uses the last in-contact pressure for a stylus lift endpoint", () => {
    const { factory } = fakeFactory();
    const live = createLiveStroke({ brush: "watercolor", color: "#000", opacity: 1, size: 40, seed: 1, scale: 1, createCanvas: factory });
    for (const input of inputs(20, 4).map((sample) => ({ ...sample, pressure: 0.7, kind: "stylus" as const }))) live.add(input);
    const done = live.finish("release", [{ x: 90, y: 0, time: 170, pressure: 0, kind: "stylus" }]);
    expect(done?.samples.at(-1)?.alpha).toBeGreaterThan(0.01);
  });

  it("releases targets on renderer.dispose() and liveStroke.dispose(), guards lost contexts, and deletes VAOs", () => {
    const deletedVaos: unknown[] = [];
    const deletedTextures: unknown[] = [];
    const deletedFramebuffers: unknown[] = [];
    const listeners = new Map<string, Set<(event?: Event) => void>>();
    let contextLost = false;
    let nextId = 1;
    const gl = {
      VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
      ARRAY_BUFFER: 5, STATIC_DRAW: 6, STREAM_DRAW: 7, FLOAT: 8, TEXTURE_2D: 9,
      RGBA: 10, RGBA8: 11, UNSIGNED_BYTE: 12, TEXTURE_WRAP_S: 13, TEXTURE_WRAP_T: 14,
      TEXTURE_MIN_FILTER: 15, TEXTURE_MAG_FILTER: 16, REPEAT: 17, CLAMP_TO_EDGE: 18,
      LINEAR: 19, LINEAR_MIPMAP_LINEAR: 20, NEAREST: 21, FRAMEBUFFER: 22,
      COLOR_ATTACHMENT0: 23, READ_FRAMEBUFFER: 24, DRAW_FRAMEBUFFER: 25,
      COLOR_BUFFER_BIT: 26, SCISSOR_TEST: 27, BLEND: 28, TEXTURE0: 29, TEXTURE1: 30,
      FUNC_ADD: 31, MAX: 32, ONE: 33, ZERO: 34, ONE_MINUS_SRC_ALPHA: 35, TRIANGLES: 36,
      UNPACK_PREMULTIPLY_ALPHA_WEBGL: 37,
      createShader: () => ({ id: nextId++ }),
      shaderSource: () => undefined,
      compileShader: () => undefined,
      getShaderParameter: () => true,
      createProgram: () => ({ id: nextId++ }),
      attachShader: () => undefined,
      linkProgram: () => undefined,
      getProgramParameter: () => true,
      deleteShader: () => undefined,
      getUniformLocation: () => ({ id: nextId++ }),
      createBuffer: () => ({ id: nextId++ }),
      bindBuffer: () => undefined,
      bufferData: () => undefined,
      createVertexArray: () => ({ id: nextId++ }),
      bindVertexArray: () => undefined,
      enableVertexAttribArray: () => undefined,
      vertexAttribPointer: () => undefined,
      vertexAttribDivisor: () => undefined,
      createTexture: () => ({ id: nextId++ }),
      bindTexture: () => undefined,
      pixelStorei: () => undefined,
      texImage2D: () => undefined,
      texParameteri: () => undefined,
      generateMipmap: () => undefined,
      createFramebuffer: () => ({ id: nextId++ }),
      framebufferTexture2D: () => undefined,
      bindFramebuffer: () => undefined,
      viewport: () => undefined,
      disable: () => undefined,
      enable: () => undefined,
      clearColor: () => undefined,
      clear: () => undefined,
      useProgram: () => undefined,
      uniform1f: () => undefined,
      uniform1i: () => undefined,
      uniform2f: () => undefined,
      uniform4f: () => undefined,
      activeTexture: () => undefined,
      blendEquation: () => undefined,
      blendFunc: () => undefined,
      colorMask: () => undefined,
      drawArrays: () => undefined,
      drawArraysInstanced: () => undefined,
      blitFramebuffer: () => undefined,
      isContextLost: () => contextLost,
      deleteVertexArray: (vao: unknown) => deletedVaos.push(vao),
      deleteTexture: (tex: unknown) => deletedTextures.push(tex),
      deleteFramebuffer: (fb: unknown) => deletedFramebuffers.push(fb),
      deleteBuffer: () => undefined,
      deleteProgram: () => undefined,
    };

    const { factory } = fakeFactory();
    const gpuFactory = ((width: number, height: number) => {
      const canvas = factory(width, height) as unknown as {
        width: number;
        height: number;
        getContext(type: string, opts?: unknown): unknown;
        addEventListener(type: string, fn: (event?: Event) => void): void;
        removeEventListener(type: string, fn: (event?: Event) => void): void;
      };
      const origGetContext = canvas.getContext.bind(canvas);
      canvas.getContext = (type: string, opts?: unknown) =>
        type === "webgl2" ? gl : origGetContext(type, opts);
      canvas.addEventListener = (type, fn) => {
        const set = listeners.get(type) ?? new Set();
        set.add(fn);
        listeners.set(type, set);
      };
      canvas.removeEventListener = (type, fn) => {
        listeners.get(type)?.delete(fn);
      };
      return canvas as unknown as InkCanvas;
    }) as typeof factory;

    const gpu = createInkGpu({ createCanvas: gpuFactory });
    expect(gpu).toBeDefined();
    expect(gpu!.available).toBe(true);

    // Renderer disposes its target cleanly
    const renderer = createInkRenderer({ createCanvas: gpuFactory, gpu: gpu! });
    renderer.draw(screen().ctx, [stroke("g1"), stroke("g-crayon", "crayon", 40)]);
    expect(deletedTextures).toHaveLength(0);
    renderer.dispose();
    expect(deletedTextures.length).toBeGreaterThanOrEqual(2);
    expect(deletedFramebuffers.length).toBeGreaterThanOrEqual(2);

    // Live stroke disposes its GPU target cleanly on cancel/dispose without calling finish()
    const texBefore = deletedTextures.length;
    const live = createLiveStroke({ brush: "pen", color: "#000", opacity: 1, size: 4, seed: 1, scale: 1, createCanvas: gpuFactory, gpu: gpu! });
    live.add(...inputs(5));
    live.draw(screen().ctx);
    live.dispose();
    expect(deletedTextures.length).toBeGreaterThan(texBefore);

    // Lost context calls preventDefault() and guards cover/erase/finish
    const target = gpu!.createTarget()!;
    let prevented = false;
    const lostEvent = { preventDefault: () => { prevented = true; } } as unknown as Event;
    for (const fn of listeners.get("webglcontextlost") ?? []) fn(lostEvent);
    expect(prevented).toBe(true);
    expect(gpu!.available).toBe(false);
    target.cover(stroke("lost"), inputs(2) as never, 0, 2, undefined);
    target.erase([{ id: "e", width: 4, path: [{ x: 0, y: 0 }, { x: 5, y: 5 }] }]);
    expect(target.finish(stroke("lost")).width).toBe(0);

    gpu!.dispose();
    expect(deletedVaos).toHaveLength(3);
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
    expect(nibFrame(INK_BRUSHES.calligraphy, { nibAngle: 1 })).toEqual({ rotation: 1, aspect: 0.1195652112364769 });
    expect(nibFrame(INK_BRUSHES.pen, { nibAngle: 1 })).toEqual({ rotation: 0, aspect: 1 });
  });
});


describe("raster pipeline", () => {
  it("turns stamped and swept brushes into backend-neutral cover plans", () => {
    const pack = createInstancePacker();
    const water = stroke("water", "watercolor");
    const walker = createStampWalker(INK_BRUSHES.watercolor.paint.kind === "stamped" ? INK_BRUSHES.watercolor.paint : (() => { throw new Error("watercolor stamps"); })(), water.seed);
    const stamped = planCover(water, water.samples, 0, water.samples.length, walker, pack, true);
    expect(stamped.kind).toBe("stamped");
    if (stamped.kind !== "stamped") return;
    expect(stamped.primary.instances.count).toBeGreaterThan(0);
    expect(stamped.secondary?.instances.count).toBeGreaterThan(0);

    const fountain = stroke("fountain", "fountain");
    const swept = planCover(fountain, fountain.samples, 0, fountain.samples.length, undefined, pack, true);
    expect(swept.kind).toBe("sweep");
    if (swept.kind !== "sweep") return;
    expect(swept.segments.count).toBe(fountain.samples.length);
    expect(swept.aspect).toBeLessThan(1);
    expect(planCover(fountain, [], 0, 0, undefined, pack, true).kind).toBe("none");
  });

  it("shares coverage sizing, capacity growth and provisional scratch state", () => {
    const state = createCoverageState(512);
    expect(state.begin({ x: 0, y: 0, width: 100, height: 40 }, 2)).toEqual({ scale: 2, width: 200, height: 80 });
    expect(state.capacityW).toBe(256);
    expect(state.capacityH).toBe(128);
    expect(state.finishSource()).toBe("coverage");
    state.begin({ x: 0, y: 0, width: 100, height: 40 }, 2);
    expect(state.startProvisional()).toBe(true);
    expect(state.startProvisional()).toBe(false);
    expect(state.finishSource()).toBe("scratch");
    expect(state.finishSource()).toBe("coverage");
  });

  it("translates target state into ordered backend execution commands", () => {
    const events: string[] = [];
    const { factory } = fakeFactory();
    const target = createInkRasterTarget({
      begin: (_view, capacityW, capacityH) => { events.push(`begin:${capacityW}:${capacityH}`); return true; },
      copyCoverage: () => { events.push("copy"); },
      stamp: (command) => { events.push(`stamp:${command.provisional}`); },
      sweep: (command) => { events.push(`sweep:${command.operation}:${command.provisional}`); },
      finish: (command) => { events.push(`finish:${command.source}`); return { canvas: factory(1, 1), sx: 0, sy: 0, width: command.view.width, height: command.view.height }; },
      dispose: () => { events.push("dispose"); },
    }, 512);
    const fountain = stroke("fountain-target", "fountain");
    expect(target.begin({ x: 0, y: 0, width: 100, height: 40 }, 2)).toBe(2);
    target.cover(fountain, fountain.samples, 0, fountain.samples.length, undefined, false);
    target.cover(fountain, fountain.samples, 0, fountain.samples.length, undefined, true);
    target.erase([{ id: "cut", width: 4, path: [{ x: 0, y: 0 }, { x: 20, y: 0 }] }]);
    target.finish(fountain);
    target.dispose();
    expect(events).toEqual(["begin:256:128", "sweep:cover:false", "copy", "sweep:cover:true", "sweep:erase:false", "finish:scratch", "dispose"]);
  });

  it("parses and caches colours and reports mask uniforms", () => {
    const parse = colorParser(fakeFactory().factory);
    expect(parse("#336699")).toEqual([0.2, 0.4, 0.6, 1]);
    expect(parse("#336699")).toBe(parse("#336699"));
    const paint = INK_BRUSHES.calligraphy.paint;
    if (paint.kind !== "stamped") throw new Error("calligraphy stamps");
    expect(maskParameters(paint, INK_BRUSHES.calligraphy, 24)[3]).toBe(1);
    expect(normalisedWeight(INK_BRUSHES.calligraphy, INK_BRUSHES.calligraphy.sizes[0]!)).toBe(-1);
  });
});

describe("paint finishing", () => {
  it("applies masks, colour and erasures to a finished layer", () => {
    const { factory, log } = fakeFactory();
    const canvas = factory(128, 128);
    const layer: InkLayer = { ctx: canvas.getContext("2d") as InkContext, x: 0, y: 0, scale: 1, width: 128, height: 128 };
    const target = { ...stroke("calligraphy", "calligraphy"), erasures: [
      { id: "dot", width: 6, path: [{ x: 20, y: 20 }] },
      { id: "cut", width: 4, path: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 60, y: 0 }] },
    ] };
    finishLayer(layer, factory, target, { x: 0, y: 0, width: 80, height: 40 });
    expect(log.filter((c) => c.op === "fillRect").length).toBeGreaterThanOrEqual(1);
    expect(log.some((c) => c.op === "putImageData")).toBe(true);
    expect(log.some((c) => c.op === "fill" || c.op === "stroke")).toBe(true);
  });

  it("builds vector ribbon atlases with body and terminal variants", () => {
    const { factory } = fakeFactory();
    for (const kind of ["penRibbon", "pencilRibbon", "crayonRibbon", "basicRoundedRibbon"] as const) {
      const atlas = dabAtlas(factory, kind);
      expect(atlas.canvas.width).toBe(atlas.size * atlas.variants);
      expect(atlas.variants).toBeGreaterThan(0);
    }
  });

  it("builds procedural particle atlases, paper tooth and masks deterministically", () => {
    const { factory, log } = fakeFactory();
    for (const kind of ["graphite", "wax", "wash", "washCore", "felt", "reed"] as const) {
      const atlas = dabAtlas(factory, kind);
      expect(atlas.canvas.width).toBe(atlas.size * atlas.variants);
    }
    expect(paperTexture(factory, { depth: 0.6, scale: 1, softness: 0.5 })).toBe(paperTexture(factory, { depth: 0.6, scale: 1, softness: 0.5 }));
    expect(paperTexture(factory, INK_BRUSHES.crayon.grain)).toBe(paperTexture(factory, INK_BRUSHES.crayon.grain));
    expect(maskTexture(factory, "crayonMask", 0.5).width).toBe(256);
    expect(maskTexture(factory, "reedMask", 0.5).width).toBe(256);
    expect(log.filter((c) => c.op === "putImageData").length).toBeGreaterThan(8);
  });

  it("keeps mask pixels when the texture canvas reads back blank", () => {
    const { factory } = fakeFactory();
    const mask = maskTexture(factory, "crayonMask");
    const readback = (mask.getContext("2d") as InkContext).getImageData(0, 0, 256, 256).data;
    const kept = texturePixels(mask)!.data;
    expect(readback.some((value) => value > 0)).toBe(false);
    expect(kept.filter((value, index) => index % 4 === 3 && value > 0).length).toBeGreaterThan(256 * 256 * 0.9);
  });

  it("evaluates crayon grain once per paint, however many dabs share it", () => {
    const { factory, log } = fakeFactory();
    const { ctx } = screen();
    const layer = { ctx, x: 0, y: 0, scale: 1, width: 800, height: 600 };
    const paint = (count: number) => {
      const built = buildSamples(inputs(count, 12), INK_BRUSHES.crayon, 20);
      const before = log.length;
      paintCoverage(layer, factory, { brush: "crayon", nibAngle: 0, size: 20 }, built, 0, built.length, walkerFor({ brush: "crayon", nibAngle: 0, seed: 7 }), true);
      const ops = log.slice(before);
      return { grain: ops.filter((c) => c.op === "putImageData").length, dabs: ops.filter((c) => c.op === "clearRect").length };
    };
    paint(4);
    const short = paint(4), long = paint(40);
    expect(short.grain).toBe(1);
    expect(long.grain).toBe(1);
    expect(long.dabs).toBeGreaterThan(short.dabs * 4);
  });

  it("paints crayon strokes with sourceOver travelRandom particles and cold-press crayonMask", () => {
    const { factory } = fakeFactory();
    const crayon = INK_BRUSHES.crayon;
    expect(crayon.paint.kind).toBe("stamped");
    if (crayon.paint.kind !== "stamped") return;
    expect(crayon.paint.particleBlend).toBe("sourceOver");
    expect(crayon.paint.spin).toBe("travelRandom");
    expect(crayon.paint.mask?.texture).toBe("crayonMask");
    expect(maskParameters(crayon.paint, crayon, 30)).toEqual([1, 118, 1, 1]);

    // Back fake canvases with ImageData storage so `crayonMask` retains its procedural cotton field
    // and `paintCoverage` composites real dabs through it.
    const backedFactory: typeof factory = (width, height) => {
      const canvas = factory(width, height);
      let stored = new Uint8ClampedArray(width * height * 4);
      const rawCtx = canvas.getContext("2d") as InkContext & {
        fillRect: (x: number, y: number, w: number, h: number) => void;
        drawImage: (...args: unknown[]) => void;
      };
      const origFillRect = rawCtx.fillRect.bind(rawCtx);
      const origDrawImage = rawCtx.drawImage.bind(rawCtx);
      rawCtx.fillRect = (x: number, y: number, w: number, h: number) => {
        origFillRect(x, y, w, h);
        if (rawCtx.globalCompositeOperation === "source-over" && rawCtx.fillStyle === "#000") {
          stored.fill(0);
        }
      };
      rawCtx.drawImage = (...args: unknown[]) => {
        origDrawImage(...args);
        if (rawCtx.globalCompositeOperation === "source-over") {
          for (let i = 0; i < stored.length; i += 4) {
            stored[i] = 220; stored[i + 1] = 220; stored[i + 2] = 220; stored[i + 3] = 255;
          }
        }
      };
      rawCtx.getImageData = () => ({ width, height, data: new Uint8ClampedArray(stored), colorSpace: "srgb" });
      rawCtx.putImageData = (img: ImageData) => { stored = new Uint8ClampedArray(img.data); };
      return canvas;
    };

      const stampBytes = (pressure: number): number[] => {
        const width = 48, height = 32;
        const canvas = backedFactory(width, height);
        const layer = { ctx: canvas.getContext("2d") as InkContext, x: 0, y: 0, scale: 1, width, height };
        prepareCoverage(layer);
        const alphas: number[] = [];
        const layerCtx: InkContext = {
          ...(layer.ctx as unknown as Record<string, unknown>),
          drawImage: (src: InkCanvas, _sx: number, _sy: number, sw: number, sh: number) => {
            const srcCtx = src.getContext("2d") as InkContext;
            const img = srcCtx.getImageData(0, 0, sw, sh).data;
            if (img[3]! > 0) alphas.push(layerCtx.globalAlpha * img[3]!);
          },
        } as unknown as InkContext;
        const built = buildSamples([
          { x: 10, y: 16, time: 0, kind: "stylus", pressure, tilt: 0 },
          { x: 38, y: 16, time: 100, kind: "stylus", pressure, tilt: 0 },
        ], crayon, 20);
        const walker = walkerFor({ brush: "crayon", nibAngle: 0, seed: 7 });
        paintCoverage({ ...layer, ctx: layerCtx }, backedFactory, { brush: "crayon", nibAngle: 0, size: 20 }, built, 0, built.length, walker, true);
        return alphas;
      };

    const light = stampBytes(0.25);
    const heavy = stampBytes(1);
    const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
    expect(light.length).toBeGreaterThan(5);
    expect(sum(heavy)).toBeGreaterThan(sum(light));

    const maskData = (maskTexture(backedFactory, "crayonMask", 1).getContext("2d") as InkContext).getImageData(0, 0, 256, 256).data;
    let minA = 255, maxA = 0;
    for (let i = 3; i < maskData.length; i += 4) {
      minA = Math.min(minA, maskData[i]!);
      maxA = Math.max(maxA, maskData[i]!);
    }
    expect(maxA).toBeGreaterThan(minA);
  });

  it("configures watercolor with sourceOver primary wash, max secondary core, and soft feathered radial dabs", () => {
    const water = INK_BRUSHES.watercolor;
    expect(water.paint.kind).toBe("stamped");
    if (water.paint.kind !== "stamped") return;
    expect(water.paint.particleBlend).toBe("sourceOver");
    expect(water.paint.variants).toBe(4);
    expect(water.paint.secondary?.particleBlend).toBe("max");

    const { factory } = fakeFactory();
    const backed: typeof factory = (width, height) => {
      const canvas = factory(width, height);
      let stored = new Uint8ClampedArray(width * height * 4);
      const rawCtx = canvas.getContext("2d") as InkContext;
      rawCtx.getImageData = () => ({ width, height, data: new Uint8ClampedArray(stored), colorSpace: "srgb" });
      rawCtx.putImageData = (img: ImageData) => { stored = new Uint8ClampedArray(img.data); };
      return canvas;
    };

    for (const kind of ["wash", "washCore"] as const) {
      const atlas = dabAtlas(backed, kind);
      const data = (atlas.canvas.getContext("2d") as InkContext).getImageData(0, 0, atlas.canvas.width, atlas.canvas.height).data;
      const sampleAt = (px: number, py: number) => data[(py * atlas.canvas.width + px) * 4 + 3]! / 255;
      const half = atlas.size / 2;
      const center = sampleAt(half, half);
      const rim = sampleAt(Math.round(half * 1.75), half);
      const corner = sampleAt(0, 0);
      expect(center).toBeGreaterThan(0.7);
      expect(rim).toBeLessThan(center);
      expect(corner).toBe(0);
    }
  });
});
