// The side/align vocabulary the popups ship on.
//
// `placement` is the engine's own name — "bottom-start" carries both answers.
// The wrappers also accept it split as `side` and `align`, because that is the
// shape the popup props take on a trigger-content composition: `side="right"`
// asks for an edge, `align="start"` asks for the end it grows from. This module
// owns the fold so every wrapper maps them the same way and a host can pass
// either form; `placement` wins when both are present.
//
// @stable — follows semver.

import type { Placement, Side, Alignment, Rect } from "./positioning";
import { joinPlacement } from "../foundation/popups/axis";

export type { Placement, Side, Alignment, Rect };

/**
 * Props every floating wrapper accepts for positioning. `side` and `align`
 * compose into `placement`; `sideOffset` and `alignOffset` are the two offsets;
 * `collisionPadding` is the boundary inset; `collisionBoundary` replaces the
 * viewport as the rect the popup must fit inside.
 */
export interface PopupPlacementProps {
  /** The preferred side. Combined with `align` into `placement`. */
  readonly side?: Side | undefined;
  /** The aligned edge of the anchor: "start", "center" or "end". */
  readonly align?: Alignment | undefined;
  /** Gap from the anchor along the chosen side. */
  readonly sideOffset?: number | undefined;
  /** Shift along the anchor, inward from the aligned edge. */
  readonly alignOffset?: number | undefined;
  /** Distance kept from the collision boundary's edges. */
  readonly collisionPadding?: number | undefined;
  /** The rectangle the popup must stay inside. Defaults to the viewport. */
  readonly collisionBoundary?: (() => Rect | undefined) | undefined;
}

/** What a wrapper hands `positionElement` once its props are folded. */
export interface ResolvedPlacement {
  readonly placement: Placement;
  readonly offset: number | undefined;
  readonly alignOffset: number | undefined;
  readonly padding: number | undefined;
  readonly boundary: (() => Rect | undefined) | undefined;
}

/**
 * Folds `side`/`align` into `placement`, preferring the explicit `placement`
 * when a wrapper already accepts both forms. `alignment` values inside a
 * `placement` ("start"/"end") and `align` follow the same join.
 */
export function resolvePlacement(props: {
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
      placement = joinPlacement(side ?? "bottom", align ?? "center");
    } else {
      placement = props.defaultPlacement;
    }
  }
  return {
    placement,
    offset: props.offset ?? props.sideOffset ?? props.defaultOffset,
    alignOffset: props.alignOffset,
    padding: props.padding ?? props.collisionPadding,
    boundary: props.boundary ?? props.collisionBoundary,
  };
}
