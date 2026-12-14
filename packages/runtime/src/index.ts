// Public surface of @bevelo/runtime. Everything a page needs once: a frame, a rect,
// a media query, a pointer, a scroll container, and the types that describe them.
// The root re-exports every subpath (`./geometry`, `./store`, `./equal`, `./events`, `./scroll`).
//
// Stability: each module states its own tag; `./scroll`, `./equal`, `./events`, and parts of `./geometry`
// are @experimental, the rest is @stable and follows semver.

export type {
  ActivationGate, ActivationOptions, ActivationResolver, ActivationRun, Beat, CancelReason,
  Environment, FrameJob, FrameLoop, FrameStats,
  JobKind, LayoutMove, ManualFrameLoop, MeasureOptions, Point, PointerSignal, PointerTracker,
  PointerTrackerOptions, Rect, RectCache, Scheduler, SignalBase, Size,
} from "./types";
export type { AutoscrollPolicy, Axis, ItemTrack } from "./pure/geometry";
export {
  autoscrollVelocity, axisSize, axisStart, center, clamp, clampPoint, defaultAutoscroll, distanceBetween,
  emptyTrack, expandRect, intersection, intersectionArea, pointInPolygon, rectContains, rectsOverlap,
  samePoint, sameRect, slotAt, trackFromRects, translateRect,
} from "./pure/geometry";
export type { ReadableStore, Store } from "./pure/store";
export { createStore, notifyEach, notifyListeners } from "./pure/store";
export { deepEqualPlain, shallowEqualArray, shallowEqualRecord } from "./pure/equal";
export { listen } from "./events";
export type { Scroller, TrackSource } from "./scroll";
export { canScroll, isScrolling, observeSize, onScroll, scrollerOf, scrollParents, startAutoscroll } from "./scroll";

export { createFrameLoop, createManualFrameLoop } from "./frame";
export {
  disposeDocumentRuntime, environmentOf, frameLoopOf, rectCacheOf,
} from "./document-runtime";
export { canMeasureLayout, createRectCache, getClientRect, getTransformAgnosticClientRect } from "./measure";
export { createEnvironment } from "./env";
export { createPointerTracker, raceActivation } from "./pointer";
export { createVelocityTracker } from "./velocity";
export type { DismissReason, LayerPhase } from "./layer";
export { ENDING_STYLE_ATTRIBUTE, STARTING_STYLE_ATTRIBUTE } from "./layer";
