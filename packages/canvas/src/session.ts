// The session: the engine, the tools and the selection, joined into one object a host drives.
//
// A host hands the session its document, its renderer and its canvas, plus two host policies: how
// to make an id, and how to turn a tool's intent into its own element. The session does the rest:
// converts pointer coordinates, dispatches each event to the active tool, keeps the selection, and
// keeps the overlay's painted area in step with what the tools changed.
//
// Three things it deliberately does not do:
//
// - It attaches no DOM listener. The host attaches them to the canvas, because the host knows
//   which element is focused and which pointer events it wants. The session is then testable with
//   no DOM at all, and an unmount cannot leave a listener behind on `window`.
// - It owns no frame loop. The host calls `engine.paint()`. Each event does mark what it changed
//   dirty, so the next `paint` has the work to do.
// - It keeps no history. Selection is session state, and the document is the only thing an undo
//   would have to revert (the design document leaves that to the document layer).
//
// @experimental — the session is the tool layer's entry point; its options may grow with the tools.

import { screenToWorld } from "@ui-kit/core";
import type { Camera, Rect } from "@ui-kit/core";
import { createCanvasEngine } from "./engine";
import type { CanvasEngine } from "./engine";
import { composeRenderer, unionPainted } from "./compose";
import { createToolRegistry, SELECT_TOOL_ID } from "./registry";
import type { CanvasToolRegistry } from "./registry";
import { orderAfter } from "./order";
import { canvasTools } from "./tools";
import type { CanvasKeyEvent, CanvasPointerEvent, ToolContext, ToolEngine, ToolFactory, ToolIntent, ToolView } from "./tool";
import type { SelectionView } from "./tool";
import type { CanvasDocument, CanvasEditableDocument, CanvasElement, CanvasRenderer } from "./types";

/** The DOM pointer fields a session reads. Structural, so a test can pass a plain object. */
export interface PointerLike {
  readonly clientX: number;
  readonly clientY: number;
  readonly pointerId: number;
  readonly button: number;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

/** Where the canvas sits on the page: its border box's origin and its border widths. */
export interface SurfaceBox {
  readonly left: number;
  readonly top: number;
  readonly borderLeft: number;
  readonly borderTop: number;
}

/** A tool to register, with the keys that select it. */
export interface ToolRegistration<T extends CanvasElement = CanvasElement> {
  readonly factory: ToolFactory<T>;
  readonly keys?: readonly string[];
}

/** What {@link createCanvasSession} takes. */
export interface CanvasSessionOptions<T extends CanvasElement = CanvasElement> {
  /** The document the tools write through. Must accept inserts and deletes. */
  readonly document: CanvasEditableDocument<T>;
  /** The host's own paint: draw, and optionally drawOverlay / overlayBounds for host state. */
  readonly renderer: CanvasRenderer<T>;
  readonly canvas: HTMLCanvasElement;
  readonly camera?: Camera;
  readonly maxDirtyRects?: number;
  /** Host policy: a fresh id per created element that never repeats for the document's life. */
  readonly newId: () => string;
  /** Host policy: maps an intent to the host's element. Must return the given id and order, with bounds equal to intent.bounds. */
  readonly shape: (intent: ToolIntent, id: string, order: string) => T;
  /** Optional. Chooses the order key for a new element. Defaults to orderAfter(last key in list over the default world rect). */
  readonly nextOrder?: (document: CanvasDocument<T>) => string;
  /** Defaults to canvasTools with its default keys. */
  readonly tools?: readonly ToolRegistration<T>[];
}

/** A session: the engine and tool registry a host drives, and the event entry points. */
export interface CanvasSession<T extends CanvasElement = CanvasElement> {
  readonly engine: CanvasEngine<T>;
  readonly tools: CanvasToolRegistry<T>;
  readonly selection: SelectionView;
  /** Converts a DOM-like pointer to world and screen coordinates (subtracting the surface box and its border), then dispatches it to the active tool. */
  pointer(phase: "down" | "move" | "up" | "cancel", event: PointerLike, surface: SurfaceBox): void;
  /**
   * Dispatch order: Escape, then the active tool's onKeyDown, then tool shortcuts when no ctrl/meta/alt is held, then Delete/Backspace deletes the selection. Returns true when consumed.
   *
   * "Consumed" means the key changed something: a cancelled gesture, a cleared selection, a tool that took the key, a tool that switched, or a deletion. A key that did nothing returns false, so the host can still handle it.
   */
  keyDown(event: CanvasKeyEvent): boolean;
  /** Releases the engine. Terminal. The session attaches no listeners of its own, so there are none to remove. */
  destroy(): void;
}

/** The world window the default order reads its last key over: the window canvas-board used. */
const WORLD: Rect = { x: -1e9, y: -1e9, width: 2e9, height: 2e9 };

/** Whether two boxes are the same numbers, field for field. The shape check uses exact equality. */
function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/**
 * Creates a session over a document and a canvas.
 *
 * Throws when the tool list does not register `select`, because `select` is the fallback every
 * other tool returns to, and a session without it has no state it can always be in.
 */
export function createCanvasSession<T extends CanvasElement>(options: CanvasSessionOptions<T>): CanvasSession<T> {
  const { document, canvas, newId, shape } = options;
  let destroyed = false;
  // The selected ids in selection order. Stale ids are filtered when read, and pruned on removes.
  let selected: string[] = [];

  const liveSelection = (): string[] => selected.filter((id) => document.has(id));

  const selection: SelectionView = {
    ids: () => liveSelection(),
    has: (id: string) => selected.includes(id) && document.has(id),
  };

  // Prunes on every remove. Reads already filter, so this only keeps the stored list short.
  const unsubscribe = document.subscribe((change) => {
    if (change.kind !== "remove") return;
    selected = liveSelection();
  });

  // The overlay is composed over the host's renderer. Its view and active tool are read at paint
  // time, through closures that reach `engine` and `registry` once both exist.
  const overlay = composeRenderer<T>(
    options.renderer,
    (): ToolView<T> => ({ document, camera: engine.camera(), selection }),
    () => registry.activeTool(),
  );

  const engine = createCanvasEngine<T>({
    document,
    renderer: overlay.renderer,
    canvas,
    ...(options.camera === undefined ? {} : { camera: options.camera }),
    ...(options.maxDirtyRects === undefined ? {} : { maxDirtyRects: options.maxDirtyRects }),
  });

  // The engine's read-side members a tool may use: the five the tool layer's type names.
  const toolEngine: ToolEngine<T> = {
    hitAt: engine.hitAt,
    hitTargetAt: engine.hitTargetAt,
    camera: engine.camera,
    setCamera: engine.setCamera,
    invalidateRect: engine.invalidateRect,
  };

  /** The order a new element gets when the host gave no policy: after the last one in the world window. */
  const defaultOrder = (): string => {
    const all = document.list(WORLD);
    return orderAfter(all[all.length - 1]?.order);
  };

  const create = (intent: ToolIntent): string => {
    const id = newId();
    const order = options.nextOrder === undefined ? defaultOrder() : options.nextOrder(document);
    const element = shape(intent, id, order);
    // The host owns the element's shape, but not its place in the tool layer's bookkeeping: the
    // id and order the session chose are the ones the element must carry, and the bounds the tool
    // computed are the ones the engine will cull and dirty by.
    if (element.id !== id || element.order !== order) {
      throw new Error(`createCanvasSession: shape must return the id "${id}" and order "${order}" it was given`);
    }
    if (!sameRect(element.bounds, intent.bounds)) {
      throw new Error(`createCanvasSession: shape returned bounds that differ from the ${intent.kind} intent's bounds`);
    }
    document.insert(element);
    return id;
  };

  const select = (ids: readonly string[], mode: "replace" | "toggle"): void => {
    const resolved = ids.filter((id) => document.has(id));
    if (mode === "replace") {
      selected = [...new Set(resolved)];
      return;
    }
    for (const id of resolved) {
      selected = selected.includes(id) ? selected.filter((other) => other !== id) : [...selected, id];
    }
  };

  /** A fresh context for one moment. Tools may not keep it, so every call builds a new one. */
  const contextFor = (): ToolContext<T> => ({
    document,
    camera: engine.camera(),
    selection,
    engine: toolEngine,
    create,
    select,
  });

  /**
   * Re-marks the overlay's area after something changed.
   *
   * The area that was on screen (`painted`) and the area it now covers (`current`) both need
   * repainting: the first to erase it, the second to draw it. A whole-window area on either side
   * is the window.
   */
  const refreshOverlay = (): void => {
    const was = overlay.painted();
    const now = overlay.current();
    if (was === undefined || now === undefined) {
      engine.invalidate();
      return;
    }
    engine.invalidateRect(unionPainted([was, now]));
  };

  const registry = createToolRegistry<T>({
    context: contextFor,
    changed: refreshOverlay,
  });

  for (const registration of options.tools ?? canvasTools<T>()) {
    registry.register(registration.factory, registration.keys ?? []);
  }
  if (!registry.ids().includes(SELECT_TOOL_ID)) {
    throw new Error(`createCanvasSession: the tool list must register "${SELECT_TOOL_ID}", the fallback tool`);
  }
  registry.start();

  const pointer = (phase: "down" | "move" | "up" | "cancel", event: PointerLike, surface: SurfaceBox): void => {
    if (destroyed) return;
    const screen = {
      x: event.clientX - surface.left - surface.borderLeft,
      y: event.clientY - surface.top - surface.borderTop,
    };
    const detail: CanvasPointerEvent = {
      world: screenToWorld(engine.camera(), screen),
      screen,
      pointerId: event.pointerId,
      button: event.button,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
    };
    const tool = registry.activeTool();
    try {
      if (phase === "down") tool.onPointerDown?.(contextFor(), detail);
      else if (phase === "move") tool.onPointerMove?.(contextFor(), detail);
      else if (phase === "up") tool.onPointerUp?.(contextFor(), detail);
      else tool.cancel?.(contextFor());
    } finally {
      // Even a tool that throws may have changed something; the area it touched is repainted.
      refreshOverlay();
    }
  };

  const keyDown = (event: CanvasKeyEvent): boolean => {
    if (destroyed) return false;
    try {
      if (event.key === "Escape") {
        // Escape first: a gesture in progress is cancelled, and only with nothing to cancel does
        // it clear the selection.
        if (registry.activeTool().cancel?.(contextFor())) return true;
        if (liveSelection().length === 0) return false;
        selected = [];
        return true;
      }
      if (registry.activeTool().onKeyDown?.(contextFor(), event)) return true;
      if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        const shortcut = registry.bound(event.key);
        if (shortcut !== undefined) {
          registry.use(shortcut);
          return true;
        }
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        const ids = liveSelection();
        if (ids.length === 0) return false;
        selected = [];
        for (const id of ids) document.delete(id);
        return true;
      }
      return false;
    } finally {
      refreshOverlay();
    }
  };

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    unsubscribe();
    engine.destroy();
    selected = [];
  };

  return {
    engine,
    tools: {
      register: (factory: ToolFactory<T>, keys?: readonly string[]) => registry.register(factory, keys),
      unregister: (id: string) => registry.unregister(id),
      use: (id: string) => registry.use(id),
      current: () => registry.current(),
      ids: () => registry.ids(),
    },
    selection,
    pointer,
    keyDown,
    destroy,
  };
}
