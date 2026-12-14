import type { CanvasElement } from "../types";
import type { CanvasBackendAttempt, CanvasBackendOptions, CanvasGpuBatch } from "./types";
import type { CanvasBackendDevice, CanvasDeviceResources } from "./device";
import { IB, setUniforms, ZERO, type GpuBuf, type GpuCtx, type GpuDev, type GpuProbeOk, type GpuTex } from "./internal";
import { WGSL } from "./shaders";
import { tryGpu } from "./probe";

export function initWebGpu<T extends CanvasElement>(
  canvas: HTMLCanvasElement,
  resources: CanvasDeviceResources,
  probe: GpuProbeOk,
  attempts: CanvasBackendAttempt[],
  o: CanvasBackendOptions,
): CanvasBackendDevice<T> | undefined {
  let ctx: GpuCtx | null = null;
  try { ctx = canvas.getContext("webgpu") as unknown as GpuCtx | null; } catch { ctx = null; }
  if (!ctx?.configure) { probe.device.destroy(); return undefined; }

  let cur = probe, pipe: { getBindGroupLayout(i: number): unknown }, uBuf: GpuBuf, iBuf: GpuBuf, bg: unknown;
  let tex: GpuTex | null = null, sampler: unknown = null, texSize = 0, texVer = -1;
  let bundle: unknown | null = null, bundleCount = -1;
  let destroyed = false, lost = false;
  let canonicalBatch: CanvasGpuBatch | undefined;
  let canonicalCount = 0;
  const attrs: readonly [number, string][] = [[0, "float32x4"], [16, "unorm8x4"], [20, "unorm8x4"], [24, "float32x4"], [40, "float32x4"], [56, "unorm16x4"]];

  const setup = (p: GpuProbeOk, restoreDataBytes: number): boolean => {
    try {
      const dev = p.device;
      ctx!.configure({ device: dev, format: p.format, alphaMode: "premultiplied" });
      const mod = dev.createShaderModule({ code: WGSL });
      const blend = { color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" }, alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" } };
      pipe = dev.createRenderPipeline({
        layout: "auto",
        vertex: { module: mod, entryPoint: "vs", buffers: [{ arrayStride: IB, stepMode: "instance", attributes: attrs.map(([offset, format], shaderLocation) => ({ shaderLocation, offset, format })) }] },
        fragment: { module: mod, entryPoint: "fs", targets: [{ format: p.format, blend }] },
        primitive: { topology: "triangle-list" },
      });
      uBuf = dev.createBuffer({ size: 32, usage: 0x48 });
      iBuf = dev.createBuffer({ size: Math.max(256 * IB, restoreDataBytes), usage: 0x28 });
      const sz = resources.atlas?.size ?? 1;
      texSize = sz; texVer = -1;
      tex = dev.createTexture?.({ size: [sz, sz, 1], format: "rgba8unorm", usage: 0x16 }) ?? null;
      sampler = dev.createSampler?.({ magFilter: "linear", minFilter: "linear" }) ?? {};
      bg = dev.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: tex ? [{ binding: 0, resource: { buffer: uBuf } }, { binding: 1, resource: sampler }, { binding: 2, resource: tex.createView() }] : [{ binding: 0, resource: { buffer: uBuf } }],
      });
      cur = p; bundle = null; bundleCount = -1;
      if (restoreDataBytes > 0 && canonicalBatch !== undefined) dev.queue.writeBuffer(iBuf, 0, canonicalBatch.data.buffer, canonicalBatch.data.byteOffset, restoreDataBytes);
      void dev.lost?.then((info) => {
        if (destroyed || info.reason === "destroyed") return;
        lost = true;
        o.onLost?.({ kind: "webgpu", reason: info.message ?? info.reason ?? "device-lost" });
        void tryGpu(o).then((next) => {
          if (destroyed) { if (next.ok) next.device.destroy(); return; }
          if (!next.ok) return;
          uBuf.destroy(); iBuf.destroy(); tex?.destroy();
          if (!setup(next, canonicalCount * IB)) { next.device.destroy(); return; }
          lost = false;
          o.onRestored?.({ kind: "webgpu" });
        });
      });
      return true;
    } catch { return false; }
  };

  if (!setup(probe, 0)) { probe.device.destroy(); return undefined; }

  const syncAtlas = (dev: GpuDev): void => {
    const atlas = resources.atlas;
    if (!atlas || texverOk()) return;
    function texverOk() { return atlas!.size === texSize && atlas!.version === texVer; }
    if (atlas.size !== texSize && dev.createTexture) {
      tex?.destroy();
      texSize = atlas.size;
      tex = dev.createTexture({ size: [texSize, texSize, 1], format: "rgba8unorm", usage: 0x16 });
      bg = dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uBuf } }, { binding: 1, resource: sampler }, { binding: 2, resource: tex.createView() }] });
      bundle = null;
    }
    if (tex && typeof dev.queue.copyExternalImageToTexture === "function") {
      dev.queue.copyExternalImageToTexture({ source: atlas.source }, { texture: tex, premultipliedAlpha: true }, [atlas.size, atlas.size]);
    }
    texVer = atlas.version;
  };

  const u = new Float32Array(8), cc = resources.clearColor ?? ZERO;
  const clearValue = { r: cc[0] * cc[3], g: cc[1] * cc[3], b: cc[2] * cc[3], a: cc[3] };
  attempts.push({ kind: "webgpu", ok: true, reason: "selected" });

  return {
    info: { kind: "webgpu", adapter: probe.adapter, isFallbackAdapter: probe.isFallback, tileBasedGpu: probe.tileBased, attempts },
    supportsRetained: true,
    get lost() { return lost; },
    execute(plan, f) {
      if (destroyed || lost) return { drawn: 0, overlay: false };
      const dev = cur.device;
      syncAtlas(dev);
      if (plan.mode === "patch" && plan.patches !== undefined) {
        for (const patch of plan.patches) dev.queue.writeBuffer(iBuf, patch.slot * IB, patch.data.buffer, patch.data.byteOffset, IB);
      }
      setUniforms(u, f);
      dev.queue.writeBuffer(uBuf, 0, u.buffer, u.byteOffset, u.byteLength);
      if (plan.mode === "full") {
        const bytes = plan.totalCount * IB;
        if (bytes > iBuf.size) { iBuf.destroy(); iBuf = dev.createBuffer({ size: Math.max(bytes, iBuf.size * 2), usage: 0x28 }); bundle = null; }
        if (bytes > 0) dev.queue.writeBuffer(iBuf, 0, plan.batch.data.buffer, plan.batch.data.byteOffset, (bytes + 3) & ~3);
        if (bundleCount !== plan.totalCount) bundle = null;
      }
      const ce = dev.createCommandEncoder();
      const pass = ce.beginRenderPass({ colorAttachments: [{ view: ctx!.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue }] });
      if (plan.totalCount > 0) {
        if (!plan.overlay && typeof dev.createRenderBundleEncoder === "function" && typeof pass.executeBundles === "function") {
          if (bundle === null) {
            const rbe = dev.createRenderBundleEncoder({ colorFormats: [cur.format] });
            rbe.setPipeline(pipe); rbe.setBindGroup(0, bg); rbe.setVertexBuffer(0, iBuf); rbe.draw(6, plan.totalCount, 0, 0);
            bundle = rbe.finish(); bundleCount = plan.totalCount;
          }
          pass.executeBundles([bundle]);
        } else {
          pass.setPipeline(pipe); pass.setBindGroup(0, bg); pass.setVertexBuffer(0, iBuf); pass.draw(6, plan.totalCount, 0, 0);
        }
      }
      pass.end();
      dev.queue.submit([ce.finish()]);
      canonicalBatch = plan.batch;
      canonicalCount = plan.totalCount;
      return { drawn: plan.drawn, overlay: plan.overlay };
    },
    destroy() { if (!destroyed) { destroyed = true; bundle = null; tex?.destroy(); uBuf.destroy(); iBuf.destroy(); cur.device.destroy(); } },
  };
}
