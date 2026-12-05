// Framework-neutral DOM bindings for primitives: layers, dismissal, focus,
// presence, portals and scroll effects. This package owns the single layer
// stack; adapters must not maintain a second one.
//
// This is the kit's DOM layer, not a general-purpose DOM library. Component
// helpers such as ratingStarFractionForPress or resizableSpace are exported
// because core and the framework adapters import them; their shape follows those
// components, not a standalone contract.
//
// @experimental — the shape may change in any minor release.

export * from "./platform";
export * from "./foundation/platform/index";
export { createScrollAreaChannel } from "./scroll-area";
export type { ScrollAreaDomAxis, ScrollAreaDomElements } from "./scroll-area";
export { createWaterfallChannel } from "./waterfall";
export { directionOfElement, directionOfKeyEvent } from "./direction";
export { ratingStarFractionForPress, ratingStarIndexForInput } from "./rating";
export { carouselCaptureRegion, carouselReleaseRegion, carouselViewportExtent } from "./carousel";
export {
  imageCropperAnchor,
  imageCropperCaptureViewport,
  imageCropperReleaseViewport,
  imageCropperViewportPoint,
  imageCropperViewportSize,
} from "./image-cropper";
export { startPadSession } from "./pad";
export type { PadPhase, PadPoint } from "./pad";
export { startDragSession } from "./drag-track";
export type { DragTravel } from "./drag-track";
export {
  refreshResizableCursor,
  registerResizableHandle,
  releaseResizableHandle,
  resizableCursor,
  resizableSpace,
  trackResizableDrag,
} from "./resizable";
export type { ResizableDomDirection, ResizableDragSample, ResizableHandleTarget } from "./resizable";
export { createRovingFocus, fieldKeepsCaretKey, placeFieldCaret } from "./roving";
export { createTimelinePositions } from "./timeline";
export type { TimelinePositions, TimelinePositionsOptions } from "./timeline";
export { createWaterfallChartRoving } from "./waterfall-chart-roving";
export type { WaterfallChartRoving } from "./waterfall-chart-roving";
export type { RovingFocus, RovingFocusOptions, RovingOrientation } from "./roving";

export type ChangeSource =
  | "mouse"
  | "touch"
  | "pen"
  | "keyboard"
  | "virtual"
  | "programmatic"
  | "agent";

/** How a change came about, for a callback's source field. */
export function resolveSource(event: Event | undefined): ChangeSource {
  if (event === undefined) return "programmatic";
  const type = event.type;
  if (type.startsWith("key")) return "keyboard";
  if (type.startsWith("touch")) return "touch";
  if ("pointerType" in event) {
    const pointer = (event as PointerEvent).pointerType;
    if (pointer === "pen") return "pen";
    if (pointer === "touch") return "touch";
    return "mouse";
  }
  if (type.startsWith("pointer") || type === "click" || type === "dblclick" || type.startsWith("mouse")) {
    return "mouse";
  }
  return "virtual";
}
export { inputMovementStaysWithin, inputTargetWithin, tablePressBelongsToRow, treeGridPressBelongsToRow } from "./event-target";
