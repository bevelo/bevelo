import { INK_BRUSHES, type InkStampTexture } from "../pure/brushes";
import { STAMP_VARIANTS, type InkStamp } from "../pure/stamps";
import { colorParser, sharedInkGpu, type InkGpu, type InkGpuOptions, type InkGpuTarget } from "./gpu";
import { nibOf } from "./paint";
import { context2d, defaultCanvasFactory, type InkCanvas, type InkCanvasFactory } from "./surface";
import { dabAtlas, PAPER_TEXELS, paperKey, paperTexture } from "./textures";

// The WebGPU rasteriser. It paints the same coverage as the WebGL2 and Canvas2D paths, from the
// same samples, dabs and paper:
//
// - dabs are instanced quads sampling the dab atlas, composited source-over;
// - a swept nib is a distance field evaluated per pixel, in the nib's own frame where the oval is
//   a disc, so the sweep between two samples is a round cone with an exact distance. Segments are
//   unioned with the `max` blend operation, so joints never double up;
// - erasures are the same sweep, blended to cut coverage instead of adding it;
// - one full-screen pass multiplies coverage by the paper, sampled in world coordinates, and
//   applies the colour, writing premultiplied pixels a 2D context composites directly.
//
// Every operation writes the shared uniform and instance buffers and submits at once. The queue runs
// writes and submissions in order, so one set of buffers serves every target.

// The slice of the WebGPU API this file uses. The DOM typings this package builds against do not
// declare WebGPU yet, so these describe just the calls made here.
interface GpuBuffer { destroy(): void }
interface GpuTextureView { readonly __view?: never }
interface GpuTexture { createView(descriptor?: object): GpuTextureView; destroy(): void }
interface GpuSampler { readonly __sampler?: never }
interface GpuBindGroupLayout { readonly __layout?: never }
interface GpuBindGroup { readonly __group?: never }
interface GpuRenderPipeline { getBindGroupLayout(index: number): GpuBindGroupLayout }
interface GpuShaderModule { readonly __module?: never }
interface GpuRenderPass {
  setPipeline(pipeline: GpuRenderPipeline): void;
  setBindGroup(index: number, group: GpuBindGroup): void;
  setVertexBuffer(slot: number, buffer: GpuBuffer, offset?: number, size?: number): void;
  setViewport(x: number, y: number, width: number, height: number, minDepth: number, maxDepth: number): void;
  draw(vertices: number, instances?: number): void;
  end(): void;
}
interface GpuCommandBuffer { readonly __commands?: never }
interface GpuCommandEncoder {
  beginRenderPass(descriptor: object): GpuRenderPass;
  copyTextureToTexture(source: object, destination: object, size: readonly number[]): void;
  finish(): GpuCommandBuffer;
}
interface GpuQueue {
  writeBuffer(buffer: GpuBuffer, offset: number, data: Float32Array, dataOffset?: number, size?: number): void;
  submit(buffers: readonly GpuCommandBuffer[]): void;
  copyExternalImageToTexture(source: object, destination: object, size: readonly number[]): void;
}
interface GpuDevice {
  readonly queue: GpuQueue;
  readonly lost: Promise<unknown>;
  createBuffer(descriptor: object): GpuBuffer;
  createTexture(descriptor: object): GpuTexture;
  createSampler(descriptor: object): GpuSampler;
  createShaderModule(descriptor: { readonly code: string }): GpuShaderModule;
  createRenderPipeline(descriptor: object): GpuRenderPipeline;
  createBindGroup(descriptor: object): GpuBindGroup;
  createCommandEncoder(): GpuCommandEncoder;
  destroy(): void;
}
interface GpuAdapter { requestDevice(): Promise<GpuDevice> }
interface Gpu { requestAdapter(): Promise<GpuAdapter | null>; getPreferredCanvasFormat(): string }
interface GpuCanvasContext {
  configure(configuration: object): void;
  getCurrentTexture(): GpuTexture;
}

// Usage flags, as the WebGPU specification numbers them.
const BUFFER_VERTEX = 0x20, BUFFER_UNIFORM = 0x40, BUFFER_COPY_DST = 0x08;
const TEXTURE_COPY_SRC = 0x01, TEXTURE_COPY_DST = 0x02, TEXTURE_BINDING = 0x04, TEXTURE_RENDER = 0x10;

const COVERAGE_FORMAT = "rgba8unorm";

// One uniform block for every pipeline: the raster's view, the nib, and the finish pass's inputs.
const VIEW_FLOATS = 16;

const SHADER = /* wgsl */ `
struct View {
  origin: vec2f, size: vec2f,
  scale: f32, variants: f32, rotation: f32, aspect: f32,
  grain: f32, useGrain: f32, pad0: f32, pad1: f32,
  color: vec4f,
};
@group(0) @binding(0) var<uniform> view: View;

fn corner(index: u32) -> vec2f {
  var quad = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1));
  return quad[index];
}

fn toClip(world: vec2f) -> vec4f {
  let px = (world - view.origin) * view.scale;
  return vec4f(px.x / view.size.x * 2.0 - 1.0, 1.0 - px.y / view.size.y * 2.0, 0.0, 1.0);
}

struct StampOut { @builtin(position) position: vec4f, @location(0) uv: vec2f, @location(1) alpha: f32 };

@vertex fn stampVertex(@builtin(vertex_index) vertex: u32, @location(0) shape: vec4f, @location(1) more: vec3f) -> StampOut {
  let c = corner(vertex);
  let cs = cos(more.x);
  let sn = sin(more.x);
  let local = c * shape.zw;
  let world = shape.xy + vec2f(local.x * cs - local.y * sn, local.x * sn + local.y * cs);
  var out: StampOut;
  out.position = toClip(world);
  out.uv = vec2f((c.x * 0.5 + 0.5 + more.z) / view.variants, c.y * 0.5 + 0.5);
  out.alpha = more.y;
  return out;
}

@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var atlasSampler: sampler;

@fragment fn stampFragment(in: StampOut) -> @location(0) vec4f {
  let a = textureSample(atlas, atlasSampler, in.uv).a * in.alpha;
  return vec4f(a);
}

struct SweepOut {
  @builtin(position) position: vec4f,
  @location(0) world: vec2f,
  @location(1) @interpolate(flat) segment: vec4f,
  @location(2) @interpolate(flat) radii: vec2f,
};

@vertex fn sweepVertex(@builtin(vertex_index) vertex: u32, @location(0) segment: vec4f, @location(1) radii: vec2f) -> SweepOut {
  let c = corner(vertex);
  let a = segment.xy;
  let b = segment.zw;
  let len = length(b - a);
  let along = select(vec2f(1.0, 0.0), (b - a) / len, len > 1e-6);
  let across = vec2f(-along.y, along.x);
  let reach = max(radii.x, radii.y) + 2.0 / view.scale;
  let base = select(b + along * reach, a - along * reach, c.x < 0.0);
  let world = base + across * reach * c.y;
  var out: SweepOut;
  out.position = toClip(world);
  out.world = world;
  out.segment = segment;
  out.radii = radii;
  return out;
}

fn nibFrame(p: vec2f) -> vec2f {
  let c = cos(view.rotation);
  let s = sin(view.rotation);
  let q = vec2f(p.x * c + p.y * s, -p.x * s + p.y * c);
  return vec2f(q.x, q.y / view.aspect);
}

@fragment fn sweepFragment(in: SweepOut) -> @location(0) vec4f {
  let a = nibFrame(in.segment.xy);
  let b = nibFrame(in.segment.zw);
  let p = nibFrame(in.world);
  let ba = b - a;
  let pa = p - a;
  let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-12), 0.0, 1.0);
  let distance = length(pa - ba * h) - mix(in.radii.x, in.radii.y, h);
  let edge = max(fwidth(distance), 1e-5);
  return vec4f(clamp(0.5 - distance / edge, 0.0, 1.0));
}

@vertex fn finishVertex(@builtin(vertex_index) vertex: u32) -> @builtin(position) vec4f {
  return vec4f(corner(vertex), 0.0, 1.0);
}

@group(0) @binding(1) var coverage: texture_2d<f32>;
@group(0) @binding(2) var paper: texture_2d<f32>;
@group(0) @binding(3) var paperSampler: sampler;

@fragment fn finishFragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let world = view.origin + position.xy / view.scale;
  let grain = textureSample(paper, paperSampler, world / view.grain).a;
  let covered = textureLoad(coverage, vec2i(position.xy), 0).a;
  let a = covered * mix(1.0, grain, view.useGrain) * view.color.a;
  return vec4f(view.color.rgb * a, a);
}
`;

const shared = new WeakMap<InkCanvasFactory, Promise<InkGpu | undefined>>();

function gpuOf(): Gpu | undefined {
  const nav = (globalThis as { readonly navigator?: { readonly gpu?: Gpu } }).navigator;
  return nav?.gpu;
}

/** A WebGPU rasteriser, or undefined where WebGPU, an adapter or the canvas context is unavailable. */
export async function createInkWebGpu(options: InkGpuOptions = {}): Promise<InkGpu | undefined> {
  const gpu = gpuOf();
  if (gpu === undefined) return undefined;
  const factory = options.createCanvas ?? defaultCanvasFactory;
  const maxSide = Math.max(64, options.maxSide ?? 4096);
  let device: GpuDevice;
  let canvas: InkCanvas;
  let context: GpuCanvasContext | null;
  try {
    const adapter = await gpu.requestAdapter();
    if (adapter === null) return undefined;
    device = await adapter.requestDevice();
    canvas = factory(1, 1);
    context = canvas.getContext("webgpu") as GpuCanvasContext | null;
  } catch {
    return undefined;
  }
  if (context === null) { device.destroy(); return undefined; }
  const format = gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "premultiplied" });
  const parse = colorParser(factory);

  let lost = false;
  void device.lost.then(() => { lost = true; });

  const module = device.createShaderModule({ code: SHADER });
  const stampBuffers = [{ arrayStride: 28, stepMode: "instance", attributes: [{ shaderLocation: 0, offset: 0, format: "float32x4" }, { shaderLocation: 1, offset: 16, format: "float32x3" }] }];
  const sweepBuffers = [{ arrayStride: 24, stepMode: "instance", attributes: [{ shaderLocation: 0, offset: 0, format: "float32x4" }, { shaderLocation: 1, offset: 16, format: "float32x2" }] }];
  const add = { operation: "add", srcFactor: "one", dstFactor: "one-minus-src-alpha" };
  const union = { operation: "max", srcFactor: "one", dstFactor: "one" };
  const cut = { operation: "add", srcFactor: "zero", dstFactor: "one-minus-src-alpha" };
  const pipeline = (vertex: string, fragment: string, buffers: readonly object[], targetFormat: string, blend: object | undefined) => device.createRenderPipeline({
    layout: "auto",
    vertex: { module, entryPoint: vertex, buffers },
    fragment: { module, entryPoint: fragment, targets: [blend === undefined ? { format: targetFormat } : { format: targetFormat, blend: { color: blend, alpha: blend } }] },
    primitive: { topology: "triangle-list" },
  });
  const stampPipeline = pipeline("stampVertex", "stampFragment", stampBuffers, COVERAGE_FORMAT, add);
  const sweepPipeline = pipeline("sweepVertex", "sweepFragment", sweepBuffers, COVERAGE_FORMAT, union);
  const erasePipeline = pipeline("sweepVertex", "sweepFragment", sweepBuffers, COVERAGE_FORMAT, cut);
  const finishPipeline = pipeline("finishVertex", "finishFragment", [], format, undefined);

  const uniforms = device.createBuffer({ size: VIEW_FLOATS * 4, usage: BUFFER_UNIFORM | BUFFER_COPY_DST });
  const viewData = new Float32Array(VIEW_FLOATS);
  let instances = device.createBuffer({ size: 1 << 16, usage: BUFFER_VERTEX | BUFFER_COPY_DST });
  let instanceBytes = 1 << 16;
  let scratch = new Float32Array(4096);
  const reserve = (floats: number): Float32Array => {
    if (scratch.length < floats) scratch = new Float32Array(2 ** Math.ceil(Math.log2(floats)));
    return scratch;
  };
  const upload = (data: Float32Array, floats: number): void => {
    if (floats * 4 > instanceBytes) {
      instances.destroy();
      instanceBytes = 2 ** Math.ceil(Math.log2(floats * 4));
      instances = device.createBuffer({ size: instanceBytes, usage: BUFFER_VERTEX | BUFFER_COPY_DST });
    }
    device.queue.writeBuffer(instances, 0, data, 0, floats);
  };

  const clampSampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const repeatSampler = device.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear", addressModeU: "repeat", addressModeV: "repeat" });

  const textures = new Map<string, GpuTexture>();
  const texture = (key: string, source: InkCanvas, mipmapped: boolean): GpuTexture => {
    const known = textures.get(key);
    if (known !== undefined) return known;
    const levels = mipmapped ? Math.floor(Math.log2(Math.max(source.width, source.height))) + 1 : 1;
    const made = device.createTexture({ size: [source.width, source.height], format: "rgba8unorm", mipLevelCount: levels, usage: TEXTURE_BINDING | TEXTURE_COPY_DST | TEXTURE_RENDER });
    let level: InkCanvas = source;
    for (let mip = 0; mip < levels; mip += 1) {
      if (mip > 0) {
        // Each level is the one above it halved by the 2D context's filtering.
        const next = factory(Math.max(1, level.width >> 1), Math.max(1, level.height >> 1));
        const ctx = context2d(next);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(level as CanvasImageSource, 0, 0, next.width, next.height);
        level = next;
      }
      device.queue.copyExternalImageToTexture({ source: level }, { texture: made, mipLevel: mip, premultipliedAlpha: false }, [level.width, level.height]);
    }
    textures.set(key, made);
    return made;
  };
  const stampGroups = new Map<InkStampTexture, GpuBindGroup>();
  const stampGroup = (kind: InkStampTexture): GpuBindGroup => {
    let group = stampGroups.get(kind);
    if (group === undefined) {
      const atlas = texture(`dab:${kind}`, dabAtlas(factory, kind).canvas, false);
      group = device.createBindGroup({ layout: stampPipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: uniforms } },
        { binding: 1, resource: atlas.createView() },
        { binding: 2, resource: clampSampler },
      ] });
      stampGroups.set(kind, group);
    }
    return group;
  };
  const sweepGroup = device.createBindGroup({ layout: sweepPipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniforms } }] });
  const eraseGroup = device.createBindGroup({ layout: erasePipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniforms } }] });

  const alive = () => !lost;
  const targets = new Set<() => void>();

  const createTarget = (): InkGpuTarget | undefined => {
    if (!alive()) return undefined;
    let coverage: GpuTexture | undefined;
    let coverageView: GpuTextureView | undefined;
    // The coverage plus this frame's provisional coverage, made on the first provisional cover.
    let scratch: GpuTexture | undefined;
    let scratchView: GpuTextureView | undefined;
    let sketching = false;
    let capacityW = 0, capacityH = 0;
    let view = { x: 0, y: 0, scale: 1, width: 1, height: 1 };
    const finishGroups = new Map<string, GpuBindGroup>();

    const ensureCapacity = (width: number, height: number): void => {
      if (coverage !== undefined && width <= capacityW && height <= capacityH) return;
      capacityW = Math.max(capacityW, 2 ** Math.ceil(Math.log2(width)));
      capacityH = Math.max(capacityH, 2 ** Math.ceil(Math.log2(height)));
      coverage?.destroy();
      scratch?.destroy();
      coverage = device.createTexture({ size: [capacityW, capacityH], format: COVERAGE_FORMAT, usage: TEXTURE_RENDER | TEXTURE_BINDING | TEXTURE_COPY_SRC });
      coverageView = coverage.createView();
      scratch = device.createTexture({ size: [capacityW, capacityH], format: COVERAGE_FORMAT, usage: TEXTURE_RENDER | TEXTURE_BINDING | TEXTURE_COPY_DST });
      scratchView = scratch.createView();
      finishGroups.clear();
    };

    const writeView = (rotation: number, aspect: number): void => {
      viewData.set([view.x, view.y, view.width, view.height, view.scale, STAMP_VARIANTS, rotation, Math.max(aspect, 1e-3)], 0);
      device.queue.writeBuffer(uniforms, 0, viewData);
    };

    const pass = (load: "load" | "clear", draw: (pass: GpuRenderPass) => void): void => {
      const into = sketching ? scratchView : coverageView;
      if (into === undefined) return;
      const encoder = device.createCommandEncoder();
      const render = encoder.beginRenderPass({ colorAttachments: [{ view: into, loadOp: load, storeOp: "store", clearValue: [0, 0, 0, 0] }] });
      render.setViewport(0, 0, view.width, view.height, 0, 1);
      draw(render);
      render.end();
      device.queue.submit([encoder.finish()]);
    };

    const sweep = (render: GpuRenderPass, pipeline: GpuRenderPipeline, group: GpuBindGroup, count: number): void => {
      render.setPipeline(pipeline);
      render.setBindGroup(0, group);
      render.setVertexBuffer(0, instances, 0, count * 24);
      render.draw(6, count);
    };

    const release = () => {
      coverage?.destroy();
      scratch?.destroy();
      coverage = scratch = undefined;
      coverageView = scratchView = undefined;
    };
    targets.add(release);

    return {
      begin(area, scale) {
        if (!alive()) return 0;
        const fit = Math.min(scale, maxSide / Math.max(1, area.width), maxSide / Math.max(1, area.height));
        const width = Math.max(1, Math.ceil(area.width * fit));
        const height = Math.max(1, Math.ceil(area.height * fit));
        ensureCapacity(width, height);
        view = { x: area.x, y: area.y, scale: fit, width, height };
        sketching = false;
        pass("clear", () => {});
        return fit;
      },
      cover(stroke, samples, from, to, walker, provisional = false) {
        if (!alive()) return;
        if (provisional && !sketching && coverage !== undefined && scratch !== undefined) {
          const encoder = device.createCommandEncoder();
          encoder.copyTextureToTexture({ texture: coverage }, { texture: scratch }, [view.width, view.height]);
          device.queue.submit([encoder.finish()]);
          sketching = true;
        }
        const brush = INK_BRUSHES[stroke.brush];
        const end = Math.min(to, samples.length);
        if (brush.paint.kind === "stamped" && walker !== undefined) {
          const stamps: InkStamp[] = [];
          walker.walk(samples, end, (stamp) => stamps.push(stamp));
          if (stamps.length === 0) return;
          const data = reserve(stamps.length * 7);
          stamps.forEach((stamp, index) => {
            data.set([stamp.x, stamp.y, stamp.length / 2, stamp.width / 2, stamp.rotation, Math.min(1, stamp.alpha), stamp.variant], index * 7);
          });
          writeView(0, 1);
          upload(data, stamps.length * 7);
          const group = stampGroup(brush.paint.texture);
          pass("load", (render) => {
            render.setPipeline(stampPipeline);
            render.setBindGroup(0, group);
            render.setVertexBuffer(0, instances, 0, stamps.length * 28);
            render.draw(6, stamps.length);
          });
          return;
        }
        const nib = nibOf(brush);
        const rotation = nib.kind === "oval" ? (nib.angle === "user" ? stroke.nibAngle : nib.fixedAngle) : 0;
        const aspect = nib.kind === "oval" ? nib.aspect : 1;
        const start = Math.max(0, from);
        if (start >= end) return;
        const data = reserve((end - start) * 6);
        let count = 0;
        for (let index = start; index < end; index += 1) {
          const b = samples[index]!;
          const a = index > 0 ? samples[index - 1]! : b;
          data.set([a.x, a.y, b.x, b.y, a.width / 2, b.width / 2], count * 6);
          count += 1;
        }
        writeView(rotation, aspect);
        upload(data, count * 6);
        pass("load", (render) => sweep(render, sweepPipeline, sweepGroup, count));
      },
      erase(erasures) {
        if (!alive() || erasures.length === 0) return;
        let total = 0;
        for (const erasure of erasures) total += Math.max(1, erasure.path.length);
        const data = reserve(total * 6);
        let count = 0;
        for (const erasure of erasures) {
          const r = erasure.width / 2;
          erasure.path.forEach((point, index) => {
            const previous = erasure.path[Math.max(0, index - 1)]!;
            data.set([previous.x, previous.y, point.x, point.y, r, r], count * 6);
            count += 1;
          });
        }
        writeView(0, 1);
        upload(data, count * 6);
        pass("load", (render) => sweep(render, erasePipeline, eraseGroup, count));
      },
      finish(stroke) {
        const brush = INK_BRUSHES[stroke.brush];
        const [r, g, b, a] = parse(stroke.color);
        // The output canvas only grows; each finish clears the part it draws.
        if (canvas.width < view.width || canvas.height < view.height) {
          canvas.width = Math.max(canvas.width, 2 ** Math.ceil(Math.log2(view.width)));
          canvas.height = Math.max(canvas.height, 2 ** Math.ceil(Math.log2(view.height)));
        }
        const raster = { canvas, sx: 0, sy: 0, width: view.width, height: view.height };
        if (!alive() || coverageView === undefined) return raster;
        const depth = brush.grain?.depth ?? 0;
        const key = paperKey(brush.grain);
        const source = sketching && scratchView !== undefined ? scratchView : coverageView;
        const groupKey = `${key}:${source === coverageView ? "coverage" : "scratch"}`;
        sketching = false;
        let group = finishGroups.get(groupKey);
        if (group === undefined) {
          group = device.createBindGroup({ layout: finishPipeline.getBindGroupLayout(0), entries: [
            { binding: 0, resource: { buffer: uniforms } },
            { binding: 1, resource: source },
            { binding: 2, resource: texture(key, paperTexture(factory, brush.grain), true).createView() },
            { binding: 3, resource: repeatSampler },
          ] });
          finishGroups.set(groupKey, group);
        }
        viewData.set([view.x, view.y, view.width, view.height, view.scale, STAMP_VARIANTS, 0, 1,
          (brush.grain?.scale ?? 1) * PAPER_TEXELS, depth > 0 ? 1 : 0, 0, 0, r, g, b, a], 0);
        device.queue.writeBuffer(uniforms, 0, viewData);
        const encoder = device.createCommandEncoder();
        const render = encoder.beginRenderPass({ colorAttachments: [{ view: context!.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }] });
        render.setViewport(0, 0, view.width, view.height, 0, 1);
        render.setPipeline(finishPipeline);
        render.setBindGroup(0, group);
        render.draw(6);
        render.end();
        device.queue.submit([encoder.finish()]);
        return raster;
      },
      dispose() {
        if (!targets.delete(release)) return;
        release();
      },
    };
  };

  return {
    backend: "webgpu",
    get available() { return alive(); },
    createTarget,
    dispose() {
      for (const release of targets) release();
      targets.clear();
      for (const made of textures.values()) made.destroy();
      textures.clear();
      instances.destroy();
      uniforms.destroy();
      device.destroy();
      lost = true;
    },
  };
}

/**
 * The best GPU rasteriser for a canvas factory: WebGPU where the browser has it, else WebGL2, else
 * undefined, in which case renderers paint with Canvas2D. Made once per factory and shared.
 */
export function requestInkGpu(factory: InkCanvasFactory = defaultCanvasFactory): Promise<InkGpu | undefined> {
  let pending = shared.get(factory);
  if (pending === undefined) {
    pending = createInkWebGpu({ createCanvas: factory }).then((gpu) => gpu ?? sharedInkGpu(factory));
    shared.set(factory, pending);
  }
  return pending.then((gpu) => {
    if (gpu === undefined || gpu.available) return gpu;
    // The device or context was lost: make a fresh one, once, for this and later requests.
    const fresh = createInkWebGpu({ createCanvas: factory }).then((made) => made ?? sharedInkGpu(factory));
    shared.set(factory, fresh);
    return fresh;
  });
}
