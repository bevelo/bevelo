// What a canvas is, as types: an element, a change, and the five-member port the
// engine reads a document through.
//
// The dividing line these types draw is a strict boundary between engine and host:
// **authored data crosses the boundary, derived data does not.** An element carries
// an identity, a box and a paint-order key — the three things every consumer of a
// canvas needs — and nothing else. A shape, a colour, a text run: those belong to the
// host, travel with the element the adapter returns, and reach the renderer untouched.
//
// A connector's `bounds` is derived too. Its box is a function of its two endpoints' boxes, and the
// session computes it on read (connector-derive.ts), so the engine sees a correct box and nothing is
// written. Storing it instead made every replica write the same box for every endpoint move.
//
// `bounds` is four authored facts to a collaborative store: `x`, `y`, `width` and `height`. A write
// names one of them (fields.ts), so a concurrent move and resize of one element both survive. A
// write named `bounds` is accepted for a host's own code, and nothing in this package makes one.
//
// Two constraints on `bounds` are load-bearing rather than advisory, and both are
// conformance cases:
//
// 1. It covers what the element *paints*, not its geometric shape. Cull and dirty
//    both read it, so a thick stroke needs its stroke width inside the box or it is
//    skipped when only the spill is on screen, and leaves a trail when it moves. One
//    box for paint, cull, dirty and hit is simpler than a second "extent" box that
//    every consumer has to remember to use.
// 2. It has positive area. Intersection is half-open (a box touching `rect` does not
//    intersect it), so a zero-height box — a horizontal line with geometric bounds —
//    would never be painted and never be hit. Including the stroke width, which
//    constraint 1 already requires, makes a line's box positive.
//
// `order` is a fractional-index key compared as a plain string, not a rank computed
// from one. A rank would have to be assigned to every element and would shift for
// every sibling after an insert; a key is stored once, merges as immutable state, and
// sorts by `String.prototype.localeCompare`-free `<`. A proper prefix sorts first,
// which is exactly position order: `"V" < "V0"` — but only if nobody converts the key
// to a number on the way.
//
// @experimental — the canvas engine is new; this shape may change in any minor release.

import type { Rect } from "@bevelo/core";

/** One thing on a canvas. The engine knows these three fields and nothing more. */
export interface CanvasElement {
  readonly id: string;
  /**
   * World units, axis-aligned, covering every pixel the element paints: stroke width
   * and shadow included; host overlays are not. Width and height are both > 0.
   */
  readonly bounds: Rect;
  /** Fractional-index key from the element's z-order. Painted in ascending string order. */
  readonly order: string;
}

/** What changed in a document, as the engine hears it. */
export interface CanvasChange {
  readonly kind: "add" | "remove" | "change";
  /** The elements affected. Empty is not a change, so an adapter may skip emitting one. */
  readonly ids: readonly string[];
}

/**
 * How the engine reads a canvas document.
 *
 * Five members, and each one exists because a consumer needs it and no other member
 * can answer: `list` for painting and culling, `get` for a change's new value, `has`
 * for a connector endpoint or a stale layout entry, `set` for a write, `subscribe` for
 * everything a collaborator or another view did.
 *
 * The contract, each rule pinned by the conformance suite:
 *
 * - `list(rect)` returns elements whose `bounds` **intersect** `rect`, ascending by
 *   `order`. Intersection is half-open on the right/bottom edge — boxes that only
 *   touch do not intersect — which is the rule `intersectRects` and `containsPoint`
 *   already use in core.
 * - `list` may return **more** than intersects (a superset) but never fewer. Ordering
 *   still holds. An adapter over a key-value store cannot cheaply pre-filter, and the
 *   engine culls anyway; being allowed a superset is what keeps an adapter from
 *   needing an index it does not have.
 * - `get` and `has` agree: `get(id) !== undefined` if and only if `has(id)`.
 * - `set` writes **one field**. Writing two is two calls. Field granularity is the
 *   merge unit, so a batched `set` would let an adapter implement it as a whole-object
 *   write and silently lose a concurrent edit.
 * - A geometry field (`x`, `y`, `width`, `height`) writes that one component of `bounds`
 *   and leaves the other three as they are.
 * - `subscribe` fires **after** the change is readable: a listener that calls `get`
 *   in the callback sees the new value.
 * - `subscribe` may coalesce and fires for every write, whoever made it — the host's
 *   own `set` included. The engine handles every change the same way, so it never
 *   needs to know which ones it caused.
 */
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

/**
 * A document a tool layer can create and remove elements in.
 *
 * A sibling of {@link CanvasDocument}, not a seventh member of it: the engine never writes
 * through the port, and a read-only adapter (a snapshot, a remote replica) should not be forced
 * to fake a write. Only the tool layer needs these two members, so only it asks for them.
 *
 * - `insert` adds an element and reports `add`. An id that already resolves throws: two
 *   elements with one id are two things the engine can only erase one of.
 * - `delete` removes an element and reports `remove`. An id that does not resolve is a silent
 *   no-op, so a second delete of the same element (an eraser crossing it twice) is harmless.
 */
export interface CanvasEditableDocument<T extends CanvasElement = CanvasElement> extends CanvasDocument<T> {
  /** Adds an element and reports `add`. Throws when the id already resolves. */
  insert(element: T): void;
  /** Removes an element and reports `remove`. Silent when the id does not resolve. */
  delete(id: string): void;
}

/**
 * How the host paints one element.
 *
 * `ctx` arrives with the camera transform already applied, so a renderer draws in
 * **world units** and never multiplies by scale. `camera` is passed too: a renderer
 * that wants a constant on-screen stroke width — a selection outline, a handle —
 * divides by `camera.scale` itself, because the engine cannot guess which kind of
 * width is wanted.
 *
 * There is one renderer, not one per element type. Choosing between renderers would
 * need a `type` field on the element, and this file refuses that field on purpose: a
 * kit that switched on a type string would have taken a product decision about what
 * shapes exist. The host's `draw` is a `switch` over whatever its own elements carry.
 */
export interface CanvasRenderer<T extends CanvasElement = CanvasElement> {
  /** Paints one element, in world units, into a context already clipped to a dirty rect. */
  draw(ctx: CanvasRenderingContext2D, element: T, camera: CanvasCamera): void;
  /**
   * Painted above every element, in the same clip: selection outlines, handles, guides.
   *
   * The engine cannot know where an overlay painted last frame — it is host state with no
   * element behind it — so a host that draws one reports what it covers through
   * {@link CanvasRenderer.overlayBounds}. With that, the engine clears and redraws only the
   * overlay's own area, under the elements it covers; without it, the overlay's area is the
   * whole window and the engine has to repaint everything in it.
   */
  drawOverlay?(ctx: CanvasRenderingContext2D, camera: CanvasCamera): void;
  /**
   * The world rect the overlay covers, including what it covered on the previous frame.
   *
   * Called once per frame before painting. Returning `undefined` means "the whole window",
   * which is correct and slower: the engine then clears and repaints the window so a moved
   * outline cannot leave a trail. A host that returns the union of its selection bounds (with
   * the previous frame's, or simply a generous margin) gets a partial repaint instead.
   */
  overlayBounds?(): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | undefined;
}

/**
 * The camera, re-declared structurally rather than imported.
 *
 * This package depends on `@bevelo/core` for geometry it must not copy, but a camera
 * is two numbers and an offset: re-declaring it means a host can pass core's
 * `Camera` unchanged (they are structurally identical) without this module forcing a
 * runtime import of core into a bundle that only needs the type.
 */
export interface CanvasCamera {
  /** World units per CSS pixel; positive. */
  readonly scale: number;
  /** The world origin's position in CSS pixels from the surface's top-left corner. */
  readonly offset: { readonly x: number; readonly y: number };
}
