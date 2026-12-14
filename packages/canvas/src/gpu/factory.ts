import type { CanvasElement } from "../types";
import type { CanvasBackendAttempt, CanvasBackendOptions, CanvasGpuEncoder, CanvasRenderBackend, CanvasRenderFrame } from "./types";
import type { CanvasBackendDevice, CanvasDeviceResources } from "./device";
import { createCanvasScenePipe } from "./scene";
import { orderFor } from "./internal";
import { tryGpu } from "./probe";
import { initWebGpu } from "./webgpu";
import { initWebGl2 } from "./webgl2";
import { init2d } from "./canvas2d";

const facade = <T extends CanvasElement>(device: CanvasBackendDevice<T>, pipe: ReturnType<typeof createCanvasScenePipe<T>>): CanvasRenderBackend<T> => ({
  info: device.info,
  supportsRetained: device.supportsRetained,
  get lost() { return device.lost; },
  render(frame: CanvasRenderFrame<T>) {
    const plan = pipe.prepare(frame);
    if (plan.mode === "needsFull") return { drawn: 0, overlay: false, needsFull: true };
    return device.execute(plan, frame);
  },
  destroy() { device.destroy(); },
});

/** Creates a rendering backend with autonomous capability probing (`webgpu` -> `webgl2` -> `2d`). */
export async function createCanvasBackend<T extends CanvasElement>(
  canvas: HTMLCanvasElement,
  encoder: CanvasGpuEncoder<T>,
  options: CanvasBackendOptions = {},
): Promise<CanvasRenderBackend<T>> {
  const order = orderFor(options.preferred), attempts: CanvasBackendAttempt[] = [];
  const resources: CanvasDeviceResources = { atlas: encoder.atlas, clearColor: encoder.clearColor };
  const pipe = createCanvasScenePipe(encoder);
  for (const kind of order) {
    if (kind === "webgpu") {
      const p = await tryGpu(options);
      if (p.ok) {
        const device = initWebGpu(canvas, resources, p, attempts, options);
        if (device !== undefined) return facade(device, pipe);
        attempts.push({ kind, ok: false, reason: "context-or-pipeline-failed" });
      } else attempts.push({ kind, ok: false, reason: p.reason });
    } else if (kind === "webgl2") {
      const device = initWebGl2(canvas, resources, attempts, options);
      if (device !== undefined) return facade(device, pipe);
      attempts.push({ kind, ok: false, reason: "context-or-shader-failed" });
    } else {
      const device = init2d(canvas, resources, attempts);
      if (device !== undefined) return facade(device, pipe);
      attempts.push({ kind: "2d", ok: false, reason: "context-unavailable" });
    }
  }
  const summary = attempts.map((a) => `${a.kind}:${a.reason}`).join(", ");
  const head = order.length === 1 ? `${order[0]} unavailable` : "no rendering backend available";
  throw new Error(`createCanvasBackend: ${head} (${summary})`);
}
