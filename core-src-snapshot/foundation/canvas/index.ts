// The canvas foundation's public surface: the size a surface is drawn at, the
// camera over it, the hit test under a pointer, the rectangles to repaint, and
// the one file that touches the element.
//
// One module per question, so a component imports the answer it needs and each
// test stays about one decision. Nothing in core imports this file, so a host
// that only wants the size model does not pay for the camera or the adapter.
//
// The camera reuses direct-manipulation's `Point`, `Size` and `Rect`: a fourth
// spelling of the same rectangle across foundation domains is the drift this
// layer exists to prevent, and the reference kit's four spellings are what that
// comment in `direct-manipulation/geometry` was written about.

export {
  backingChanged,
  canvasSizing,
  isPaintable,
  MAX_BACKING_SIDE,
  sameSizing,
  usableDpr,
} from "./size";
export type { CanvasSizing, CanvasSizingOptions } from "./size";

export {
  backingRectToCss,
  backingToCss,
  backingToWorld,
  cameraMatrix,
  clampScale,
  cssRectToBacking,
  cssToBacking,
  FIT_DEFAULTS,
  fitToBounds,
  IDENTITY_CAMERA,
  panBy,
  screenRectToWorld,
  screenToWorld,
  visibleWorldRect,
  worldRectToScreen,
  worldToBacking,
  worldToScreen,
  zoomAt,
} from "./viewport";
export type { Camera, FitOptions } from "./viewport";

export { containsPoint, hitTest, hitTestAll, hitTestScreen } from "./hit";
export type { HitTarget } from "./hit";

export {
  DEFAULT_DIRTY_RECTS,
  dirtyBatch,
  dirtyRects,
  intersectRects,
  isDirty,
  markDirty,
  markEverythingDirty,
  outwardRect,
  unionRect,
} from "./dirty";
export type { DirtyBatch, DirtyOptions } from "./dirty";

export {
  applyCanvasSizing,
  bindCanvasResize,
  readCanvasCssSize,
  readDevicePixelRatio,
  syncCanvasSizing,
} from "./dom";
export type { CanvasSync } from "./dom";

export {
  cullRect,
  DEFAULT_GESTURE_CONFIG,
  isZoomWheel,
  panCamera,
  pressPans,
  reduceKey,
  reducePinch,
  reduceWheel,
  wheelPan,
  wheelZoomScale,
  zoomPercent,
  zoomToCapped,
} from "./gesture";
export type {
  CameraChange,
  CameraReason,
  GestureConfig,
  KeyInput,
  PanMode,
  PinchState,
  SurfaceSize,
  WheelInput,
} from "./gesture";
