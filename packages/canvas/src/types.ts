// Canvas document and renderer contracts. Authored data crosses the boundary; derived bounds do not.
// @experimental — may change in any minor release.

import type { Camera, Rect } from "./surface";

export type { Camera };

/** One thing on a canvas. The engine reads these three fields and nothing more. */
export interface CanvasElement {
  readonly id: string;
  /** World-unit bounds covering all painted pixels (including strokes); width and height > 0. */
  readonly bounds: Rect;
  /** Fractional-index z-order key, painted in ascending string order. */
  readonly order: string;
}

/** What changed in a document, as the engine hears it. */
export interface CanvasChange {
  readonly kind: "add" | "remove" | "change";
  readonly ids: readonly string[];
}

/** Five-member read port for canvas documents (`list`, `get`, `has`, `set`, `subscribe`). */
export interface CanvasDocument<T extends CanvasElement = CanvasElement> {
  /** Every element whose bounds intersect `rect`, ascending by `order`. Supersets allowed. */
  list(rect: Rect): readonly T[];
  /** The element with this id, or `undefined` once it is gone. */
  get(id: string): T | undefined;
  /** Whether the id still resolves. Agrees with `get`. */
  has(id: string): boolean;
  /** Writes one authored field of one element. */
  set(id: string, field: string, value: unknown): void;
  /** Authored-data changes, including the host's own writes. Returns the unsubscribe. */
  subscribe(listener: (change: CanvasChange) => void): () => void;
}

/** A document a tool layer can insert and delete elements in. */
export interface CanvasEditableDocument<T extends CanvasElement = CanvasElement> extends CanvasDocument<T> {
  /** Adds an element and reports `add`. Throws when the id already resolves. */
  insert(element: T): void;
  /** Removes an element and reports `remove`. Silent when the id does not resolve. */
  delete(id: string): void;
}

/** How the host paints one element and optional overlay in 2D. */
export interface CanvasRenderer<T extends CanvasElement = CanvasElement> {
  /** Paints one element, in world units, into a context already clipped to a dirty rect. */
  draw(ctx: CanvasRenderingContext2D, element: T, camera: Camera): void;
  /** Painted above every element: selection outlines, handles, guides. */
  drawOverlay?(ctx: CanvasRenderingContext2D, camera: Camera): void;
  /** World rect covered by the overlay (including previous frame); `undefined` means whole window. */
  overlayBounds?(): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | undefined;
}
