// The placement props an anchored panel accepts on Vue, and their resolution
// into the primitive's `placement`/`offset`/`padding`/`boundary` options.
//
// Internal: not exported from any public subpath.

import { computed } from "vue";
import type { ComputedRef, PropType } from "vue";
import { resolvePlacement } from "@bevelo/core";
import type { Alignment, LogicalSide, Placement, PopupPlacement, PositionOffset, Rect, Side } from "@bevelo/core";

type ResolvedPlacement = ReturnType<typeof resolvePlacement>;

/** `placement` wins; otherwise `side` and `align` compose one. */
export const placementProps = {
  placement: { type: String as PropType<PopupPlacement>, required: false },
  side: { type: String as PropType<Side | LogicalSide>, required: false },
  align: { type: String as PropType<Alignment>, required: false },
  offset: { type: [Number, Function] as PropType<PositionOffset>, required: false },
  alignOffset: { type: [Number, Function] as PropType<PositionOffset>, required: false },
  padding: { type: Number, required: false },
  boundary: { type: Function as PropType<() => Rect | undefined>, required: false },
} as const;

interface PlacementValues {
  readonly placement?: PopupPlacement | undefined;
  readonly side?: Side | LogicalSide | undefined;
  readonly align?: Alignment | undefined;
  readonly offset?: PositionOffset | undefined;
  readonly alignOffset?: PositionOffset | undefined;
  readonly padding?: number | undefined;
  readonly boundary?: (() => Rect | undefined) | undefined;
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
      alignOffset: props.alignOffset,
      padding: props.padding,
      boundary: props.boundary,
      defaultPlacement,
      defaultOffset,
    }),
  );
}
