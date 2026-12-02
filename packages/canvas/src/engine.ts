// The engine: a camera over a document, a dirty-rect frame, and a hit test.
//
// What it does not do is as much of the design as what it does. It owns no selection,
// runs no frame loop, writes nothing back, and knows nothing about sync. A host drives
// it: `invalidate()` after a camera move, `paint()` on a frame, `hitAt()` on a pointer
// down, and `document.set()` while dragging. Everything else — which elements are on
// screen, which rects changed, which element a point is over — is answered here,
// because every one of those needs the camera or the document and no host should have
// to recombine them.
//
// The frame has two triggers and they differ only in what they mark dirty:
//
//   camera / surface change ──▶ the whole visible rect is dirty
//   document change ──────────▶ the changed element's old box ∪ its new box
//
// A document change never re-windows. Only the camera or the surface moves the window,
// and a change can move neither. That is what makes a drag cost one `get` and one small
// dirty rect per frame instead of a re-read of everything on screen.
//
// The engine also caches `id → bounds`, and the cache has exactly one job: knowing the
// *old* box an element moved or vanished from, so its pixels get erased. Culling never
// reads it — `list` is the only source of what is on screen. A cache used for two
// purposes is a cache that is wrong for both once a change arrives out of order.
//
// @experimental — follows the engine's types.

import {
  cullRect,
  dirtyBatch,
  dirtyRects,
  hitTest,
  intersectRects,
  markDirty,
  markEverythingDirty,
  screenToWorld,
} from "@bevelo/core";
import type {
  Camera,
  DirtyBatch,
  HitTarget,
  Point,
  Rect,
  Size,
} from "@bevelo/core";
import type { CanvasChange, CanvasDocument, CanvasElement, CanvasRenderer } from "./types";

/** What {@link createCanvasEngine} takes. */
export interface CanvasEngineOptions<T extends CanvasElement> {
  /** The document to read. The engine never writes through it. */
  readonly document: CanvasDocument<T>;
  /** How the host paints one element, and optionally an overlay. */
  readonly renderer: CanvasRenderer<T>;
  /** The canvas to paint into. Its backing store is the host's to size. */
  readonly canvas: HTMLCanvasElement;
  /** The starting camera; `{scale: 1, offset: {x: 0, y: 0}}` when absent. */
  readonly camera?: Camera;
  /**
   * How many dirty rects a frame keeps before collapsing to their union.
   *
   * The default is core's `DEFAULT_DIRTY_RECTS` (4). Lower means fewer clip changes at
   * the cost of repainting clean pixels; higher means the reverse. A canvas with cheap
   * elements wants a higher number; one with expensive ones (text, images) wants lower.
   */
  readonly maxDirtyRects?: number;
  /**
   * Whether a point, in world units, really is on an element, beyond its box.
   *
   * Asked only for the elements whose boxes contain the point, and only by hit testing. An element
   * the answer rejects is skipped, so an element behind it can be hit. Absent, every element is hit
   * by its box, which is the rule before this option existed. A connector uses it: its box has a
   * margin the line does not cover.
   */
  readonly hits?: (element: T, point: Point) => boolean;
}

/** One frame's account, so a host can show what it cost. */
export interface CanvasFrame {
  /** World rects repainted. One per clip change. */
  readonly rects: number;
  /** Elements handed to the renderer, summed over the rects. */
  readonly drawn: number;
  /** Elements `list` returned, summed over the rects — `drawn` after culling is smaller. */
  readonly candidates: number;
  /** Whether the overlay was painted. */
  readonly overlay: boolean;
}

/** The handle a host keeps. */
export interface CanvasEngine<_T extends CanvasElement> {
  /** The camera as it stands. Replaced by {@link setCamera}. */
  camera(): Camera;
  /** Moves the camera and marks the whole surface dirty. */
  setCamera(camera: Camera): void;
  /**
   * The topmost element under a point in CSS pixels on the surface, or `undefined`.
   *
   * Inside the engine because it needs the camera and the document, and a host that
   * recombined them would get the topmost rule wrong the first time an `order` key had
   * a different length from its neighbour.
   */
  hitAt(screenPoint: Point): string | undefined;
  /** The topmost {@link HitTarget} under a point, for a host that wants the box too. */
  hitTargetAt(screenPoint: Point): HitTarget | undefined;
  /** Marks the whole surface dirty — after a camera change, a resize or a theme switch. */
  invalidate(): void;
  /** Marks one world rect dirty, for host state an overlay draws. */
  invalidateRect(rect: Rect): void;
  /**
   * Paints the dirty rects into the canvas and clears the batch.
   *
   * Returns what the frame cost. A clean batch paints nothing and returns zeroes, so a
   * host may call it every frame.
   */
  paint(): CanvasFrame;
  /** The dirty batch as it stands, for a host drawing it elsewhere or asserting on it. */
  dirty(): DirtyBatch;
  /** The painted window in world units. */
  window(): Rect;
  /** Drops the listener and the cache. Terminal. */
  destroy(): void;
}

/**
 * Creates an engine over a document and a canvas.
 *
 * The measured shape behind the decisions: at 210,000 elements a culling pass costs
 * 0.40 ms and drawing all of them 8.40 ms, while drawing only the visible ones costs
 * 0.50 ms. So culling is not an optimisation to add later — it is the difference
 * between a canvas that works at that size and one that does not.
 */
export function createCanvasEngine<T extends CanvasElement>(
  options: CanvasEngineOptions<T>,
): CanvasEngine<T> {
  const { document, renderer, canvas } = options;
  const context = canvas.getContext("2d");
  if (context === null) {
    // A canvas with no 2D context is a host bug, and failing here names it once instead
    // of throwing from inside a frame callback where nothing can catch it usefully.
    throw new Error("createCanvasEngine: the canvas has no 2d context");
  }
  const ctx: CanvasRenderingContext2D = context;

  let camera: Camera = options.camera ?? { scale: 1, offset: { x: 0, y: 0 } };
  let destroyed = false;
  // The visible window in world units, and the batch of what needs repainting inside it.
  let visible: Rect = { x: 0, y: 0, width: 0, height: 0 };
  let batch: DirtyBatch = dirtyBatch(visible, options.maxDirtyRects === undefined ? {} : { maxRects: options.maxDirtyRects });
  // The old box of each element a change has named while it was on screen. See the
  // header: this exists only to erase what moved.
  const boundsOf = new Map<string, Rect>();

  /**
   * The surface in CSS pixels.
   *
   * Not the backing store: the window, the dirty rects and every element's box are in CSS
   * pixels, and the backing store may be two or three times larger on a retina display. The
   * paint path multiplies by the ratio between them (see `paint`), so everything above it
   * stays in one unit.
   */
  const surface = (): Size => ({
    width: canvas.clientWidth || canvas.width,
    height: canvas.clientHeight || canvas.height,
  });

  /**
   * Device pixels per CSS pixel, per axis.
   *
   * Read from the element rather than from `devicePixelRatio`, because the host decides the
   * backing store: one that clamps it (core's `MAX_BACKING_SIDE`) has a ratio that is not the
   * display's, and drawing with the display's would paint off the edge of the buffer.
   *
   * Two numbers, not one: the backing store is rounded per axis, so an odd CSS height at a
   * fractional ratio gives a `scaleY` that differs from `scaleX` by up to half a device pixel.
   * Using one for both leaves a stripe at the bottom that never gets cleared.
   */
  const pixelRatio = (): { readonly x: number; readonly y: number } => {
    const size = surface();
    const ratio = (backing: number, css: number): number => {
      if (css <= 0) return 1;
      const value = backing / css;
      return Number.isFinite(value) && value > 0 ? value : 1;
    };
    return { x: ratio(canvas.width, size.width), y: ratio(canvas.height, size.height) };
  };

  /**
   * Recomputes the window and marks the whole of it dirty.
   *
   * The batch is rebuilt *and* the window marked, rather than rebuilt empty: a new clip
   * means every pixel in it has to be repainted, and a batch that starts clean would paint
   * nothing on the frame after a camera move — a canvas that goes blank when you pan.
   */
  const rewindows = (): void => {
    visible = Number.isFinite(camera.scale) && camera.scale > 0
      ? cullRect(camera, surface())
      : { x: 0, y: 0, width: 0, height: 0 };
    batch = dirtyBatch(visible, options.maxDirtyRects === undefined ? {} : { maxRects: options.maxDirtyRects });
    batch = markEverythingDirty(batch);
    // The cache is what erases where an element used to be. After a re-window the whole
    // surface is repainted anyway, so it only has to learn what is on screen now.
    boundsOf.clear();
    for (const element of document.list(visible)) boundsOf.set(element.id, element.bounds);
  };

  /**
   * Turns one change into dirty rects.
   *
   * `add` marks the new box; `change` marks the old union the new, because a moved
   * element has to erase where it was; `remove` marks the old box alone, because there
   * is no new one. Every branch caches or drops the box in the same step, so the next
   * change sees the state this one left.
   */
  const onElementChange = (kind: CanvasChange["kind"], id: string): void => {
    const previous = boundsOf.get(id);
    if (kind === "remove") {
      if (previous !== undefined) {
        batch = markDirty(batch, previous);
        boundsOf.delete(id);
      }
      return;
    }
    const element = document.get(id);
    if (element === undefined) {
      // A change naming an element that is already gone: the adapter coalesced an add
      // and a delete, or a remote delete arrived first. Erase what this replica drew.
      if (previous !== undefined) {
        batch = markDirty(batch, previous);
        boundsOf.delete(id);
      }
      return;
    }
    if (previous !== undefined) batch = markDirty(batch, previous);
    batch = markDirty(batch, element.bounds);
    boundsOf.set(id, element.bounds);
  };

  // The window and the batch exist before anything can be marked dirty: a change that
  // arrives before the first camera move would otherwise be clipped against a zero-area
  // batch and dropped, and the element would never be painted.
  rewindows();

  const unsubscribe = document.subscribe((change) => {
    if (destroyed) return;
    for (const id of change.ids) onElementChange(change.kind, id);
  });

  // Two frames between the surface size and the backing store is the host's job; what
  // the engine needs on a resize is the new window, which `rewindows` recomputes.
  const ResizeObserverCtor = (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
  const observer =
    typeof ResizeObserverCtor !== "function"
      ? undefined
      : new ResizeObserverCtor(() => {
          if (!destroyed) rewindows();
        });
  observer?.observe(canvas);

  const worldWindow = (): Rect => visible;

  const toTargets = (elements: readonly T[]): readonly HitTarget[] =>
    elements.map((element) => ({ key: element.id, bounds: element.bounds }));

  const containsWorldPoint = (box: Rect, point: Point): boolean =>
    point.x >= box.x &&
    point.x < box.x + box.width &&
    point.y >= box.y &&
    point.y < box.y + box.height;

  const containsRect = (outer: Rect, inner: Rect): boolean =>
    outer.x <= inner.x &&
    outer.y <= inner.y &&
    outer.x + outer.width >= inner.x + inner.width &&
    outer.y + outer.height >= inner.y + inner.height;

  const alignDirtyRect = (
    rect: Rect,
    cam: Camera,
    ratio: { readonly x: number; readonly y: number },
  ): Rect => {
    if (
      !(cam.scale > 0) ||
      !Number.isFinite(cam.scale) ||
      !(ratio.x > 0) ||
      !(ratio.y > 0)
    ) {
      return rect;
    }
    const sx = cam.scale * ratio.x;
    const sy = cam.scale * ratio.y;
    const ox = cam.offset.x * ratio.x;
    const oy = cam.offset.y * ratio.y;
    const leftPx = Math.floor(rect.x * sx + ox);
    const topPx = Math.floor(rect.y * sy + oy);
    const rightPx = Math.ceil((rect.x + rect.width) * sx + ox);
    const bottomPx = Math.ceil((rect.y + rect.height) * sy + oy);
    const x = (leftPx - ox) / sx;
    const y = (topPx - oy) / sy;
    const right = (rightPx - ox) / sx;
    const bottom = (bottomPx - oy) / sy;
    return { x, y, width: right - x, height: bottom - y };
  };

  // The elements a point may hit, in paint order. A 1×1 world rect at the point: `list` is the only
  // thing that knows what is near it, and asking for a point is asking for the smallest rect that
  // contains one. The host's `hits` then removes the ones whose box holds the point but whose
  // painted shape does not, so the element behind them is found.
  const hitCandidates = (world: Point): readonly T[] => {
    const near = document.list({ x: world.x, y: world.y, width: 1, height: 1 });
    const hits = options.hits;
    if (hits === undefined) return near;
    return near.filter((element) => containsWorldPoint(element.bounds, world) && hits(element, world));
  };

  const hitAt = (screenPoint: Point): string | undefined => {
    const world = screenToWorld(camera, screenPoint);
    // `list` is ascending by `order` and `hitTest` scans from the end, so the topmost
    // element wins without this code knowing anything about keys.
    return hitTest(world, toTargets(hitCandidates(world)))?.key;
  };

  const hitTargetAt = (screenPoint: Point): HitTarget | undefined => {
    const world = screenToWorld(camera, screenPoint);
    return hitTest(world, toTargets(hitCandidates(world)));
  };

  const paint = (): CanvasFrame => {
    if (destroyed) return { rects: 0, drawn: 0, candidates: 0, overlay: false };
    const rects = dirtyRects(batch);
    const whole = batch.all;
    // A clean frame is a no-op, which is what lets a host call `paint` every frame.
    if (rects.length === 0 && !whole) {
      return { rects: 0, drawn: 0, candidates: 0, overlay: false };
    }

    // An overlay that cannot say where it paints forces the whole window to be cleared and
    // redrawn anyway, so the per-rect pass would draw every element twice. One pass instead:
    // the window becomes the single rect to paint, and the overlay covers it in the same pass.
    const claimed = renderer.drawOverlay === undefined ? undefined : renderer.overlayBounds?.();
    const windowWide = renderer.drawOverlay !== undefined && claimed === undefined;

    const toPaint: readonly Rect[] = windowWide ? [visible] : whole ? [visible] : rects;
    let drawn = 0;
    let candidates = 0;

    // `save`/`restore` around the whole frame, with a `finally`: a renderer that throws would
    // otherwise leave the context clipped to a dirty rect, and every later frame would paint
    // inside that clip until the host reset the backing store. The save depth and the clip are
    // the two pieces of state a throw can strand.
    ctx.save();
    try {
      // Backing store → CSS pixels first, then the camera. Without the ratio a canvas whose
      // buffer is 2× its CSS box draws everything in the top-left quarter at half size, which
      // looks like a layout bug and is not one.
      const ratio = pixelRatio();
      ctx.setTransform(ratio.x, 0, 0, ratio.y, 0, 0);
      // The camera is applied once, so every renderer draws in world units.
      ctx.translate(camera.offset.x, camera.offset.y);
      ctx.scale(camera.scale, camera.scale);

      for (const rect of toPaint) {
        const aligned = alignDirtyRect(rect, camera, ratio);
        ctx.save();
        try {
          // Clip and clear aligned to device pixels so fractional camera scale or DPR never leaves seams.
          ctx.beginPath();
          ctx.rect(aligned.x, aligned.y, aligned.width, aligned.height);
          ctx.clip();
          ctx.clearRect(aligned.x, aligned.y, aligned.width, aligned.height);
          for (const element of document.list(aligned)) {
            candidates += 1;
            if (intersectRects(element.bounds, aligned) === undefined) continue;
            // Isolate canvas state per element so styles or transforms cannot leak across elements.
            ctx.save();
            try {
              renderer.draw(ctx, element, camera);
            } finally {
              ctx.restore();
            }
            drawn += 1;
          }
        } finally {
          ctx.restore();
        }
      }

      // The per-rect `restore`s above returned the context to the camera transform, so the
      // overlay draws in the same world units its elements did.
      const hasOverlay = renderer.drawOverlay !== undefined;
      if (windowWide) {
        // The window is the one rect that was just cleared and repainted, so the overlay goes
        // straight on top of it — no second clear, no second pass over the elements.
        renderer.drawOverlay?.(ctx, camera);
      } else if (hasOverlay) {
        // The overlay has no element behind it, so the engine cannot know where it painted
        // last frame. The host said (`overlayBounds`), and that area is what gets cleared and
        // redrawn. A host that answers nothing took the `windowWide` path above instead: the
        // window was already cleared and every visible element redrawn in the per-rect pass.
        const area = intersectRects(claimed ?? visible, visible);
        if (area !== undefined) {
          const alignedArea = alignDirtyRect(area, camera, ratio);
          const alreadyPainted = !whole && toPaint.some((rect) => containsRect(rect, area));
          ctx.save();
          try {
            ctx.beginPath();
            ctx.rect(alignedArea.x, alignedArea.y, alignedArea.width, alignedArea.height);
            ctx.clip();
            if (!alreadyPainted) {
              ctx.clearRect(alignedArea.x, alignedArea.y, alignedArea.width, alignedArea.height);
              // Everything under the overlay inside this area has to be redrawn: the clear took
              // the elements with it, and the dirty-rect pass above covered other rects.
              for (const element of document.list(alignedArea)) {
                candidates += 1;
                if (intersectRects(element.bounds, alignedArea) === undefined) continue;
                ctx.save();
                try {
                  renderer.draw(ctx, element, camera);
                } finally {
                  ctx.restore();
                }
                drawn += 1;
              }
            }
            renderer.drawOverlay?.(ctx, camera);
          } finally {
            ctx.restore();
          }
        }
      }
      return { rects: toPaint.length, drawn, candidates, overlay: hasOverlay };
    } finally {
      ctx.restore();
      batch = dirtyBatch(visible, options.maxDirtyRects === undefined ? {} : { maxRects: options.maxDirtyRects });
    }
  };

  return {
    camera: () => camera,

    setCamera(next: Camera): void {
      if (destroyed) return;
      if (
        next.scale === camera.scale &&
        next.offset.x === camera.offset.x &&
        next.offset.y === camera.offset.y
      ) {
        return;
      }
      camera = next;
      rewindows();
    },

    hitAt,
    hitTargetAt,

    invalidate(): void {
      if (destroyed) return;
      // The whole surface, as a flag rather than a full-size rect: a caller that reads
      // `dirty()` can tell "everything" from "one big rect", and the paint path already
      // handles the flag.
      batch = markEverythingDirty(batch);
    },

    invalidateRect(rect: Rect): void {
      if (destroyed) return;
      batch = markDirty(batch, rect);
    },

    paint,
    dirty: () => batch,
    window: worldWindow,

    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      unsubscribe();
      observer?.disconnect();
      boundsOf.clear();
    },
  };
}
