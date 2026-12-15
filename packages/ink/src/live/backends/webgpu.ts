import type { InkMaskTexture, InkStampTexture } from "../../pure/brushes";

import type { InkGpu, InkGpuOptions, InkGpuTarget } from "../raster/types";
import { colorParser } from "../raster/color";
import type { InkRasterExecutor, InkRasterView } from "../raster/commands";
import { createInkRasterTarget } from "../raster/target";
import { SHADER } from "./webgpu-shader";
import { growOutput, SEGMENT_STRIDE, STAMP_STRIDE, type InkInstances } from "../instances";
import { context2d, defaultCanvasFactory, type InkCanvas } from "../surface";
import { dabAtlas, dabAtlasVertical, dabVariantCount, maskTexture, PAPER_TEXELS, paperKey, paperTexture } from "../textures";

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
const VIEW_FLOATS = 24;


function gpuOf(): Gpu | undefined {
  const nav = (globalThis as { readonly navigator?: { readonly gpu?: Gpu } }).navigator;
  return nav?.gpu;
}

/** A WebGPU rasteriser, or undefined where WebGPU, an adapter or the canvas context is unavailable. */
export async function createWebGpuBackend(options: InkGpuOptions = {}): Promise<InkGpu | undefined> {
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
  const stampBuffers = [{ arrayStride: STAMP_STRIDE * 4, stepMode: "instance", attributes: [{ shaderLocation: 0, offset: 0, format: "float32x4" }, { shaderLocation: 1, offset: 16, format: "float32x4" }, { shaderLocation: 2, offset: 32, format: "float32x4" }, { shaderLocation: 3, offset: 48, format: "float32" }, { shaderLocation: 4, offset: 52, format: "float32" }] }];
  const sweepBuffers = [{ arrayStride: 32, stepMode: "instance", attributes: [{ shaderLocation: 0, offset: 0, format: "float32x4" }, { shaderLocation: 1, offset: 16, format: "float32x2" }, { shaderLocation: 2, offset: 24, format: "float32x2" }] }];
  const add = { operation: "add", srcFactor: "one", dstFactor: "one-minus-src-alpha" };
  const union = { operation: "max", srcFactor: "one", dstFactor: "one" };
  const cut = { operation: "add", srcFactor: "zero", dstFactor: "one-minus-src-alpha" };
  const COLOR_WRITE_RED = 1, COLOR_WRITE_ALPHA = 8, COLOR_WRITE_ALL = 15;
  const pipeline = (vertex: string, fragment: string, buffers: readonly object[], targetFormat: string, blend: object | undefined, writeMask = COLOR_WRITE_ALL) => device.createRenderPipeline({
    layout: "auto",
    vertex: { module, entryPoint: vertex, buffers },
    fragment: { module, entryPoint: fragment, targets: [blend === undefined ? { format: targetFormat } : { format: targetFormat, blend: { color: blend, alpha: blend }, writeMask }] },
    primitive: { topology: "triangle-list" },
  });
  const stampPipeline = pipeline("stampVertex", "stampFragment", stampBuffers, COVERAGE_FORMAT, add, COLOR_WRITE_ALPHA);
  const additive = { operation: "add", srcFactor: "one", dstFactor: "one" };
  const additiveStampPipeline = pipeline("stampVertex", "stampFragment", stampBuffers, COVERAGE_FORMAT, additive, COLOR_WRITE_ALPHA);
  const maxStampPipeline = pipeline("stampVertex", "stampFragment", stampBuffers, COVERAGE_FORMAT, union, COLOR_WRITE_RED);
  const sweepPipeline = pipeline("sweepVertex", "sweepFragment", sweepBuffers, COVERAGE_FORMAT, union, COLOR_WRITE_ALPHA);
  const erasePipeline = pipeline("sweepVertex", "sweepFragment", sweepBuffers, COVERAGE_FORMAT, cut, COLOR_WRITE_ALL);
  const finishPipeline = pipeline("finishVertex", "finishFragment", [], format, undefined);

  const uniforms = device.createBuffer({ size: VIEW_FLOATS * 4, usage: BUFFER_UNIFORM | BUFFER_COPY_DST });
  const viewData = new Float32Array(VIEW_FLOATS);
  let instances = device.createBuffer({ size: 1 << 16, usage: BUFFER_VERTEX | BUFFER_COPY_DST });
  let instanceBytes = 1 << 16;
  const upload = ({ data, count }: InkInstances, stride: number): void => {
    const floats = count * stride;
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
  const stampGroups = new Map<string, GpuBindGroup>();
  const stampGroup = (kind: InkStampTexture, blend: "sourceOver" | "add" | "max" | undefined, maskKind: InkMaskTexture | undefined): GpuBindGroup => {
    const maskName = maskKind ?? "crayonMask";
    const key = `${kind}:${blend ?? "sourceOver"}:${maskName}`;
    let group = stampGroups.get(key);
    if (group === undefined) {
      const atlas = texture(`dab:${kind}`, dabAtlas(factory, kind).canvas, false);
      const mask = texture(`mask:${maskName}`, maskTexture(factory, maskName), true);
      const pipelineForGroup = blend === "add" ? additiveStampPipeline : blend === "max" ? maxStampPipeline : stampPipeline;
      group = device.createBindGroup({ layout: pipelineForGroup.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: uniforms } },
        { binding: 1, resource: atlas.createView() },
        { binding: 2, resource: clampSampler },
        { binding: 3, resource: mask.createView() },
        { binding: 4, resource: repeatSampler },
      ] });
      stampGroups.set(key, group);
    }
    return group;
  };
  const sweepGroup = device.createBindGroup({ layout: sweepPipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniforms } }] });
  const eraseGroup = device.createBindGroup({ layout: erasePipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniforms } }] });

  const alive = () => !lost;
  const targets = new Set<() => void>();

  const createTargetExecutor = (): InkRasterExecutor => {
    let coverage: GpuTexture | undefined;
    let coverageView: GpuTextureView | undefined;
    let scratch: GpuTexture | undefined;
    let scratchView: GpuTextureView | undefined;
    let allocatedW = 0, allocatedH = 0;
    const finishGroups = new Map<string, GpuBindGroup>();

    const ensureCapacity = (capacityW: number, capacityH: number): void => {
      if (coverage !== undefined && capacityW <= allocatedW && capacityH <= allocatedH) return;
      allocatedW = capacityW;
      allocatedH = capacityH;
      coverage?.destroy();
      scratch?.destroy();
      coverage = device.createTexture({ size: [allocatedW, allocatedH], format: COVERAGE_FORMAT, usage: TEXTURE_RENDER | TEXTURE_BINDING | TEXTURE_COPY_SRC });
      coverageView = coverage.createView();
      scratch = device.createTexture({ size: [allocatedW, allocatedH], format: COVERAGE_FORMAT, usage: TEXTURE_RENDER | TEXTURE_BINDING | TEXTURE_COPY_DST });
      scratchView = scratch.createView();
      finishGroups.clear();
    };

    const writeView = (view: InkRasterView, rotation: number, aspect: number, variants = 1, mask: readonly [number, number, number, number] = [0, 1, 0, 0], verticalAtlas = 0): void => {
      viewData.set([view.x, view.y, view.width, view.height, view.scale, variants, rotation, aspect], 0);
      viewData[10] = verticalAtlas;
      viewData.set(mask, 16);
      device.queue.writeBuffer(uniforms, 0, viewData);
    };

    const pass = (view: InkRasterView, provisional: boolean, load: "load" | "clear", draw: (pass: GpuRenderPass) => void): void => {
      const into = provisional ? scratchView : coverageView;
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
      render.setVertexBuffer(0, instances, 0, count * SEGMENT_STRIDE * 4);
      render.draw(6, count);
    };

    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      coverage?.destroy();
      scratch?.destroy();
      coverage = scratch = undefined;
      coverageView = scratchView = undefined;
    };
    targets.add(release);

    return {
      begin(view, capacityW, capacityH) {
        if (!alive()) return false;
        ensureCapacity(capacityW, capacityH);
        pass(view, false, "clear", () => {});
        return true;
      },
      copyCoverage(view) {
        if (!alive() || coverage === undefined || scratch === undefined) return;
        const encoder = device.createCommandEncoder();
        encoder.copyTextureToTexture({ texture: coverage }, { texture: scratch }, [view.width, view.height]);
        device.queue.submit([encoder.finish()]);
      },
      stamp(command) {
        if (!alive() || command.instances.count === 0) return;
        const layer = command.layer;
        writeView(command.view, 0, 1, dabVariantCount(layer.texture), command.mask, dabAtlasVertical(layer.texture) ? 1 : 0);
        upload(command.instances, STAMP_STRIDE);
        const blend = layer.particleBlend;
        const group = stampGroup(layer.texture, blend, layer.mask?.texture);
        pass(command.view, command.provisional, "load", (render) => {
          render.setPipeline(blend === "add" ? additiveStampPipeline : blend === "max" ? maxStampPipeline : stampPipeline);
          render.setBindGroup(0, group);
          render.setVertexBuffer(0, instances, 0, command.instances.count * STAMP_STRIDE * 4);
          render.draw(6, command.instances.count);
        });
      },
      sweep(command) {
        if (!alive() || command.instances.count === 0) return;
        writeView(command.view, command.rotation, command.aspect);
        upload(command.instances, SEGMENT_STRIDE);
        pass(command.view, command.provisional, "load", (render) => {
          if (command.operation === "erase") sweep(render, erasePipeline, eraseGroup, command.instances.count);
          else sweep(render, sweepPipeline, sweepGroup, command.instances.count);
        });
      },
      finish(command) {
        const brush = command.brush;
        const [r, g, b, a] = parse(command.color);
        growOutput(canvas, command.view.width, command.view.height);
        const raster = { canvas, sx: 0, sy: 0, width: command.view.width, height: command.view.height };
        if (!alive() || coverageView === undefined) return raster;
        const depth = brush.grain?.depth ?? 0;
        const key = paperKey(brush.grain);
        const source = command.source === "scratch" && scratchView !== undefined ? scratchView : coverageView;
        const groupKey = `${key}:${command.source}`;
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
        viewData.set([command.view.x, command.view.y, command.view.width, command.view.height, command.view.scale, 1, 0, 1,
          (brush.grain?.scale ?? 1) * PAPER_TEXELS, depth > 0 ? 1 : 0, 0, 0, r, g, b, a * (brush.blendAlpha ?? 1)], 0);
        device.queue.writeBuffer(uniforms, 0, viewData);
        const encoder = device.createCommandEncoder();
        const render = encoder.beginRenderPass({ colorAttachments: [{ view: context!.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }] });
        render.setViewport(0, 0, command.view.width, command.view.height, 0, 1);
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

  const createTarget = (): InkGpuTarget | undefined => {
    if (!alive()) return undefined;
    return createInkRasterTarget(createTargetExecutor(), maxSide);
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
