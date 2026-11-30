// Rotation: an authored angle, a handle to turn it, and the box the turned element paints in.
//
// The engine still knows only an axis-aligned `bounds`. A rotated element's `bounds` is the box its
// turned shape paints in, and only the host can compute it, because only the host knows the shape.
// So rotation is a host policy:
//
// - `field` names the element field that holds the angle, in radians, clockwise on screen.
// - `bounds(element, angle)` returns the painted box of the element turned to `angle` about its
//   centre. The rotate gesture writes the angle and that box's components together.
//
// A host's renderer reads the angle and turns its own drawing. Hit testing inside the turned shape
// is the host's `hitTest` session option; without one, the turned element is hit by its box.
//
// Resizing a turned element needs handles on the turned axes, which this cut does not have: an
// element whose angle is not zero shows the rotate handle and no corner handles.
//
// @experimental — first cut of rotation; may change in any minor release.

import type { Point, Rect } from "@ui-kit/core";
import type { CanvasElement } from "./types";
import type { TurnedFrame } from "./resize";

/** The host's rotation policy. */
export interface CanvasRotation<T extends CanvasElement> {
  /** The element field holding the angle in radians. */
  readonly field: string;
  /** The painted box of the element turned to `angle` about its centre. */
  bounds(element: T, angle: number): Rect;
  /** Whether an element can be turned. Defaults to every element; connectors and containers never are. */
  rotates?(element: T): boolean;
  /**
   * Other authored fields the host keeps with the angle, written in the same gesture: typically the
   * element's unturned size, which the turned box alone no longer determines. Called with the element
   * as the press found it.
   */
  fields?(element: T, angle: number): Readonly<Record<string, unknown>>;
  /**
   * The element's unturned frame: centre, width and height. With {@link CanvasRotation.resize}, a
   * turned element gets handles on its own axes.
   */
  frame?(element: T): TurnedFrame;
  /** The painted box and the authored fields of the element resized to `frame`, at its current angle. */
  resize?(element: T, frame: TurnedFrame): { readonly bounds: Rect; readonly fields: Readonly<Record<string, unknown>> };
}

/** Rotation as tools and overlays read it. */
export interface RotationView<T extends CanvasElement> {
  angleOf(element: T): number;
  /** The host's extra fields for an angle (see {@link CanvasRotation.fields}). */
  fieldsAt(element: T, angle: number): Readonly<Record<string, unknown>>;
  /** The unturned frame, when the host can resize a turned element; otherwise `undefined`. */
  frameOf(element: T): TurnedFrame | undefined;
  /** The box and fields for a resized frame (only when {@link RotationView.frameOf} answers). */
  resizeTo(element: T, frame: TurnedFrame): { readonly bounds: Rect; readonly fields: Readonly<Record<string, unknown>> };
  /** Whether the rotate handle is offered for this element. */
  canRotate(element: T): boolean;
  boundsAt(element: T, angle: number): Rect;
  readonly field: string;
}

/** How far above the top edge the rotate handle sits, in screen pixels. */
export const ROTATE_OFFSET_PX = 24;
/** The rotate handle's radius, in screen pixels. */
export const ROTATE_HANDLE_RADIUS_PX = 5;
/** The step a Shift-held rotation snaps to: 15 degrees. */
export const ROTATE_SNAP = Math.PI / 12;

/** The rotation view of a host policy. */
export function rotationView<T extends CanvasElement>(
  policy: CanvasRotation<T>,
  excluded: (element: T) => boolean = () => false,
): RotationView<T> {
  return {
    field: policy.field,
    canRotate: (element) => !excluded(element) && policy.rotates?.(element) !== false,
    angleOf(element) {
      const value = (element as unknown as Record<string, unknown>)[policy.field];
      return typeof value === "number" && Number.isFinite(value) ? value : 0;
    },
    boundsAt: (element, angle) => policy.bounds(element, angle),
    fieldsAt: (element, angle) => policy.fields?.(element, angle) ?? {},
    frameOf: (element) => (policy.frame !== undefined && policy.resize !== undefined ? policy.frame(element) : undefined),
    resizeTo: (element, frame) => {
      if (policy.resize === undefined) throw new Error("rotation: the host policy has no resize");
      return policy.resize(element, frame);
    },
  };
}

/** The world point of the rotate handle for a box, at a camera scale. */
export function rotateHandlePoint(bounds: Rect, scale: number): Point {
  return { x: bounds.x + bounds.width / 2, y: bounds.y - ROTATE_OFFSET_PX / scale };
}

/** An angle normalized to (-π, π], optionally snapped to {@link ROTATE_SNAP}. */
export function normalizeAngle(angle: number, snap = false): number {
  let value = snap ? Math.round(angle / ROTATE_SNAP) * ROTATE_SNAP : angle;
  value = Math.atan2(Math.sin(value), Math.cos(value));
  // Snapped multiples of the step should be exact, so 0 stays 0 and a host can test for it.
  if (snap) value = Math.round(value / ROTATE_SNAP) * ROTATE_SNAP;
  return Math.abs(value) < 1e-12 ? 0 : value;
}

/**
 * The axis-aligned box of a `width` × `height` rectangle centred on `centre` and turned by `angle`.
 * A helper for a host's `bounds` policy; stroke width and shadow are the host's to add.
 */
export function turnedBox(centre: Point, width: number, height: number, angle: number): Rect {
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  const w = width * cos + height * sin;
  const h = width * sin + height * cos;
  return { x: centre.x - w / 2, y: centre.y - h / 2, width: w, height: h };
}
