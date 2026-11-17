// The canvas engine's public surface.
//
// One entry, because the package is one thing: a document port, an engine that paints and
// hit-tests over it, and the primitives a host's renderer draws with. The memory adapter
// is here rather than behind a subpath for the same reason — it is the reference
// implementation of the port, and a reader comparing an adapter against the contract
// should find both in one place.
//
// What is deliberately absent: any storage, any synchronisation, any selection, any frame
// loop, and any product vocabulary. A board is a host's idea; this package has never
// heard of one.
//
// @experimental — the engine is new; the whole surface may change in any minor release.

export type {
  CanvasCamera,
  CanvasChange,
  CanvasDocument,
  CanvasElement,
  CanvasRenderer,
} from "./types";

export { createCanvasEngine } from "./engine";
export type { CanvasEngine, CanvasEngineOptions, CanvasFrame } from "./engine";

export { memoryDocument } from "./memory";
export type { MemoryDocument, MemoryDocumentOptions, MemoryElement } from "./memory";

export {
  decodeStroke,
  drawEllipse,
  drawLine,
  drawRect,
  drawRoundedRect,
  drawStroke,
  drawText,
  encodeStroke,
  INK_PRECISION,
  strokeBounds,
} from "./draw";
export type {
  CanvasStyle,
  CanvasTextStyle,
  InkPoint,
  InkStyle,
  MeasureText,
} from "./draw";
