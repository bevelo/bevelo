import { INK_BRUSHES, type InkBrush, type InkStampLayer } from "../../pure/brushes";
import type { InkStampWalker } from "../../pure/stamps";
import type { InkSample, InkStroke } from "../../pure/types";
import { nibFrame, type InkInstancePacker, type InkInstances } from "../instances";

export const normalisedWeight = (brush: InkBrush, size: number): number => {
  const first = brush.sizes[0] ?? size;
  const last = brush.sizes.at(-1) ?? first;
  return Math.max(-1, Math.min(1, -1 + 2 * (size - first) / Math.max(1e-9, last - first)));
};

/** Mask uniforms as depth, world scale, movement and enabled. */
export function maskParameters(layer: InkStampLayer, brush: InkBrush, size: number): readonly [number, number, number, number] {
  return layer.mask === undefined
    ? [0, 1, 0, 0]
    : [layer.mask.depth, layer.mask.scale * normalisedWeight(brush, size) + layer.mask.scaleConstant, layer.mask.movement, 1];
}

export interface InkStampDraw {
  readonly instances: InkInstances;
  readonly layer: InkStampLayer;
}

/** Backend-neutral coverage work for one `cover` call. */
export type InkCoverPlan =
  | { readonly kind: "none" }
  | { readonly kind: "stamped"; readonly primary: InkStampDraw; readonly secondary?: InkStampDraw }
  | { readonly kind: "sweep"; readonly segments: InkInstances; readonly rotation: number; readonly aspect: number };

/**
 * Turns stroke samples into the commands both GPU backends execute. The walker and instance packer
 * run here once per backend call, so WebGPU and WebGL2 cannot drift in brush selection, secondary
 * particle ordering, or swept-nib framing.
 */
export function planCover(
  stroke: Pick<InkStroke, "brush" | "nibAngle" | "size">,
  samples: readonly InkSample[],
  from: number,
  to: number,
  walker: InkStampWalker | undefined,
  pack: InkInstancePacker,
  terminal: boolean,
): InkCoverPlan {
  const brush = INK_BRUSHES[stroke.brush];
  const end = Math.min(to, samples.length);
  const paint = brush.paint;
  if (paint.kind === "stamped" && walker !== undefined) {
    const passes = pack.stamps(samples, end, walker, terminal);
    return {
      kind: "stamped",
      primary: { instances: passes.primary, layer: paint },
      ...(passes.secondary !== undefined && paint.secondary !== undefined ? { secondary: { instances: passes.secondary, layer: paint.secondary } } : {}),
    };
  }
  const segments = pack.segments(samples, from, end);
  if (segments.count === 0) return { kind: "none" };
  const { rotation, aspect } = nibFrame(brush, stroke);
  return { kind: "sweep", segments, rotation, aspect };
}
