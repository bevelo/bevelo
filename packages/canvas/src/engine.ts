// The engine: camera, viewport culling, dirty-rect tracking, and 2D/GPU paint dispatch.
// @experimental — may change in any minor release.

import {
  cullRect,
  dirtyBatch,
  dirtyRects,
  hitTest,
  intersectRects,
  markDirty,
  markEverythingDirty,
  screenToWorld,
} from "./surface";
import type {
  Camera,
  DirtyBatch,
  HitTarget,
  Point,
  Rect,
  Size,
} from "./surface";
import type { CanvasChange, CanvasDocument, CanvasElement, CanvasRenderer } from "./types";
import type { CanvasBackendKind, CanvasBackendOptions, CanvasGpuEncoder, CanvasRenderBackend } from "./gpu";
import { createCanvasBackend } from "./gpu";
import { containsRect, outset, rectsIntersect } from "./geometry";

/** What {@link createCanvasEngine} takes. */
export interface CanvasEngineOptions<T extends CanvasElement> {
  /** The document to read. The engine never writes through it. */
  readonly document: CanvasDocument<T>;
  /** How the host paints elements in 2D, and optionally overlays in either 2D or GPU mode. */
  readonly renderer?: CanvasRenderer<T> | undefined;
  /** Pluggable GPU (`webgpu` / `webgl2`) or `2d` backend; when absent, uses Canvas 2D via `renderer`. */
  readonly backend?: CanvasRenderBackend<T> | undefined;
  /** Optional 2D overlay canvas layered above a GPU main canvas for selection, handles, and cursors. */
  readonly overlayCanvas?: HTMLCanvasElement | undefined;
  /** The main canvas surface. */
  readonly canvas: HTMLCanvasElement;
  /** The starting camera; `{scale: 1, offset: {x: 0, y: 0}}` when absent. */
  readonly camera?: Camera;
  /** Maximum dirty rects kept before collapsing to their union (`DEFAULT_DIRTY_RECTS`). */
  readonly maxDirtyRects?: number;
  /** Optional fine hit predicate inside an element's bounds. */
  readonly hits?: (element: T, point: Point) => boolean;
  /**
   * Presses just outside an element that it takes, such as a frame's title above its box; asked
   * for points within `reach` world units of the bounds.
   */
  readonly hitsOutside?: { readonly reach: number; readonly hits: (element: T, point: Point) => boolean };
  /** How far elements paint past their bounds, such as a shadow or a title above the box. Read by the 2D paint path. */
  readonly paintsOutside?: CanvasPaintOutside<T> | undefined;
}

/** How far elements paint past their bounds, in world units. `scale` is device pixels per world unit. */
export interface CanvasPaintOutside<T extends CanvasElement> {
  /** The furthest any element paints past its bounds. An element that says more is held to this. */
  reach(scale: number): number;
  /** How far this element paints past its bounds, on every side. */
  by(element: T, scale: number): number;
}

/** What {@link createCanvasEngineAsync} takes for autonomous WebGPU -> WebGL2 -> 2D backend setup. */
export interface CanvasAsyncEngineOptions<T extends CanvasElement> extends Omit<CanvasEngineOptions<T>, "backend"> {
  readonly gpu: CanvasGpuEncoder<T>;
  readonly backendOptions?: CanvasBackendOptions | undefined;
}

/** One frame's account, so a host can show what it cost. */
export interface CanvasFrame {
  readonly rects: number;
  readonly drawn: number;
  readonly candidates: number;
  readonly overlay: boolean;
}

/** The handle a host keeps. */
export interface CanvasEngine<_T extends CanvasElement> {
  readonly backendKind: CanvasBackendKind;
  camera(): Camera;
  setCamera(camera: Camera): void;
  hitAt(screenPoint: Point): string | undefined;
  hitTargetAt(screenPoint: Point): HitTarget | undefined;
  invalidate(): void;
  invalidateRect(rect: Rect): void;
  /** Repaints where the element was last painted and where it is now. */
  invalidateElement(id: string): void;
  paint(): CanvasFrame;
  dirty(): DirtyBatch;
  window(): Rect;
  destroy(): void;
}

/** Creates an engine over a document and a canvas, with optional GPU render backend. */
export function createCanvasEngine<T extends CanvasElement>(
  options: CanvasEngineOptions<T>,
): CanvasEngine<T> {
  const { document, renderer, backend, canvas } = options;
  let ctx: CanvasRenderingContext2D | null = null;
  if (backend === undefined) {
    if (renderer === undefined) {
      throw new Error("createCanvasEngine: requires renderer or backend");
    }
    const context = canvas.getContext("2d");
    if (context === null) {
      throw new Error("createCanvasEngine: the canvas has no 2d context");
    }
    ctx = context;
  }

  let camera: Camera = options.camera ?? { scale: 1, offset: { x: 0, y: 0 } };
  let destroyed = false;
  let visible: Rect = { x: 0, y: 0, width: 0, height: 0 };
  let batch: DirtyBatch = dirtyBatch(visible, options.maxDirtyRects === undefined ? {} : { maxRects: options.maxDirtyRects });
  const areaOf = new Map<string, Rect>();
  let areasStale = false;
  let deviceScale = 1;
  let paintedWidth = -1;
  let paintedHeight = -1;
  const retainedGpu = backend?.supportsRetained === true;
  let docRevision = 1;
  let uploadedRevision = 0;
  let uploadedWindow: Rect | undefined;
  let structureDirty = true;
  const dirtyIds = new Set<string>();
  const orderOf = new Map<string, string>();

  const surface = (): Size => ({
    width: canvas.clientWidth || canvas.width,
    height: canvas.clientHeight || canvas.height,
  });

  const ratioFor = (target: HTMLCanvasElement): { readonly x: number; readonly y: number } => {
    const w = target.clientWidth || target.width;
    const h = target.clientHeight || target.height;
    const ratio = (backing: number, css: number): number => {
      if (css <= 0) return 1;
      const value = backing / css;
      return Number.isFinite(value) && value > 0 ? value : 1;
    };
    return { x: ratio(target.width, w), y: ratio(target.height, h) };
  };

  const paintReach = (): number => {
    const reach = options.paintsOutside?.reach(deviceScale) ?? 0;
    return reach > 0 && Number.isFinite(reach) ? reach : 0;
  };

  /** The world rect an element paints. */
  const paintArea = (element: T): Rect => {
    const by = options.paintsOutside?.by(element, deviceScale) ?? 0;
    return by > 0 ? outset(element.bounds, Math.min(by, paintReach())) : element.bounds;
  };

  const measureScale = (): void => {
    const ratio = ratioFor(canvas);
    const next = camera.scale * Math.min(ratio.x, ratio.y);
    deviceScale = Number.isFinite(next) && next > 0 ? next : 1;
  };

  const rewindows = (): void => {
    visible = Number.isFinite(camera.scale) && camera.scale > 0
      ? cullRect(camera, surface())
      : { x: 0, y: 0, width: 0, height: 0 };
    batch = dirtyBatch(visible, options.maxDirtyRects === undefined ? {} : { maxRects: options.maxDirtyRects });
    batch = markEverythingDirty(batch);
    if (!retainedGpu) {
      areaOf.clear();
      areasStale = true;
    }
  };

  const onElementChange = (kind: CanvasChange["kind"], id: string): void => {
    if (retainedGpu) {
      docRevision += 1;
      batch = markEverythingDirty(batch);
      if (kind === "remove" || kind === "add") {
        if (kind === "remove") orderOf.delete(id);
        structureDirty = true;
        dirtyIds.clear();
        return;
      }
      const element = document.get(id);
      if (element === undefined || (orderOf.has(id) && orderOf.get(id) !== element.order)) {
        structureDirty = true;
        dirtyIds.clear();
        return;
      }
      if (!structureDirty) {
        dirtyIds.add(id);
        if (dirtyIds.size > 64) {
          structureDirty = true;
          dirtyIds.clear();
        }
      }
      return;
    }
    if (areasStale) return;
    const previous = areaOf.get(id);
    if (kind === "remove") {
      if (previous !== undefined) {
        batch = markDirty(batch, previous);
        areaOf.delete(id);
      }
      return;
    }
    const element = document.get(id);
    if (element === undefined) {
      if (previous !== undefined) {
        batch = markDirty(batch, previous);
        areaOf.delete(id);
      }
      return;
    }
    if (previous !== undefined) batch = markDirty(batch, previous);
    const area = paintArea(element);
    batch = markDirty(batch, area);
    areaOf.set(id, area);
  };

  rewindows();

  const unsubscribe = document.subscribe((change) => {
    if (destroyed) return;
    for (const id of change.ids) onElementChange(change.kind, id);
  });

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
    const rawLeft = rect.x * sx + ox;
    const rawTop = rect.y * sy + oy;
    const rawRight = (rect.x + rect.width) * sx + ox;
    const rawBottom = (rect.y + rect.height) * sy + oy;
    const floorLeft = Math.floor(rawLeft);
    const floorTop = Math.floor(rawTop);
    const ceilRight = Math.ceil(rawRight);
    const ceilBottom = Math.ceil(rawBottom);
    const hasFractionalEdge =
      rawLeft !== floorLeft ||
      rawTop !== floorTop ||
      rawRight !== ceilRight ||
      rawBottom !== ceilBottom;
    const pad = sx > 1 && sy > 1 && hasFractionalEdge ? 1 : 0;
    const leftPx = floorLeft - pad;
    const topPx = floorTop - pad;
    const rightPx = ceilRight + pad;
    const bottomPx = ceilBottom + pad;
    const x = (leftPx - ox) / sx;
    const y = (topPx - oy) / sy;
    const right = (rightPx - ox) / sx;
    const bottom = (bottomPx - oy) / sy;
    return { x, y, width: right - x, height: bottom - y };
  };

  const hitCandidates = (world: Point): readonly T[] => {
    const near = document.list({ x: world.x, y: world.y, width: 1, height: 1 });
    const hits = options.hits;
    if (hits === undefined) return near;
    return near.filter((element) => containsWorldPoint(element.bounds, world) && hits(element, world));
  };

  /** Hit targets under a world point in paint order; one taken from outside its bounds is given a box that holds the point. */
  const targetsAt = (world: Point): readonly HitTarget[] => {
    const outside = options.hitsOutside;
    if (outside === undefined || !(outside.reach > 0)) return toTargets(hitCandidates(world));
    const reach = outside.reach;
    const near = document.list({ x: world.x - reach, y: world.y - reach, width: 1 + reach * 2, height: 1 + reach * 2 });
    const targets: HitTarget[] = [];
    for (const element of near) {
      if (containsWorldPoint(element.bounds, world)) {
        if (options.hits === undefined || options.hits(element, world)) targets.push({ key: element.id, bounds: element.bounds });
      } else if (outside.hits(element, world)) {
        targets.push({ key: element.id, bounds: { x: world.x, y: world.y, width: 1, height: 1 } });
      }
    }
    return targets;
  };

  const hitAt = (screenPoint: Point): string | undefined => {
    const world = screenToWorld(camera, screenPoint);
    return hitTest(world, targetsAt(world))?.key;
  };

  const hitTargetAt = (screenPoint: Point): HitTarget | undefined => {
    const world = screenToWorld(camera, screenPoint);
    return hitTest(world, targetsAt(world));
  };

  const applyCam = (tctx: CanvasRenderingContext2D, target: HTMLCanvasElement) => {
    const r = ratioFor(target);
    tctx.setTransform(r.x, 0, 0, r.y, 0, 0);
    tctx.translate(camera.offset.x, camera.offset.y);
    tctx.scale(camera.scale, camera.scale);
    return r;
  };

  const paint = (): CanvasFrame => {
    if (destroyed) return { rects: 0, drawn: 0, candidates: 0, overlay: false };
    if (canvas.width !== paintedWidth || canvas.height !== paintedHeight) {
      paintedWidth = canvas.width;
      paintedHeight = canvas.height;
      rewindows();
    }
    const rects = dirtyRects(batch);
    const whole = batch.all;
    if (rects.length === 0 && !whole) {
      return { rects: 0, drawn: 0, candidates: 0, overlay: false };
    }

    if (backend !== undefined) {
      if (backend.lost) return { rects: 0, drawn: 0, candidates: 0, overlay: false };
      try {
        const ratio = ratioFor(canvas);
        const vp = surface();
        const dr = whole ? [visible] : rects;
        let res: { readonly drawn: number; readonly overlay: boolean; readonly needsFull?: boolean | undefined } | undefined;
        let candidates = 0;

        if (retainedGpu && uploadedWindow !== undefined && containsRect(uploadedWindow, visible)) {
          if (uploadedRevision === docRevision) {
            res = backend.render({ elements: [], camera, viewport: vp, ratio, dirtyRects: dr, whole, retained: true });
            if (res.needsFull) res = undefined;
          } else if (!structureDirty && dirtyIds.size > 0) {
            const dirtyEls: T[] = [];
            let patchOk = true;
            for (const id of dirtyIds) {
              const el = document.get(id);
              if (el === undefined || !rectsIntersect(el.bounds, uploadedWindow)) {
                patchOk = false;
                break;
              }
              dirtyEls.push(el);
            }
            if (patchOk) {
              res = backend.render({ elements: dirtyEls, camera, viewport: vp, ratio, dirtyRects: dr, whole, dirtyIds, structureDirty: false });
              if (res.needsFull) {
                res = undefined;
              } else {
                uploadedRevision = docRevision;
                dirtyIds.clear();
              }
            }
          }
        }

        if (res === undefined) {
          const queryWindow =
            retainedGpu && visible.width > 0 && visible.height > 0
              ? { x: visible.x - visible.width * 0.5, y: visible.y - visible.height * 0.5, width: visible.width * 2, height: visible.height * 2 }
              : visible;
          const listed = document.list(queryWindow);
          candidates = listed.length;
          const visibleEls: T[] = [];
          if (retainedGpu) orderOf.clear();
          for (const el of listed) {
            if (rectsIntersect(el.bounds, queryWindow)) {
              visibleEls.push(el);
              if (retainedGpu) orderOf.set(el.id, el.order);
            }
          }
          res = backend.render({ elements: visibleEls, camera, viewport: vp, ratio, dirtyRects: dr, whole });
          uploadedRevision = docRevision;
          uploadedWindow = queryWindow;
          structureDirty = false;
          dirtyIds.clear();
        }

        let overlayDrawn = res.overlay;
        const overlayCanvas = options.overlayCanvas;
        if (overlayCanvas !== undefined && renderer?.drawOverlay !== undefined) {
          const octx = overlayCanvas.getContext("2d");
          if (octx !== null) {
            octx.save();
            try {
              octx.setTransform(1, 0, 0, 1, 0, 0);
              octx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
              applyCam(octx, overlayCanvas);
              renderer.drawOverlay(octx, camera);
              overlayDrawn = true;
            } finally {
              octx.restore();
            }
          }
        }
        return { rects: whole ? 1 : rects.length, drawn: res.drawn, candidates, overlay: overlayDrawn };
      } finally {
        batch = dirtyBatch(visible, options.maxDirtyRects === undefined ? {} : { maxRects: options.maxDirtyRects });
      }
    }

    const r2d = renderer!;
    const c2d = ctx!;
    const claimed = r2d.drawOverlay === undefined ? undefined : r2d.overlayBounds?.();
    const windowWide = r2d.drawOverlay !== undefined && claimed === undefined;
    const toPaint: readonly Rect[] = windowWide ? [visible] : whole ? [visible] : rects;
    const recordAreas = areasStale && toPaint.length === 1 && toPaint[0] === visible;
    measureScale();
    const reach = paintReach();
    let drawn = 0;
    let candidates = 0;

    const drawRegion = (aligned: Rect): void => {
      c2d.clearRect(aligned.x, aligned.y, aligned.width, aligned.height);
      for (const element of document.list(reach > 0 ? outset(aligned, reach) : aligned)) {
        candidates += 1;
        const area = paintArea(element);
        if (intersectRects(area, aligned) === undefined) continue;
        if (recordAreas) areaOf.set(element.id, area);
        c2d.save();
        try {
          r2d.draw(c2d, element, camera);
        } finally {
          c2d.restore();
        }
        drawn += 1;
      }
    };

    c2d.save();
    try {
      const ratio = applyCam(c2d, canvas);

      for (const rect of toPaint) {
        const aligned = alignDirtyRect(rect, camera, ratio);
        c2d.save();
        try {
          c2d.beginPath();
          c2d.rect(aligned.x, aligned.y, aligned.width, aligned.height);
          c2d.clip();
          drawRegion(aligned);
        } finally {
          c2d.restore();
        }
      }
      if (recordAreas) areasStale = false;

      const hasOverlay = r2d.drawOverlay !== undefined;
      if (windowWide) {
        r2d.drawOverlay?.(c2d, camera);
      } else if (hasOverlay) {
        const area = intersectRects(claimed ?? visible, visible);
        if (area !== undefined) {
          const alignedArea = alignDirtyRect(area, camera, ratio);
          const alreadyPainted = !whole && toPaint.some((rect) => containsRect(rect, area));
          c2d.save();
          try {
            c2d.beginPath();
            c2d.rect(alignedArea.x, alignedArea.y, alignedArea.width, alignedArea.height);
            c2d.clip();
            if (!alreadyPainted) drawRegion(alignedArea);
            r2d.drawOverlay?.(c2d, camera);
          } finally {
            c2d.restore();
          }
        }
      }
      return { rects: toPaint.length, drawn, candidates, overlay: hasOverlay };
    } finally {
      c2d.restore();
      batch = dirtyBatch(visible, options.maxDirtyRects === undefined ? {} : { maxRects: options.maxDirtyRects });
    }
  };

  return {
    backendKind: backend?.info.kind ?? "2d",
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
      if (retainedGpu) {
        uploadedRevision = 0;
        structureDirty = true;
        dirtyIds.clear();
      }
      batch = markEverythingDirty(batch);
    },

    invalidateRect(rect: Rect): void {
      if (destroyed) return;
      batch = markDirty(batch, rect);
    },

    invalidateElement(id: string): void {
      if (destroyed) return;
      onElementChange("change", id);
    },

    paint,
    dirty: () => batch,
    window: worldWindow,

    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      unsubscribe();
      observer?.disconnect();
      areaOf.clear();
      orderOf.clear();
      dirtyIds.clear();
      backend?.destroy();
    },
  };
}

/** Creates an engine after autonomously probing and initializing WebGPU, WebGL2, or 2D. */
export async function createCanvasEngineAsync<T extends CanvasElement>(
  options: CanvasAsyncEngineOptions<T>,
): Promise<CanvasEngine<T>> {
  let engine: CanvasEngine<T> | undefined;
  const userOnRestored = options.backendOptions?.onRestored;
  const backendOptions: CanvasBackendOptions = {
    ...options.backendOptions,
    onRestored(event) {
      engine?.invalidate();
      userOnRestored?.(event);
    },
  };
  const backend = await createCanvasBackend(options.canvas, options.gpu, backendOptions);
  engine = createCanvasEngine({ ...options, backend });
  return engine;
}
