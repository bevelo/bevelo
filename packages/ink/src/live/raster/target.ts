import { INK_BRUSHES } from "../../pure/brushes";
import type { InkErasure, InkSample, InkStroke, Rect } from "../../pure/types";
import type { InkStampWalker } from "../../pure/stamps";
import { createInstancePacker } from "../instances";
import { createCoverageState } from "./coverage";
import { maskParameters, planCover } from "./plans";
import type { InkRasterExecutor, InkRasterView } from "./commands";
import type { InkGpuRaster, InkGpuTarget } from "./types";

const viewOf = (view: { readonly x: number; readonly y: number; readonly scale: number; readonly width: number; readonly height: number }): InkRasterView => ({
  x: view.x,
  y: view.y,
  scale: view.scale,
  width: view.width,
  height: view.height,
});

/**
 * The backend-neutral raster pipe for one coverage target. It owns the coverage/provisional state
 * machine, walkers' instance packing and brush-to-command translation, so WebGPU and WebGL2 execute
 * the same instructions instead of maintaining parallel raster logic.
 */
export function createInkRasterTarget(executor: InkRasterExecutor, maxSide: number): InkGpuTarget {
  const state = createCoverageState(maxSide);
  const pack = createInstancePacker();
  return {
    begin(area: Rect, scale: number): number {
      const begun = state.begin(area, scale);
      return executor.begin(viewOf(state.view), state.capacityW, state.capacityH) ? begun.scale : 0;
    },
    cover(stroke: Pick<InkStroke, "brush" | "nibAngle" | "size">, samples: readonly InkSample[], from: number, to: number, walker: InkStampWalker | undefined, provisional = false, terminal = true): void {
      if (provisional && state.startProvisional()) executor.copyCoverage(viewOf(state.view));
      const plan = planCover(stroke, samples, from, to, walker, pack, terminal);
      const view = viewOf(state.view);
      if (plan.kind === "stamped") {
        const brush = INK_BRUSHES[stroke.brush];
        executor.stamp({ view, instances: plan.primary.instances, layer: plan.primary.layer, mask: maskParameters(plan.primary.layer, brush, stroke.size), provisional });
        if (plan.secondary !== undefined) {
          executor.stamp({ view, instances: plan.secondary.instances, layer: plan.secondary.layer, mask: maskParameters(plan.secondary.layer, brush, stroke.size), provisional });
        }
        return;
      }
      if (plan.kind === "sweep") executor.sweep({ view, instances: plan.segments, rotation: plan.rotation, aspect: plan.aspect, operation: "cover", provisional });
    },
    erase(erasures: readonly InkErasure[]): void {
      const segments = pack.erasures(erasures);
      if (segments.count === 0) return;
      executor.sweep({ view: viewOf(state.view), instances: segments, rotation: 0, aspect: 1, operation: "erase", provisional: false });
    },
    finish(stroke: Pick<InkStroke, "brush" | "color">): InkGpuRaster {
      return executor.finish({
        view: viewOf(state.view),
        capacityW: state.capacityW,
        capacityH: state.capacityH,
        source: state.finishSource(),
        brush: INK_BRUSHES[stroke.brush],
        color: stroke.color,
      });
    },
    dispose(): void {
      executor.dispose();
    },
  };
}
