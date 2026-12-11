// Which resize handles a selection has, and where they are. The overlay draws exactly these, and the
// select tool hit-tests exactly these, so the handle a person sees is the handle they can press.
//
// - One unlocked, unturned element that is not a group: eight handles on its box.
// - One turned element, when the host can resize turned elements: eight handles on its own axes.
// - Several elements, or one group: eight handles on the union of their boxes; the members scale.
// - Anything else (a locked element, a connector, a turned element the host cannot resize): no handles.
//
// A lone element whose traits name `handles` offers exactly those, on a side of any length: a short
// text box still widens from its sides.
//
// Edge-midpoint handles appear only on a side at least EDGE_HANDLE_MIN_PX long on screen. On a
// shorter side they would sit on top of the corners and cover the element, so a press meant to
// drag it would resize it instead.
//
// @experimental — may change in any minor release.

import type { Point, Rect } from "./surface";
import { unionBoxes } from "./geometry";
import { handlePoint, RESIZE_HANDLES, turnedHandlePoint } from "./resize";
import type { ResizeHandle, TurnedFrame } from "./resize";
import type { ToolView } from "./tool";
import type { CanvasElement } from "./types";

/** The shortest side, in screen pixels, that shows edge-midpoint handles. */
export const EDGE_HANDLE_MIN_PX = 48;

/** The handle set of the current selection. */
export type HandleTarget<T extends CanvasElement> =
  | { readonly kind: "box"; readonly element: T; readonly box: Rect; readonly handles?: readonly ResizeHandle[] | undefined }
  | {
      readonly kind: "turned";
      readonly element: T;
      readonly frame: TurnedFrame;
      readonly angle: number;
      readonly handles?: readonly ResizeHandle[] | undefined;
    }
  | { readonly kind: "selection"; readonly roots: readonly T[]; readonly box: Rect };

/** The handle target of the view's selection, or `undefined` when it has no handles. */
export function handleTarget<T extends CanvasElement>(view: ToolView<T>): HandleTarget<T> | undefined {
  const elements = view.selection
    .ids()
    .map((id) => view.document.get(id))
    .filter((element): element is T => element !== undefined);
  if (elements.length === 0) return undefined;
  if (elements.length === 1) {
    const only = elements[0]!;
    const traits = view.traits(only);
    if (traits.locked || traits.resizable === false) return undefined;
    if (traits.container !== "group") {
      const angle = view.rotation?.angleOf(only) ?? 0;
      if (angle === 0) return { kind: "box", element: only, box: only.bounds, handles: traits.handles };
      const frame = view.rotation?.frameOf(only);
      return frame === undefined ? undefined : { kind: "turned", element: only, frame, angle, handles: traits.handles };
    }
  }
  const roots = elements.filter((element) => {
    const traits = view.traits(element);
    return !traits.locked && traits.resizable !== false;
  });
  const box = unionBoxes(roots.map((element) => element.bounds));
  return box === undefined ? undefined : { kind: "selection", roots, box };
}

/** The world points of a target's handles, in hit-test order. */
export function handlePoints<T extends CanvasElement>(target: HandleTarget<T>, scale: number): ReadonlyArray<readonly [ResizeHandle, Point]> {
  const width = (target.kind === "turned" ? target.frame.width : target.box.width) * scale;
  const height = (target.kind === "turned" ? target.frame.height : target.box.height) * scale;
  const offered = target.kind === "selection" ? undefined : target.handles;
  return RESIZE_HANDLES.filter((handle) => {
    if (offered !== undefined) return offered.includes(handle);
    if (handle === "n" || handle === "s") return width >= EDGE_HANDLE_MIN_PX;
    if (handle === "e" || handle === "w") return height >= EDGE_HANDLE_MIN_PX;
    return true;
  }).map((handle) => [
    handle,
    target.kind === "turned" ? turnedHandlePoint(target.frame, target.angle, handle) : handlePoint(target.box, handle),
  ]);
}

/** The handle within `radius` of `point`, closest first, or `undefined`. */
export function handleUnder<T extends CanvasElement>(
  target: HandleTarget<T>,
  point: Point,
  radius: number,
  scale: number,
): ResizeHandle | undefined {
  let best: ResizeHandle | undefined;
  let distance = radius;
  for (const [handle, at] of handlePoints(target, scale)) {
    const d = Math.hypot(point.x - at.x, point.y - at.y);
    if (d <= distance && (best === undefined || d < distance)) {
      best = handle;
      distance = d;
    }
  }
  return best;
}
