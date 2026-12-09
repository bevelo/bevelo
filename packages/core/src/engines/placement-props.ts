// The side/align vocabulary the popups ship on.
//
// `placement` is the engine's own name — "bottom-start" carries both answers.
// The wrappers also accept it split as `side` and `align`, because that is the
// shape the popup props take on a trigger-content composition: `side="right"`
// asks for an edge, `align="start"` asks for the end it grows from. This module
// owns the fold so every wrapper maps them the same way and a host can pass
// either form; `placement` wins when both are present.
//
// Internal module: not a public subpath.

import type { Placement, LogicalSide, PopupPlacement, PositionOffset, Side, Alignment, Rect } from "./positioning";

export type { Placement, LogicalSide, PopupPlacement, PositionOffset, Side, Alignment, Rect };

/**
 * Props every floating wrapper accepts for positioning. `side` and `align`
 * compose into `placement`; `offset` and `alignOffset` are the two offsets;
 * `padding` is the boundary inset; `boundary` replaces the viewport as the rect
 * the popup must fit inside.
 */
export interface PopupPlacementProps {
  /** The preferred side. Combined with `align` into `placement`. */
  readonly side?: Side | LogicalSide | undefined;
  /** The aligned edge of the anchor: "start", "center" or "end". */
  readonly align?: Alignment | undefined;
  /** Gap from the anchor along the chosen side. */
  readonly offset?: PositionOffset | undefined;
  /** Shift along the anchor, inward from the aligned edge. */
  readonly alignOffset?: PositionOffset | undefined;
  /** Distance kept from the collision boundary's edges. */
  readonly padding?: number | undefined;
  /** The rectangle the popup must stay inside. Defaults to the viewport. */
  readonly boundary?: (() => Rect | undefined) | undefined;
}

/** What a wrapper hands `positionElement` once its props are folded. */
export interface ResolvedPlacement {
  readonly placement: PopupPlacement;
  readonly offset: PositionOffset | undefined;
  readonly alignOffset: PositionOffset | undefined;
  readonly padding: number | undefined;
  readonly boundary: (() => Rect | undefined) | undefined;
}

/**
 * Folds `side`/`align` into `placement`, preferring the explicit `placement`
 * when a wrapper already accepts both forms. `alignment` values inside a
 * `placement` ("start"/"end") and `align` follow the same join.
 */
export function resolvePlacement(props: {
  readonly placement?: PopupPlacement | undefined;
  readonly side?: Side | LogicalSide | undefined;
  readonly align?: Alignment | undefined;
  readonly offset?: PositionOffset | undefined;
  readonly alignOffset?: PositionOffset | undefined;
  readonly padding?: number | undefined;
  readonly boundary?: (() => Rect | undefined) | undefined;
  readonly defaultPlacement: Placement;
  readonly defaultOffset?: number | undefined;
}): ResolvedPlacement {
  // `align` fills the alignment a side left at "center"; an explicit
  // `placement` already carries both answers and wins outright.
  const side = props.side;
  const align = props.align;
  let placement = props.placement;
  if (placement === undefined) {
    if (side !== undefined || align !== undefined) {
      const chosenSide = side ?? "bottom";
      const chosenAlign = align ?? "center";
      placement = (chosenAlign === "center" ? chosenSide : `${chosenSide}-${chosenAlign}`) as PopupPlacement;
    } else {
      placement = props.defaultPlacement;
    }
  }
  return {
    placement,
    offset: props.offset ?? props.defaultOffset,
    alignOffset: props.alignOffset,
    padding: props.padding,
    boundary: props.boundary,
  };
}
