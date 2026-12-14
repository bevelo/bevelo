// Public surface of @bevelo/ink.
//
// Pure (no DOM, no clock, no randomness): the brushes, the stroke builder, stamps, geometry, the
// spatial index, document edits, and fill and selection regions. Live: textures, raster planning,
// the Canvas2D, WebGL2 and WebGPU painters, the cached renderer, live strokes and pointer input.
//
// @experimental — may change in any minor release.

export type { BrushId, InkErasure, InkFill, InkInput, InkMatrix, InkRuler, InkSample, InkStroke, Point, Rect } from "./pure/types";
export type { InkBrush, InkBrushPaint, InkGrain, InkNib, InkStampTexture } from "./pure/brushes";
export type { InkBezierResponse, InkPiecewiseResponse, InkResponse, InkResponseChannel, InkResponseState } from "./pure/responses";
export { INK_BRUSHES, INK_BRUSH_ORDER, isBrushId } from "./pure/brushes";
export type { InkStrokeBuilder, InkStrokeBuilderOptions } from "./pure/stroke";
export { buildSamples, createStrokeBuilder } from "./pure/stroke";
export type { InkStamp, InkStampWalker } from "./pure/stamps";
export { createStampWalker, STAMP_VARIANTS } from "./pure/stamps";
export type { InkPathSink, NibFootprint } from "./pure/geometry";
export {
  applyMatrix, distanceToSegment, hitStroke, lassoTakesStroke, matrixRotation, matrixScale, nibFootprint, pathTouchesStroke,
  pointInPolygon, rectsIntersect, samplesBounds, snapToRuler, strokeBounds, sweepInkStroke, sweepStroke, unionRects,
} from "./pure/geometry";
export type { InkSpatialIndex } from "./pure/grid";
export { createSpatialIndex } from "./pure/grid";
export {
  erasePixels, expandToGroups, groupStrokes, recolorStrokes, removeStrokes, strokesTouchedBy, transformFills, transformStrokes,
  ungroupStrokes,
} from "./pure/document";
export type { InkBarrier, InkFillOptions, InkOutlineOptions, InkRegion } from "./pure/region";
export { fillRegion, selectionOutline, strokeFillBarrier } from "./pure/region";
export { hash01 } from "./pure/random";

export type { InkCanvas, InkCanvasFactory, InkContext } from "./live/surface";
export { defaultCanvasFactory } from "./live/surface";
export type { InkLayer } from "./live/paint";
export type { InkGpu, InkGpuOptions, InkGpuRaster, InkGpuTarget } from "./live/gpu";
export { createInkGpu, sharedInkGpu } from "./live/gpu";
export { createInkWebGpu, requestInkGpu } from "./live/webgpu";
export type { InkRenderer, InkRendererOptions } from "./live/renderer";
export { createInkRenderer } from "./live/renderer";
export type { InkLiveStroke, InkLiveStrokeOptions } from "./live/live";
export { createLiveStroke } from "./live/live";
export type { InkPointerEvent } from "./live/pointer";
export { inkInputsFromPointer } from "./live/pointer";
