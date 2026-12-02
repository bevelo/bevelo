// The placement props an anchored panel accepts on Vue, and their resolution
// into the primitive's `placement`/`offset`/`padding`/`boundary` options.

import { computed } from "vue";
import type { ComputedRef, PropType } from "vue";
import { resolvePlacement } from "@bevelo/core";
import type { Alignment, Placement, Rect, Side } from "@bevelo/core";

type ResolvedPlacement = ReturnType<typeof resolvePlacement>;

/** `placement` wins; otherwise `side` and `align` compose one. */
export const placementProps = {
  placement: { type: String as PropType<Placement>, required: false },
  side: { type: String as PropType<Side>, required: false },
  align: { type: String as PropType<Alignment>, required: false },
  offset: { type: Number, required: false },
  sideOffset: { type: Number, required: false },
  alignOffset: { type: Number, required: false },
  padding: { type: Number, required: false },
  collisionPadding: { type: Number, required: false },
  boundary: { type: Function as PropType<() => Rect | undefined>, required: false },
  collisionBoundary: { type: Function as PropType<() => Rect | undefined>, required: false },
} as const;

interface PlacementValues {
  readonly placement?: Placement | undefined;
  readonly side?: Side | undefined;
  readonly align?: Alignment | undefined;
  readonly offset?: number | undefined;
  readonly sideOffset?: number | undefined;
  readonly alignOffset?: number | undefined;
  readonly padding?: number | undefined;
  readonly collisionPadding?: number | undefined;
  readonly boundary?: (() => Rect | undefined) | undefined;
  readonly collisionBoundary?: (() => Rect | undefined) | undefined;
}

/** The resolved placement, recomputed when any placement prop changes. */
export function usePlacement(
  props: PlacementValues,
  defaultPlacement: Placement,
  defaultOffset?: number,
): ComputedRef<ResolvedPlacement> {
  return computed(() =>
    resolvePlacement({
      placement: props.placement,
      side: props.side,
      align: props.align,
      offset: props.offset,
      sideOffset: props.sideOffset,
      alignOffset: props.alignOffset,
      padding: props.padding,
      collisionPadding: props.collisionPadding,
      boundary: props.boundary,
      collisionBoundary: props.collisionBoundary,
      defaultPlacement,
      defaultOffset,
    }),
  );
}
