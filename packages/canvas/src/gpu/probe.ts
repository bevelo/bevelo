import type { CanvasBackendAttempt, CanvasBackendInfo, CanvasBackendOptions } from "./types";
import { orderFor, SW_RE, TILE_VENDORS, type GpuAdp, type GpuProbeOk } from "./internal";

export async function tryGpu(o: CanvasBackendOptions): Promise<GpuProbeOk | { readonly ok: false; readonly reason: string }> {
  const nav = typeof navigator === "undefined" ? undefined : (navigator as unknown as { readonly gpu?: { requestAdapter(opts?: unknown): Promise<GpuAdp | null>; getPreferredCanvasFormat(): string } }).gpu;
  if (!nav?.requestAdapter || !nav.getPreferredCanvasFormat) return { ok: false, reason: "no-navigator-gpu" };
  let adp: GpuAdp | null;
  try { adp = await nav.requestAdapter({ powerPreference: o.powerPreference ?? "high-performance", ...(o.allowSoftwareAdapter === true ? {} : { forceFallbackAdapter: false }) }); }
  catch { return { ok: false, reason: "adapter-request-failed" }; }
  if (adp === null) return { ok: false, reason: "no-adapter" };
  const i = adp.info;
  const label = i ? [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(" ") || undefined : undefined;
  const isFallback = adp.isFallbackAdapter === true || i?.isFallbackAdapter === true || (label !== undefined && SW_RE.test(label));
  if (isFallback && o.allowSoftwareAdapter !== true) return { ok: false, reason: "software-adapter-rejected" };
  const maxBuf = adp.limits?.maxBufferSize;
  if (typeof maxBuf === "number" && maxBuf < (o.minBufferSize ?? 4 * 1024 * 1024)) return { ok: false, reason: "insufficient-limits" };
  const tileBased = typeof i?.vendor === "string" && TILE_VENDORS.has(i.vendor.toLowerCase());
  try {
    const dev = await adp.requestDevice(typeof maxBuf === "number" ? { requiredLimits: { maxBufferSize: maxBuf } } : undefined);
    return { ok: true, device: dev, adapter: label, isFallback, tileBased, format: nav.getPreferredCanvasFormat() };
  } catch { return { ok: false, reason: "device-request-failed" }; }
}

/** Probes runtime GPU capabilities without touching any live `<canvas>` element. */
export async function probeCanvasBackend(options: CanvasBackendOptions = {}): Promise<CanvasBackendInfo> {
  const order = orderFor(options.preferred), attempts: CanvasBackendAttempt[] = [];
  for (const kind of order) {
    if (kind === "webgpu") {
      const r = await tryGpu(options);
      if (r.ok) {
        r.device.destroy();
        attempts.push({ kind, ok: true, reason: "selected" });
        return { kind, adapter: r.adapter, isFallbackAdapter: r.isFallback, tileBasedGpu: r.tileBased, attempts };
      }
      attempts.push({ kind, ok: false, reason: r.reason });
    } else if (kind === "webgl2") {
      const ok = typeof WebGL2RenderingContext !== "undefined";
      attempts.push({ kind, ok, reason: ok ? "available" : "no-webgl2-global" });
      if (ok) return { kind, attempts };
    } else {
      attempts.push({ kind: "2d", ok: true, reason: "fallback" });
      return { kind: "2d", attempts };
    }
  }
  return { kind: order[0] ?? "2d", attempts };
}
