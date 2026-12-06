// The surface maths the engine is built on: the size a surface is drawn at, the
// camera over it, the hit test under a pointer, the rectangles to repaint, and
// the one file that touches the element.
//
// One module per question, so each test stays about one decision.
//
// `Point`, `Size` and `Rect` are @bevelo/runtime's, so the engine shares one
// spelling of a rectangle with the rest of the kit without depending on core.

export type { Point, Rect, Size } from "@bevelo/runtime";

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
  clampCameraToBounds,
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
export type { Camera, ClampCameraOptions, FitOptions } from "./viewport";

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
  fixedViewportGestureConfig,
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
  PinchReading,
  SurfaceSize,
  WheelInput,
} from "./gesture";
