import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createCanvasEngine, createCanvasEngineAsync } from "../src/engine";
import { createCanvasBackend, createGpuAtlas, createGpuBatch, parseGpuColor, probeCanvasBackend } from "../src/gpu";
import type { CanvasGpuEncoder } from "../src/gpu";
import { memoryDocument } from "../src/memory";
import { createCanvasSession } from "../src/session";
import type { CanvasElement } from "../src/types";

interface BoxEl extends CanvasElement {
  readonly fill?: string;
}

const sampleEncoder: CanvasGpuEncoder<BoxEl> = {
  clearColor: [1, 1, 1, 1],
  encode(batch, el) {
    batch.rect(el.bounds.x, el.bounds.y, el.bounds.width, el.bounds.height, el.fill ?? "#2563eb", "#0f172a", 2, 6);
  },
};

function makeFakeCanvas(width = 800, height = 600, ctx2dMock?: Record<string, unknown>) {
  const listeners = new Map<string, Set<(e: Event) => void>>();
  const canvas = {
    width,
    height,
    clientWidth: width,
    clientHeight: height,
    getContext: vi.fn<(id: string, opts?: unknown) => unknown>((id) => (id === "2d" && ctx2dMock ? ctx2dMock : null)),
    addEventListener(type: string, fn: (e: Event) => void) {
      let set = listeners.get(type);
      if (!set) listeners.set(type, (set = new Set()));
      set.add(fn);
    },
    removeEventListener(type: string, fn: (e: Event) => void) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev: Event) {
      for (const fn of listeners.get(ev.type) ?? []) fn(ev);
      return true;
    },
  };
  return canvas as unknown as HTMLCanvasElement & { getContext: ReturnType<typeof vi.fn> };
}

function makeMockWebGpu(opts: {
  readonly vendor?: string;
  readonly isFallbackAdapter?: boolean;
  readonly description?: string;
  readonly maxBufferSize?: number;
  readonly throwOnAdapter?: boolean;
  readonly nullAdapter?: boolean;
  readonly throwOnDevice?: boolean;
} = {}) {
  const calls: string[] = [];
  const devices: Array<{
    readonly draw: ReturnType<typeof vi.fn>;
    readonly executeBundles: ReturnType<typeof vi.fn>;
    readonly writeBuffer: ReturnType<typeof vi.fn>;
    readonly copyExternalImageToTexture: ReturnType<typeof vi.fn>;
    readonly createBuffer: ReturnType<typeof vi.fn>;
    readonly createRenderBundleEncoder: ReturnType<typeof vi.fn>;
    readonly destroy: ReturnType<typeof vi.fn>;
    readonly triggerLost: (reason?: string) => void;
  }> = [];

  const gpu = {
    requestAdapter: vi.fn(async (reqOpts?: unknown) => {
      calls.push(`requestAdapter:${JSON.stringify(reqOpts ?? {})}`);
      if (opts.throwOnAdapter) throw new Error("boom");
      if (opts.nullAdapter) return null;
      return {
        isFallbackAdapter: opts.isFallbackAdapter === true,
        info: {
          vendor: opts.vendor ?? "Acme",
          description: opts.description ?? "Acme Hardware GPU",
          isFallbackAdapter: opts.isFallbackAdapter === true,
        },
        limits: { maxBufferSize: opts.maxBufferSize ?? 64 * 1024 * 1024 },
        requestDevice: vi.fn(async (devOpts?: unknown) => {
          calls.push(`requestDevice:${JSON.stringify(devOpts ?? {})}`);
          if (opts.throwOnDevice) throw new Error("device failed");
          let resolveLost: ((info: { reason: string; message: string }) => void) | undefined;
          const lost = new Promise<{ reason: string; message: string }>((r) => {
            resolveLost = r;
          });
          const draw = vi.fn();
          const executeBundles = vi.fn();
          const writeBuffer = vi.fn();
          const copyExternalImageToTexture = vi.fn();
          const createBuffer = vi.fn((desc: { size: number }) => ({ size: desc.size, destroy: vi.fn() }));
          const createRenderBundleEncoder = vi.fn(() => ({
            setPipeline: vi.fn(),
            setBindGroup: vi.fn(),
            setVertexBuffer: vi.fn(),
            draw,
            finish: vi.fn(() => ({})),
          }));
          const destroy = vi.fn(() => calls.push("device.destroy"));
          const dev = {
            queue: { writeBuffer, copyExternalImageToTexture, submit: vi.fn() },
            lost,
            createShaderModule: vi.fn(() => ({})),
            createBuffer,
            createTexture: vi.fn(() => ({ createView: vi.fn(() => ({})), destroy: vi.fn() })),
            createSampler: vi.fn(() => ({})),
            createRenderPipeline: vi.fn(() => ({ getBindGroupLayout: vi.fn(() => ({})) })),
            createBindGroup: vi.fn(() => ({})),
            createRenderBundleEncoder,
            createCommandEncoder: vi.fn(() => ({
              beginRenderPass: vi.fn(() => ({
                setPipeline: vi.fn(),
                setBindGroup: vi.fn(),
                setVertexBuffer: vi.fn(),
                draw,
                executeBundles,
                end: vi.fn(),
              })),
              finish: vi.fn(() => ({})),
            })),
            destroy,
          };
          devices.push({
            draw,
            executeBundles,
            writeBuffer,
            copyExternalImageToTexture,
            createBuffer,
            createRenderBundleEncoder,
            destroy,
            triggerLost: (reason = "unknown") => resolveLost?.({ reason, message: reason }),
          });
          return dev;
        }),
      };
    }),
    getPreferredCanvasFormat: vi.fn(() => "bgra8unorm"),
  };
  const webgpuCtx = {
    configure: vi.fn(() => calls.push("ctx.configure")),
    getCurrentTexture: vi.fn(() => ({ createView: () => ({}) })),
  };
  return { gpu, webgpuCtx, calls, devices };
}

function makeMockWebGl2(failCompile = false) {
  let lost = false;
  const draws: Array<{ count: number }> = [];
  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    DYNAMIC_DRAW: 0x88e8,
    FLOAT: 0x1406,
    UNSIGNED_BYTE: 0x1401,
    UNSIGNED_SHORT: 0x1403,
    COLOR_BUFFER_BIT: 0x4000,
    BLEND: 0x0be2,
    ONE: 1,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    TRIANGLES: 0x0004,
    TEXTURE0: 0x84c0,
    TEXTURE_2D: 0x0de1,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601,
    CLAMP_TO_EDGE: 0x812f,
    RGBA: 0x1908,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
    isContextLost: () => lost,
    setContextLost: (v: boolean) => { lost = v; },
    createShader: vi.fn(() => ({})),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => !failCompile),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() => ({})),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => !failCompile),
    deleteProgram: vi.fn(),
    getUniformLocation: vi.fn(() => ({})),
    createVertexArray: vi.fn(() => ({})),
    createBuffer: vi.fn(() => ({})),
    createTexture: vi.fn(() => ({})),
    deleteTexture: vi.fn(),
    deleteBuffer: vi.fn(),
    deleteVertexArray: vi.fn(),
    bindVertexArray: vi.fn(),
    bindBuffer: vi.fn(),
    activeTexture: vi.fn(),
    bindTexture: vi.fn(),
    texParameteri: vi.fn(),
    texImage2D: vi.fn(),
    pixelStorei: vi.fn(),
    uniform1i: vi.fn(),
    bufferData: vi.fn(),
    bufferSubData: vi.fn(),
    enableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    vertexAttribDivisor: vi.fn(),
    viewport: vi.fn(),
    clearColor: vi.fn(),
    clear: vi.fn(),
    enable: vi.fn(),
    blendFunc: vi.fn(),
    useProgram: vi.fn(),
    uniform4f: vi.fn(),
    drawArraysInstanced: vi.fn((_m: number, _f: number, _v: number, count: number) => draws.push({ count })),
  };
  return { gl, draws };
}

const origGpuDesc = Object.getOwnPropertyDescriptor(navigator, "gpu");
const origWebGl2 = (globalThis as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext;

const flushMicrotasks = async () => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
};

afterEach(() => {
  if (origGpuDesc === undefined) delete (navigator as unknown as { gpu?: unknown }).gpu;
  else Object.defineProperty(navigator, "gpu", origGpuDesc);
  if (origWebGl2 === undefined) delete (globalThis as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext;
  else (globalThis as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext = origWebGl2;
});

describe("gpu backend selection and rendering", () => {
  it("parses colors and grows 64B-stride GpuBatch cleanly at 50k instances with clip, image, polyline, and bezier", () => {
    expect(parseGpuColor("#0f0")).toEqual([0, 1, 0, 1]);
    expect(parseGpuColor("#11223380", 0.5)[3]).toBeCloseTo((128 / 255) * 0.5, 4);
    expect(parseGpuColor("rgba(255, 0, 128, 0.5)")[2]).toBeCloseTo(128 / 255, 4);

    const batch = createGpuBatch(16);
    expect(batch.stride).toBe(16);
    for (let i = 0; i < 50_000; i += 1) {
      batch.rect(i * 10, 0, 8, 6, "#ff0000", "#0000ff", 1, 2);
    }
    batch.clip({ x: 5, y: 5, width: 100, height: 80 });
    batch.clip({ x: 20, y: 10, width: 200, height: 50 }); // intersects to (20, 10, 85, 50)
    batch.ellipse(10, 20, 30, 40, "#00ff00");
    batch.unclip();
    batch.unclip();
    batch.line(0, 0, 3, 4, "#ffffff", 2);
    batch.image(10, 10, 64, 32, { x: 1, y: 1, width: 64, height: 32, u0: 0, v0: 0, u1: 0.5, v1: 0.25 }, "#ffffff", 8);
    batch.polyline([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], "#112233", 2, true); // 3 segments
    batch.bezier({ x: 0, y: 0 }, { x: 20, y: 50 }, { x: 80, y: -20 }, { x: 100, y: 0 }, "#445566", 3, 10); // 10 segments

    expect(batch.count).toBe(50_016);
    const s = batch.stride;
    const u32 = new Uint32Array(batch.data.buffer);
    const u16 = new Uint16Array(batch.data.buffer);
    expect(u32[4]).toBe(0xff0000ff);
    expect(u32[5]).toBe(0xffff0000);
    // Ellipse got intersected clip (20, 10, 85, 50)
    const eBase = s * 50_000;
    expect(batch.data[eBase + 9]).toBe(1);
    expect([batch.data[eBase + 10], batch.data[eBase + 11], batch.data[eBase + 12], batch.data[eBase + 13]]).toEqual([20, 10, 85, 50]);
    // Line after unclip has empty clip and kind=2
    const lBase = s * 50_001;
    expect(batch.data[lBase + 9]).toBe(2);
    expect(batch.data[lBase + 12]).toBe(0);
    // Image has kind=3 and packed unorm16x4 UVs
    const iBase = s * 50_002;
    expect(batch.data[iBase + 9]).toBe(3);
    expect(batch.data[iBase + 6]).toBe(8);
    expect(u16[iBase * 2 + 30]).toBe(Math.round(0.5 * 65535));
    expect(u16[iBase * 2 + 31]).toBe(Math.round(0.25 * 65535));
    batch.clear();
    expect(batch.count).toBe(0);
  });

  it("packs images and cached text in createGpuAtlas with version tracking and shelf overflow handling", () => {
    const ops: string[] = [];
    const mockCtx = {
      clearRect: vi.fn(),
      save: () => ops.push("save"),
      restore: () => ops.push("restore"),
      beginPath: vi.fn(),
      rect: vi.fn(),
      clip: () => ops.push("clip"),
      translate: vi.fn(),
      scale: vi.fn((sx: number, sy: number) => ops.push(`scale:${sx}x${sy}`)),
      drawImage: vi.fn((_img: unknown, x: number, y: number, w: number, h: number) => ops.push(`img:${x},${y},${w}x${h}`)),
      fillText: vi.fn((txt: string) => ops.push(`text:${txt}`)),
    };
    const atlas = createGpuAtlas(128, (w, h) => makeFakeCanvas(w, h, mockCtx));
    const r1 = atlas.packText("title-1", (c) => c.fillText("Hello canvas", 0, 14), 60, 20, 2);
    expect(r1).toMatchObject({ x: 1, y: 1, width: 120, height: 40 });
    expect(atlas.version).toBe(1);
    expect(ops).toContain("scale:2x2");
    expect(ops).toContain("text:Hello canvas");

    // Repeated key returns cached region without incrementing version
    expect(atlas.packText("title-1", () => {}, 60, 20, 2)).toBe(r1);
    expect(atlas.version).toBe(1);

    // Shelf wraps cleanly to next row
    const r2 = atlas.packImage("thumb-1", makeFakeCanvas(40, 30), 40, 30);
    expect(r2).toMatchObject({ x: 1, y: 42, width: 40, height: 30 });
    expect(atlas.version).toBe(2);

    // Too large -> returns undefined without mutating version
    expect(atlas.packImage("huge", makeFakeCanvas(200, 200), 200, 200)).toBeUndefined();
    expect(atlas.version).toBe(2);

    atlas.delete("title-1");
    expect(atlas.get("title-1")).toBeUndefined();
    expect(atlas.version).toBe(3);

    atlas.clear();
    expect(atlas.get("thumb-1")).toBeUndefined();
    expect(atlas.version).toBe(4);
  });

  it("recycles deleted slots and evicts least-recently-used entries when createGpuAtlas fills", () => {
    const mockCtx = {
      clearRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      drawImage: vi.fn(),
    };
    // Size 64 fits 4 non-overlapping 28x28 slots (x/y padded by 1px margin: row1 (1,1),(30,1); row2 (1,30),(30,30)).
    const atlas = createGpuAtlas(64, (w, h) => makeFakeCanvas(w, h, mockCtx));
    const img = makeFakeCanvas(28, 28);

    const a = atlas.packImage("a", img, 28, 28);
    const b = atlas.packImage("b", img, 28, 28);
    const c = atlas.packImage("c", img, 28, 28);
    const d = atlas.packImage("d", img, 28, 28);
    expect([a, b, c, d].every((r) => r !== undefined)).toBe(true);

    // Deleting "b" frees (30, 1, 28, 28); packing "e" reuses that exact freed slot.
    atlas.delete("b");
    expect(atlas.get("b")).toBeUndefined();
    const e = atlas.packImage("e", img, 28, 28);
    expect(e).toMatchObject({ x: 30, y: 1, width: 28, height: 28 });

    // Touch "a" via get() so LRU order is now c (oldest), d, e, a (newest).
    expect(atlas.get("a")).toBe(a);
    const beforeVer = atlas.version;
    const f = atlas.packImage("f", img, 28, 28);
    expect(f).toMatchObject({ x: 1, y: 30, width: 28, height: 28 });
    expect(atlas.get("c")).toBeUndefined();
    expect(atlas.get("a")).toBe(a);
    expect(atlas.version).toBe(beforeVer + 1);
  });

  it("autonomously selects WebGPU, uploads atlas once per version, uses RenderBundle, and auto-restores after device loss", async () => {
    const mock = makeMockWebGpu({ vendor: "Apple", maxBufferSize: 128 * 1024 * 1024 });
    Object.defineProperty(navigator, "gpu", { configurable: true, value: mock.gpu });
    const canvas = makeFakeCanvas();
    canvas.getContext.mockImplementation((kind: string) => {
      mock.calls.push(`getContext:${kind}`);
      return kind === "webgpu" ? mock.webgpuCtx : null;
    });

    const atlas = createGpuAtlas(256, (w, h) => makeFakeCanvas(w, h, { clearRect: vi.fn(), save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(), translate: vi.fn(), scale: vi.fn() }));
    const uv = atlas.packText("lbl", () => {}, 40, 16)!;
    const atlasEncoder: CanvasGpuEncoder<BoxEl> = {
      atlas,
      clearColor: [1, 1, 1, 1],
      encode(batch, el) {
        batch.image(el.bounds.x, el.bounds.y, el.bounds.width, el.bounds.height, uv);
      },
    };

    const onLost = vi.fn();
    const onRestored = vi.fn();
    const backend = await createCanvasBackend(canvas, atlasEncoder, { onLost, onRestored });
    expect(backend.info.kind).toBe("webgpu");
    expect(backend.info.tileBasedGpu).toBe(true);
    expect(backend.supportsRetained).toBe(true);
    expect(mock.calls.some((c) => c.startsWith(`requestDevice:{"requiredLimits":{"maxBufferSize":${128 * 1024 * 1024}`))).toBe(true);
    expect(mock.calls.findIndex((c) => c.startsWith("requestDevice"))).toBeLessThan(mock.calls.indexOf("getContext:webgpu"));

    const elements: BoxEl[] = Array.from({ length: 300 }, (_, i) => ({
      id: `b-${i}`,
      order: String(i).padStart(4, "0"),
      bounds: { x: i * 10, y: 0, width: 20, height: 20 },
    }));
    const frame = {
      elements,
      camera: { scale: 1, offset: { x: 0, y: 0 } },
      viewport: { width: 800, height: 600 },
      ratio: { x: 1, y: 1 },
      dirtyRects: [],
      whole: true,
    } as const;
    expect(backend.render(frame)).toEqual({ drawn: 300, overlay: false });
    expect(mock.devices[0]!.copyExternalImageToTexture).toHaveBeenCalledTimes(1);
    expect(mock.devices[0]!.createRenderBundleEncoder).toHaveBeenCalledTimes(1);
    expect(mock.devices[0]!.executeBundles).toHaveBeenCalledTimes(1);
    expect(mock.devices[0]!.draw).toHaveBeenCalledWith(6, 300, 0, 0);
    expect(mock.devices[0]!.createBuffer.mock.calls.some(([d]) => (d as { size: number }).size >= 300 * 64)).toBe(true);

    // Retained frame does NOT re-upload unchanged atlas
    backend.render({ ...frame, elements: [], retained: true });
    expect(mock.devices[0]!.copyExternalImageToTexture).toHaveBeenCalledTimes(1);

    // Simulate external WebGPU device loss and automatic restoration with preserved scene + re-uploaded atlas
    mock.devices[0]!.triggerLost("gpu-reset");
    await flushMicrotasks();
    expect(onLost).toHaveBeenCalledWith({ kind: "webgpu", reason: "gpu-reset" });
    expect(onRestored).toHaveBeenCalledWith({ kind: "webgpu" });
    expect(backend.lost).toBe(false);
    expect(backend.render(frame)).toEqual({ drawn: 300, overlay: false });
    expect(mock.devices[1]!.copyExternalImageToTexture).toHaveBeenCalledTimes(1);
    expect(mock.devices[1]!.executeBundles).toHaveBeenCalledTimes(1);

    backend.destroy();
    expect(mock.devices[1]!.destroy).toHaveBeenCalledTimes(1);
  });

  it("retains GPU buffer across pan/zoom (0 listCalls/encode) and patches single dragged slot in 64B", async () => {
    const mock = makeMockWebGpu({ vendor: "Apple" });
    Object.defineProperty(navigator, "gpu", { configurable: true, value: mock.gpu });
    const canvas = makeFakeCanvas(800, 600);
    canvas.getContext.mockImplementation((k: string) => (k === "webgpu" ? mock.webgpuCtx : null));

    const encodeSpy = vi.fn(sampleEncoder.encode);
    const backend = await createCanvasBackend<BoxEl>(canvas, {
      clearColor: [1, 1, 1, 1],
      encode: encodeSpy,
    });
    const elements: BoxEl[] = Array.from({ length: 100 }, (_, i) => ({
      id: `n-${i}`,
      order: String(i).padStart(4, "0"),
      bounds: { x: i * 10, y: 20, width: 24, height: 16 },
    }));
    const doc = memoryDocument<BoxEl>({ elements });
    const engine = createCanvasEngine({ document: doc, canvas, backend });

    const f1 = engine.paint();
    expect(f1.drawn).toBe(100);
    const callsAfterUpload = doc.listCalls;
    const encodesAfterUpload = encodeSpy.mock.calls.length;
    const writesAfterUpload = mock.devices[0]!.writeBuffer.mock.calls.length;
    expect(encodesAfterUpload).toBe(100);

    engine.setCamera({ scale: 1, offset: { x: 20, y: 10 } });
    const f2 = engine.paint();
    expect(f2.drawn).toBe(100);
    expect(doc.listCalls).toBe(callsAfterUpload);
    expect(encodeSpy.mock.calls.length).toBe(encodesAfterUpload);
    expect(mock.devices[0]!.executeBundles).toHaveBeenCalledTimes(2);
    const panWrites = mock.devices[0]!.writeBuffer.mock.calls.slice(writesAfterUpload);
    expect(panWrites).toHaveLength(1);
    expect(panWrites[0]![4]).toBe(32);

    const writesBeforeDrag = mock.devices[0]!.writeBuffer.mock.calls.length;
    doc.set("n-5", "x", 99);
    const f3 = engine.paint();
    expect(f3.drawn).toBe(100);
    expect(doc.listCalls).toBe(callsAfterUpload);
    expect(encodeSpy.mock.calls.length).toBe(encodesAfterUpload + 1);
    const dragWrites = mock.devices[0]!.writeBuffer.mock.calls.slice(writesBeforeDrag);
    expect(dragWrites.some((w) => w[1] === 5 * 64 && w[4] === 64)).toBe(true);
    expect(mock.devices[0]!.executeBundles).toHaveBeenCalledTimes(3);

    engine.destroy();
  });

  it("cleans up safely without invoking onRestored if destroyed during WebGPU restoration", async () => {
    const mock = makeMockWebGpu();
    Object.defineProperty(navigator, "gpu", { configurable: true, value: mock.gpu });
    const canvas = makeFakeCanvas();
    canvas.getContext.mockImplementation((k: string) => (k === "webgpu" ? mock.webgpuCtx : null));

    const onLost = vi.fn();
    const onRestored = vi.fn();
    const backend = await createCanvasBackend(canvas, sampleEncoder, { onLost, onRestored });
    mock.devices[0]!.triggerLost("transient-loss");
    backend.destroy();
    await flushMicrotasks();
    expect(onRestored).not.toHaveBeenCalled();
    if (mock.devices[1]) expect(mock.devices[1].destroy).toHaveBeenCalled();
  });

  it("supports ordered preference arrays, WebGL2 atlas upload, dirty-slot patching, and restore", async () => {
    const healthyGpu = makeMockWebGpu({ vendor: "NVIDIA" });
    Object.defineProperty(navigator, "gpu", { configurable: true, value: healthyGpu.gpu });
    const { gl, draws } = makeMockWebGl2();
    const prefGlCanvas = makeFakeCanvas();
    prefGlCanvas.getContext.mockImplementation((kind: string) => (kind === "webgl2" ? gl : null));

    const ordered = await createCanvasBackend(prefGlCanvas, sampleEncoder, {
      preferred: ["webgl2", "webgpu"],
      failIfMajorPerformanceCaveat: true,
      preserveDrawingBuffer: true,
    });
    expect(ordered.info.kind).toBe("webgl2");
    expect(ordered.supportsRetained).toBe(true);
    expect(prefGlCanvas.getContext).toHaveBeenCalledWith(
      "webgl2",
      expect.objectContaining({ failIfMajorPerformanceCaveat: true, preserveDrawingBuffer: true }),
    );
    ordered.destroy();

    const swMock = makeMockWebGpu({ isFallbackAdapter: true, description: "Google SwiftShader" });
    Object.defineProperty(navigator, "gpu", { configurable: true, value: swMock.gpu });
    (globalThis as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext = function () {};
    await expect(createCanvasBackend(makeFakeCanvas(), sampleEncoder, { preferred: ["webgpu", "webgl2"] })).rejects.toThrow("no rendering backend available");

    const probe = await probeCanvasBackend();
    expect(probe.kind).toBe("webgl2");
    expect(probe.attempts[0]).toEqual({ kind: "webgpu", ok: false, reason: "software-adapter-rejected" });

    const atlas = createGpuAtlas(128, (w, h) => makeFakeCanvas(w, h, { clearRect: vi.fn(), save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(), translate: vi.fn(), scale: vi.fn() }));
    const uv = atlas.packText("a", () => {}, 20, 10)!;
    const onLost = vi.fn();
    const onRestored = vi.fn();
    const canvas = makeFakeCanvas();
    canvas.getContext.mockImplementation((kind: string) => (kind === "webgl2" ? gl : null));
    const backend = await createCanvasBackend(canvas, { atlas, encode: (b, el) => b.image(el.bounds.x, el.bounds.y, el.bounds.width, el.bounds.height, uv) }, { onLost, onRestored });
    gl.texImage2D.mockClear();
    expect(backend.info.kind).toBe("webgl2");
    expect(canvas.getContext).not.toHaveBeenCalledWith("webgpu");

    const elA: BoxEl = { id: "a", order: "a", bounds: { x: 0, y: 0, width: 50, height: 40 } };
    backend.render({ elements: [elA], camera: { scale: 1, offset: { x: 0, y: 0 } }, viewport: { width: 800, height: 600 }, ratio: { x: 1, y: 1 }, dirtyRects: [], whole: true });
    expect(draws).toEqual([{ count: 1 }]);
    expect(gl.texImage2D).toHaveBeenCalledTimes(1);

    gl.bufferSubData.mockClear();
    backend.render({
      elements: [{ ...elA, bounds: { x: 12, y: 0, width: 50, height: 40 } }],
      camera: { scale: 1, offset: { x: 0, y: 0 } },
      viewport: { width: 800, height: 600 },
      ratio: { x: 1, y: 1 },
      dirtyRects: [],
      whole: true,
      dirtyIds: new Set(["a"]),
      structureDirty: false,
    });
    expect(gl.bufferSubData).toHaveBeenCalledTimes(1);
    expect(gl.bufferSubData.mock.calls[0]![1]).toBe(0);
    expect((gl.bufferSubData.mock.calls[0]![2] as Float32Array).length).toBe(16);
    expect(gl.texImage2D).toHaveBeenCalledTimes(1);

    const vsSrc = gl.shaderSource.mock.calls.map((c) => String(c[1])).find((s) => s.includes("gl_VertexID")) ?? "";
    expect(vsSrc).toContain("layout(location=0) in vec4 b;");
    expect(vsSrc).toContain("layout(location=5) in vec4 uvr;");
    expect(vsSrc).not.toMatch(/layout\([^)]+\)\s+in\s+vec4\s+\w+,/);

    const lostEv = new Event("webglcontextlost", { cancelable: true });
    gl.setContextLost(true);
    canvas.dispatchEvent(lostEv);
    expect(lostEv.defaultPrevented).toBe(true);
    expect(backend.lost).toBe(true);
    expect(onLost).toHaveBeenCalledWith({ kind: "webgl2", reason: "webglcontextlost" });
    gl.setContextLost(false);
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(backend.lost).toBe(false);
    expect(onRestored).toHaveBeenCalledWith({ kind: "webgl2" });
    backend.destroy();
  });

  it("falls back to 2d cleanly and renders rect, ellipse, line, clip, and atlas image shapes", async () => {
    const lowSpec = makeMockWebGpu({ maxBufferSize: 1024 * 1024 });
    Object.defineProperty(navigator, "gpu", { configurable: true, value: lowSpec.gpu });
    const badGl = makeMockWebGl2(true);
    const ops: string[] = [];
    const ctx2d = {
      save: () => ops.push("save"),
      restore: () => ops.push("restore"),
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      scale: vi.fn(),
      beginPath: vi.fn(),
      clip: () => ops.push("clip"),
      drawImage: vi.fn(() => ops.push("drawImage")),
      rect: () => ops.push("rect"),
      ellipse: () => ops.push("ellipse"),
      moveTo: vi.fn(),
      lineTo: () => ops.push("lineTo"),
      stroke: () => ops.push("stroke"),
      fill: () => ops.push("fill"),
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 0,
      lineCap: "butt",
    };

    const atlas = createGpuAtlas(128, (w, h) => makeFakeCanvas(w, h, { clearRect: vi.fn(), save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(), translate: vi.fn(), scale: vi.fn() }));
    const uv = atlas.packText("k", () => {}, 32, 16)!;
    const canvas = makeFakeCanvas();
    canvas.getContext.mockImplementation((k: string) => (k === "webgl2" ? badGl.gl : k === "2d" ? ctx2d : null));
    const backend = await createCanvasBackend(canvas, {
      atlas,
      clearColor: [0, 0, 0, 0],
      encode(batch, el) {
        batch.clip({ x: 0, y: 0, width: 100, height: 100 });
        batch.rect(el.bounds.x, el.bounds.y, el.bounds.width, el.bounds.height, "#ff0000", "#000000", 1);
        batch.ellipse(0, 0, 10, 10, "#00ff00");
        batch.image(5, 5, 32, 16, uv);
        batch.bezier({ x: 0, y: 0 }, { x: 10, y: 20 }, { x: 20, y: 20 }, { x: 30, y: 0 }, "#0000ff", 2, 4);
        batch.unclip();
      },
    });
    expect(backend.info.kind).toBe("2d");
    expect(backend.info.attempts.map((a) => `${a.kind}:${a.reason}`)).toEqual([
      "webgpu:insufficient-limits",
      "webgl2:context-or-shader-failed",
      "2d:selected",
    ]);
    backend.render({
      elements: [{ id: "x", order: "a", bounds: { x: 1, y: 2, width: 30, height: 20 } }],
      camera: { scale: 1, offset: { x: 0, y: 0 } },
      viewport: { width: 800, height: 600 },
      ratio: { x: 1, y: 1 },
      dirtyRects: [],
      whole: true,
    });
    expect(ops).toContain("clip");
    expect(ops).toContain("rect");
    expect(ops).toContain("ellipse");
    expect(ops).toContain("drawImage");
    expect(ops).toContain("lineTo");
  });

  it("integrates createCanvasEngineAsync and createCanvasSession with GPU main canvas and 2D overlayCanvas", async () => {
    const mock = makeMockWebGpu();
    Object.defineProperty(navigator, "gpu", { configurable: true, value: mock.gpu });
    const mainCanvas = makeFakeCanvas();
    mainCanvas.getContext.mockImplementation((k: string) => (k === "webgpu" ? mock.webgpuCtx : null));

    const overlayOps: string[] = [];
    const overlayCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      setLineDash: vi.fn(),
      strokeRect: vi.fn(() => overlayOps.push("strokeRect")),
      fillRect: vi.fn(),
      strokeStyle: "",
      fillStyle: "",
      lineWidth: 0,
    };
    const overlayCanvas = makeFakeCanvas();
    overlayCanvas.getContext.mockImplementation((k: string) => (k === "2d" ? overlayCtx : null));

    const doc = memoryDocument<BoxEl>({
      elements: [{ id: "e1", order: "a0", bounds: { x: 10, y: 10, width: 100, height: 60 } }],
    });
    const engine = await createCanvasEngineAsync({
      document: doc,
      canvas: mainCanvas,
      gpu: sampleEncoder,
      overlayCanvas,
      renderer: {
        draw() {},
        drawOverlay: (ctx) => ctx.strokeRect(10, 10, 100, 60),
      },
    });
    expect(engine.backendKind).toBe("webgpu");
    const frame = engine.paint();
    expect(frame.drawn).toBe(1);
    expect(frame.overlay).toBe(true);
    expect(mainCanvas.getContext).not.toHaveBeenCalledWith("2d");
    expect(overlayOps).toContain("strokeRect");
    engine.destroy();

    const backend = await createCanvasBackend(mainCanvas, sampleEncoder);
    const session = createCanvasSession<BoxEl>({
      document: doc,
      canvas: mainCanvas,
      backend,
      overlayCanvas,
      newId: () => "e2",
      shape: (intent, id, order) => ({ id, order, bounds: intent.bounds }),
    });
    expect(session.engine.backendKind).toBe("webgpu");
    session.pointer("down", { clientX: 20, clientY: 20, pointerId: 1, button: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false }, { left: 0, top: 0, borderLeft: 0, borderTop: 0 });
    session.pointer("up", { clientX: 20, clientY: 20, pointerId: 1, button: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false }, { left: 0, top: 0, borderLeft: 0, borderTop: 0 });
    expect(session.selection.ids()).toEqual(["e1"]);
    const sFrame = session.engine.paint();
    expect(sFrame.drawn).toBe(1);
    expect(sFrame.overlay).toBe(true);
    expect(overlayCtx.strokeRect).toHaveBeenCalled();
    session.destroy();
  });

  it("throws when explicit gpu preference cannot be satisfied or all auto backends fail", async () => {
    delete (navigator as unknown as { gpu?: unknown }).gpu;
    await expect(createCanvasBackend(makeFakeCanvas(), sampleEncoder, { preferred: "webgpu" })).rejects.toThrow("webgpu unavailable");
    await expect(createCanvasBackend(makeFakeCanvas(), sampleEncoder, { preferred: "webgl2" })).rejects.toThrow("webgl2 unavailable");

    const mock = makeMockWebGpu();
    Object.defineProperty(navigator, "gpu", { configurable: true, value: mock.gpu });
    const throwingCanvas = makeFakeCanvas();
    throwingCanvas.getContext.mockImplementation((kind: string) => {
      if (kind === "webgl2") throw new Error("webgl disabled");
      return null;
    });
    await expect(createCanvasBackend(throwingCanvas, sampleEncoder)).rejects.toThrow(
      /no rendering backend available.*webgpu:context-or-pipeline-failed.*webgl2:context-or-shader-failed.*2d:context-unavailable/,
    );
  });
});
