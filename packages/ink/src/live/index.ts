// Public surface of @bevelo/ink: pure stroke synthesis plus the Canvas 2D binding.
// @experimental — may change in any minor release.

export * from "../pure/index";

export { InkCanvas2DRenderer, renderInkBrush2D, renderInkStroke2D } from "./canvas2d";
export type { InkCanvas2DRendererOptions, InkCanvasFactory, InkCanvasLike } from "./canvas2d";
export { coalescedInkInputsFromPointerEvent, inkInputFromPointerEvent } from "./pointer";
export { InkWebGLRenderer, createInkWebGLRenderer, parseInkColor, renderInkBrushWebGL, triangulateInkPolygon } from "./webgl";
export type { InkAffineTransform, InkWebGLRendererOptions } from "./webgl";
