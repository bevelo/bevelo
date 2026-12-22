// The canvas types the live layer paints through, and the one place a canvas is created.

/** A canvas the live layer can paint into and draw from. */
export type InkCanvas = HTMLCanvasElement | OffscreenCanvas;

/** The 2D context of either kind of canvas. */
export type InkContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Makes a canvas of the given pixel size. Tests and workers pass their own. */
export type InkCanvasFactory = (width: number, height: number) => InkCanvas;

/** An `OffscreenCanvas` where there is one, else a detached `<canvas>`; undefined with neither. */
export const defaultCanvasFactory: InkCanvasFactory = (width, height) => {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const canvas = globalThis.document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

/** The 2D context of `canvas`, or throws: every caller has just made the canvas itself. */
export function context2d(canvas: InkCanvas, settings?: CanvasRenderingContext2DSettings): InkContext {
  const ctx = canvas.getContext("2d", settings) as InkContext | null;
  if (ctx === null) throw new Error("@bevelo/ink: the canvas has no 2D context");
  return ctx;
}
