// A column resize session: pointer and keyboard input on one separator, the
// transient width while it moves, and the DOM preview. The host owns the
// committed column widths and the table layout; this module owns only the
// gesture and its accessibility state.
//
// Internal module: the public subpath is ../column-resize.ts.

import { notifyListeners } from "@bevelo/runtime/store";
import {
  directionOfElement,
  refreshResizableCursor,
  registerResizableHandle,
  resizableCursor,
  trackResizableDrag,
} from "@bevelo/dom";

/** Which logical column edge the separator moves. */
export type ColumnResizeEdge = "start" | "end";

/** Why the width changed. */
export type ColumnResizeReason = "drag" | "step-key";

/** Details passed to column-resize callbacks. */
export interface ColumnResizeDetails {
  readonly reason: ColumnResizeReason;
  readonly event?: Event | undefined;
  /** True for the final restoration input after Escape cancels a drag. */
  readonly canceled?: boolean;
}

/** Options for one column's separator. */
export interface ColumnResizeOptions {
  /** The committed width in CSS pixels. */
  readonly width: number;
  /** The smallest width in CSS pixels. Default 0. */
  readonly min?: number;
  /** The largest width in CSS pixels. Default `Number.MAX_SAFE_INTEGER`. */
  readonly max?: number;
  /** One arrow-key step in CSS pixels. Default 10. */
  readonly step?: number;
  /** One Shift+arrow step in CSS pixels. Default 50. */
  readonly largeStep?: number;
  /** Refuses pointer and keyboard input and removes the separator from the tab path. */
  readonly disabled?: boolean;
  /** The logical edge moved by the separator. Default "end". */
  readonly edge?: ColumnResizeEdge;
  /** Whether the session draws its own preview line while dragging. Default true. */
  readonly preview?: boolean;
  /** The table or grid surface the preview line is clipped to. */
  readonly surface?: () => HTMLElement | null | undefined;
  /** Hears every transient width. A host that keeps the built-in drag preview can ignore drag inputs. */
  readonly onInput?: (width: number, details: ColumnResizeDetails) => void;
  /** Hears the final width once when a gesture ends. */
  readonly onCommit?: (width: number, details: ColumnResizeDetails) => void;
}

/** The elements a session binds. `column` is the header cell whose logical edge moves. */
export interface ColumnResizeElements {
  readonly handle: HTMLElement;
  readonly column: HTMLElement;
}

/** The state a renderer or test can read. */
export interface ColumnResizeState {
  readonly width: number;
  readonly min: number;
  readonly max: number;
  readonly active: boolean;
  readonly dragging: boolean;
  readonly disabled: boolean;
}

/** One column-resize session. */
export interface ColumnResizeSession {
  attach(elements: ColumnResizeElements): () => void;
  update(options: ColumnResizeOptions): void;
  get(): ColumnResizeState;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}

interface Bounds {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly largeStep: number;
}

interface Drag {
  readonly startWidth: number;
  readonly startX: number;
  readonly direction: number;
  readonly line: HTMLElement | null;
  readonly restorePosition: (() => void) | null;
  readonly lineStartX: number;
  readonly surfaceLeft: number;
  readonly surfaceScrollLeft: number;
  stop: () => void;
}

const KEY_STEPS = /* @__PURE__ */ new Set(["ArrowLeft", "ArrowRight", "Home", "End"]);

function finite(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function boundsOf(options: ColumnResizeOptions): Bounds {
  const min = Math.max(0, finite(options.min, 0));
  const max = Math.max(min, finite(options.max, Number.MAX_SAFE_INTEGER));
  return {
    min,
    max,
    step: Math.max(1, finite(options.step, 10)),
    largeStep: Math.max(1, finite(options.largeStep, 50)),
  };
}

function clamp(width: number, bounds: Bounds): number {
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(width)));
}

function edgeDirection(edge: ColumnResizeEdge, rtl: boolean): number {
  return (edge === "end" ? 1 : -1) * (rtl ? -1 : 1);
}

function cursorDirection(edge: ColumnResizeEdge, rtl: boolean): boolean {
  return rtl !== (edge === "start");
}

function writePreview(line: HTMLElement, x: number): void {
  line.style.transform = `translate3d(${String(x)}px, 0, 0)`;
}

/** Creates one session. No DOM is touched until `attach`. */
export function createColumnResize(initial: ColumnResizeOptions): ColumnResizeSession {
  let options = initial;
  let bounds = boundsOf(initial);
  let handle: HTMLElement | null = null;
  let column: HTMLElement | null = null;
  let detach: (() => void) | null = null;
  let drag: Drag | null = null;
  let keys: { readonly startWidth: number; event?: Event | undefined } | null = null;
  let listeners = new Set<() => void>();
  let state: ColumnResizeState = {
    width: clamp(initial.width, bounds),
    min: bounds.min,
    max: bounds.max,
    active: false,
    dragging: false,
    disabled: initial.disabled === true,
  };

  const notify = (): void => {
    notifyListeners(listeners);
  };

  const setState = (next: Partial<ColumnResizeState>): void => {
    const merged = { ...state, ...next };
    if (
      merged.width === state.width &&
      merged.min === state.min &&
      merged.max === state.max &&
      merged.active === state.active &&
      merged.dragging === state.dragging &&
      merged.disabled === state.disabled
    ) {
      return;
    }
    state = merged;
    notify();
  };

  const writeAttributes = (): void => {
    if (handle === null) return;
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-orientation", "vertical");
    handle.setAttribute("aria-valuemin", String(Math.round(state.min)));
    handle.setAttribute("aria-valuemax", String(Math.round(state.max)));
    handle.setAttribute("aria-valuenow", String(Math.round(state.width)));
    handle.setAttribute("data-column-resize-handle", "");
    handle.tabIndex = state.disabled ? -1 : 0;
    handle.toggleAttribute("data-disabled", state.disabled);
    handle.toggleAttribute("data-active", state.active);
  };

  const input = (width: number, details: ColumnResizeDetails): void => {
    if (width === state.width) return;
    setState({ width });
    writeAttributes();
    options.onInput?.(width, details);
    if (handle !== null) refreshResizableCursor(handle.ownerDocument);
  };

  const markActive = (active: boolean, dragging: boolean): void => {
    setState({ active, dragging });
    writeAttributes();
    column?.toggleAttribute("data-column-resizing", active);
    const surface = options.surface?.();
    surface?.toggleAttribute("data-column-resizing", active);
  };

  const clearPreview = (current: Drag): void => {
    current.line?.remove();
    current.restorePosition?.();
  };

  const finishDrag = (event: PointerEvent | undefined, canceled: boolean): void => {
    const current = drag;
    if (current === null) return;
    drag = null;
    clearPreview(current);
    if (canceled) {
      input(current.startWidth, { reason: "drag", event, canceled: true });
    } else if (state.width !== current.startWidth) {
      options.onCommit?.(state.width, { reason: "drag", event });
    }
    markActive(false, false);
  };

  const beginDrag = (event: PointerEvent, release: () => void): void => {
    if (handle === null || column === null || state.disabled) {
      release();
      return;
    }
    const rtl = directionOfElement(column) === "rtl";
    const edge = options.edge ?? "end";
    const direction = edgeDirection(edge, rtl);
    const startWidth = clamp(options.width, bounds);
    const columnRect = column.getBoundingClientRect();
    const edgeViewportX = edge === "end" ? (rtl ? columnRect.left : columnRect.right) : (rtl ? columnRect.right : columnRect.left);
    const surface = options.surface?.() ?? null;
    let line: HTMLElement | null = null;
    let restorePosition: (() => void) | null = null;
    let surfaceLeft = 0;
    let surfaceScrollLeft = 0;
    const doc = handle.ownerDocument;

    if (surface !== null && options.preview !== false) {
      const surfaceRect = surface.getBoundingClientRect();
      surfaceLeft = surfaceRect.left + surface.clientLeft;
      surfaceScrollLeft = surface.scrollLeft;
      const inlinePosition = surface.style.position;
      if (doc.defaultView?.getComputedStyle(surface).position === "static") {
        surface.style.position = "relative";
        restorePosition = () => {
          surface.style.position = inlinePosition;
        };
      }
      line = doc.createElement("div");
      line.setAttribute("data-column-resize-preview", "");
      line.setAttribute("aria-hidden", "true");
      line.style.position = "absolute";
      line.style.left = "0";
      line.style.top = "0";
      line.style.width = "1px";
      line.style.height = `${String(Math.max(surface.scrollHeight, surfaceRect.height))}px`;
      line.style.pointerEvents = "none";
      surface.append(line);
    }

    const current: Drag = {
      startWidth,
      startX: event.clientX,
      direction,
      line,
      restorePosition,
      lineStartX: edgeViewportX,
      surfaceLeft,
      surfaceScrollLeft,
      stop: () => {},
    };

    if (line !== null) writePreview(line, edgeViewportX - surfaceLeft + surfaceScrollLeft);
    setState({ width: startWidth });
    writeAttributes();
    markActive(true, true);

    current.stop = trackResizableDrag(handle, event, {
      onMove: (sample) => {
        const width = clamp(startWidth + (sample.x - current.startX) * direction, bounds);
        const applied = (width - startWidth) * direction;
        if (line !== null) writePreview(line, current.lineStartX + applied - surfaceLeft + surfaceScrollLeft);
        input(width, { reason: "drag", event: sample.event });
      },
      onEnd: (end, canceled) => {
        finishDrag(end, canceled);
        release();
      },
    });
    drag = current;
  };

  const commitKeys = (event?: Event): void => {
    const held = keys;
    if (held === null) return;
    keys = null;
    if (state.width !== held.startWidth) {
      options.onCommit?.(state.width, { reason: "step-key", event: event ?? held.event });
    }
    markActive(false, false);
  };

  const keyDown = (event: KeyboardEvent): void => {
    if (handle === null || column === null || state.disabled || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!KEY_STEPS.has(event.key)) return;
    const rtl = directionOfElement(column) === "rtl";
    const direction = edgeDirection(options.edge ?? "end", rtl);
    let width: number | null = null;
    if (event.key === "Home") {
      width = bounds.min;
    } else if (event.key === "End") {
      width = bounds.max;
    } else {
      const keyDirection = event.key === "ArrowRight" ? 1 : -1;
      width = state.width + keyDirection * direction * (event.shiftKey ? bounds.largeStep : bounds.step);
    }
    const next = clamp(width, bounds);
    event.preventDefault();
    if (next === state.width) return;
    keys ??= { startWidth: clamp(options.width, bounds), event };
    markActive(true, false);
    input(next, { reason: "step-key", event });
    event.preventDefault();
  };

  return {
    attach(elements) {
      detach?.();
      handle = elements.handle;
      column = elements.column;
      writeAttributes();
      const target = {
        el: elements.handle,
        root: () => options.surface?.() ?? elements.column,
        axis: () => (state.disabled ? undefined : ("x" as const)),
        cursor: () =>
          resizableCursor(
            { now: state.width, min: state.min, max: state.max },
            "horizontal",
            cursorDirection(options.edge ?? "end", directionOfElement(elements.column) === "rtl"),
          ),
        start: beginDrag,
        hover: (hovered: boolean) => {
          elements.handle.toggleAttribute("data-hovering", hovered);
        },
      };
      const unregister = registerResizableHandle(target);
      const keyup = (event: KeyboardEvent): void => {
        if (KEY_STEPS.has(event.key)) commitKeys(event);
      };
      const focusout = (event: FocusEvent): void => commitKeys(event);
      elements.handle.addEventListener("keydown", keyDown);
      elements.handle.addEventListener("keyup", keyup);
      elements.handle.addEventListener("focusout", focusout);
      let detached = false;
      const cleanup = (): void => {
        if (detached) return;
        detached = true;
        unregister();
        elements.handle.removeEventListener("keydown", keyDown);
        elements.handle.removeEventListener("keyup", keyup);
        elements.handle.removeEventListener("focusout", focusout);
        drag?.stop();
        commitKeys();
        elements.handle.removeAttribute("data-column-resize-handle");
        elements.handle.removeAttribute("data-hovering");
        elements.column.removeAttribute("data-column-resizing");
        if (handle === elements.handle) handle = null;
        if (column === elements.column) column = null;
        if (detach === cleanup) detach = null;
      };
      detach = cleanup;
      return cleanup;
    },
    update(next) {
      options = next;
      bounds = boundsOf(next);
      const width = clamp(next.width, bounds);
      if (drag === null && keys === null) {
        setState({ width, min: bounds.min, max: bounds.max, disabled: next.disabled === true });
      } else {
        setState({ min: bounds.min, max: bounds.max, disabled: next.disabled === true });
      }
      writeAttributes();
    },
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      detach?.();
      listeners.clear();
    },
  };
}
