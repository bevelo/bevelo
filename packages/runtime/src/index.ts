// Public surface of @bevelo/runtime. Everything a page needs once — a frame, a rect,
// a media query, a pointer, a scroll container — and the types that describe them.
// The root re-exports every subpath (`./geometry`, `./store`, `./scroll`).
//
// Stability: each module states its own tag; `./scroll` and parts of `./geometry`
// are @experimental, the rest is @stable and follows semver.

export type {
  ActivationConstraints, ActivationOptions, ActivationResolver, Beat, CancelReason,
  Environment, FrameJob, FrameLoop, FrameStats,
  JobKind, LayoutMove, ManualFrameLoop, MeasureOptions, Point, PointerSignal, PointerTracker,
  PointerTrackerOptions, Rect, RectCache, Scheduler, SignalBase, Size,
} from "./types";
export type { AutoscrollPolicy, Axis, ItemTrack } from "./pure/geometry";
export {
  autoscrollVelocity, axisSize, axisStart, center, clampPoint, defaultAutoscroll, distanceBetween,
  emptyTrack, expandRect, intersection, intersectionArea, rectContains, slotAt, trackFromRects,
  translateRect,
} from "./pure/geometry";
export type { ReadableStore, Store } from "./pure/store";
export { createStore } from "./pure/store";
export type { Scroller, TrackSource } from "./scroll";
export { observeSize, scrollerOf, scrollParents, startAutoscroll } from "./scroll";
export type { DocumentRuntime } from "./document-runtime";

export { createFrameLoop, createManualFrameLoop } from "./frame";
export {
  disposeDocumentRuntime, environmentOf, frameLoopOf, getDocumentRuntime, rectCacheOf,
} from "./document-runtime";
export { canMeasureLayout, createRectCache, getClientRect, getTransformAgnosticClientRect } from "./measure";
export { createEnvironment } from "./env";
export { createPointerTracker } from "./pointer";
export type { DismissReason, LayerPhase } from "./layer";
export { ENDING_STYLE_ATTRIBUTE, STARTING_STYLE_ATTRIBUTE } from "./layer";
