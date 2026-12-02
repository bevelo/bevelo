// Public surface of @bevelo/runtime. Everything a page needs once — a frame, a rect,
// a media query, a pointer — and the types that describe them.
//
// Stability: every module in this package is @stable and follows semver.

export type {
  ActivationConstraints, ActivationOptions, ActivationResolver, Beat, CancelReason,
  Environment, FrameJob, FrameLoop, FrameStats,
  JobKind, ManualFrameLoop, MeasureOptions, Point, PointerSignal, PointerTracker,
  PointerTrackerOptions, Rect, RectCache, Scheduler, SignalBase, Size,
} from "./types";
export type { DocumentRuntime } from "./document-runtime";

export { createFrameLoop, createManualFrameLoop } from "./frame";
export { getDocumentRuntime } from "./document-runtime";
export { canMeasureLayout, createRectCache, getClientRect, getTransformAgnosticClientRect } from "./measure";
export { createEnvironment } from "./env";
export { createPointerTracker } from "./pointer";
export type { DismissReason, LayerPhase } from "./layer";
export { ENDING_STYLE_ATTRIBUTE, STARTING_STYLE_ATTRIBUTE } from "./layer";
