// The pure logic of the `image-cropper` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import type {
  CancelReason,
  DragEvent as DndDragEvent,
} from "@ui-kit/dnd";
import type { CropRect, Offset, Size } from "../foundation/image";

// An image cropper: a viewport showing part of an image, a draggable image
// underneath, and a crop rectangle that reports where the crop lands.
//
// Two layers, deliberately separated, exactly like the slider:
//
//   the maths   zoom and offsets -> the crop rectangle, and the clamp that keeps
//               the image covering the viewport (no DOM, no state)
//   the machine idle | pending | dragging, with zoom and offsets in its context
//
// The gesture comes from @ui-kit/dnd's pointer sensor: a press is pending until
// the pointer travels, and only then does it become a drag. That is what lets a
// click on the viewport still be a click, and it is the same sensor the sortable
// list uses, so one gesture contract serves both.
//
// The image is assumed to cover the viewport at zoom 1 (a stylesheet does that
// with object-fit: cover), so the overflow at zoom Z is viewport * (Z - 1) and
// the offsets can only move by half of it. That is the clamp: panning can never
// reveal the empty page behind the photograph.
//
// @stable — follows semver.


// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

// The geometry lives in the foundation (../foundation/image), where a host can
// compute a crop without a cropper. The names this component already published
// stay importable from here; CropChange is this component's report shape, not
// geometry.
export { clampOffset, clampZoom, computeCrop, maxOffset } from "../foundation/image";
export type { CropRect, Offset } from "../foundation/image";

/** The viewport the cropper measures. The foundation calls this a Size. */
export type ViewportSize = Size;

export interface CropChange {
  readonly zoom: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly crop: CropRect;
}

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

export type ImageCropperStates = "idle" | "pending" | "dragging";

export interface ImageCropperEvents {
  start: { readonly id: string; readonly atTime: number };
  activate: undefined;
  /** Absolute values, already clamped against the measured viewport. */
  set: { readonly zoom?: number | undefined; readonly offsetX?: number | undefined; readonly offsetY?: number | undefined };
  end: undefined;
  cancel: { readonly reason: CancelReason };
  /** The host's controlled props arriving; undefined leaves a value alone. */
  sync: { readonly zoom?: number | undefined; readonly offsetX?: number | undefined; readonly offsetY?: number | undefined };
}

export interface ImageCropperContext {
  readonly zoom: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

/** How much one zoom press moves the scale. */
const ZOOM_STEP = 0.25;
/** One Shift press moves four steps, which crosses a 1x-4x range in a few keys. */
const ZOOM_LARGE_STEP = ZOOM_STEP * 4;

