// Shared operation composition for grid-like cell selections. The individual
// clipboard, deletion and fill behaviors keep their own geometry; this binding
// owns their common selection plumbing, lifecycle ordering and gesture-driven
// autoscroll. Cell data, property types, validation, persistence and undo stay
// host-owned.
//
// Internal module: not a public subpath.

import { startAutoscroll, scrollerOf } from "@bevelo/runtime";
import type { AutoscrollPolicy, FrameLoop, Point, Scroller } from "@bevelo/runtime";

import { cellBounds } from "../foundation/cells";
import type { CellAddress, CellRange } from "../foundation/cells";
import type { Cleanup } from "../signal";
import { createCellClipboard } from "../interactions/cell-clipboard";
import type { CellClipboardEvent, CellClipboardOptions } from "../interactions/cell-clipboard";
import { createCellDeletion } from "../interactions/cell-deletion";
import type { CellDeletionEvent, CellDeletionOptions } from "../interactions/cell-deletion";
import { createCellFill } from "../interactions/cell-fill";
import type { CellFill, CellFillAreaOptions, CellFillOptions } from "../interactions/cell-fill";
import { cellAddressOf } from "../interactions/shared";

/** The selection facts cell operations share. */
export interface CellOperationsSelection {
  /** The logical active cell, or undefined when the grid has none. */
  readonly active: () => CellAddress | undefined;
  /** The current logical selection rectangle. */
  readonly range: () => CellRange | undefined;
  /** Replaces the logical selection after a multi-cell paste. */
  readonly select?: (range: CellRange) => void;
  /** The active pointer-rectangle anchor, while that gesture runs. */
  readonly pointerAnchor: () => CellAddress | undefined;
}

/** Clipboard behavior options after shared grid and selection facts are supplied by the composition. */
export type CellClipboardOperationOptions = Omit<CellClipboardOptions, "rows" | "columns" | "active" | "range" | "select">;

/** Deletion behavior options after shared grid and selection facts are supplied by the composition. */
export type CellDeletionOperationOptions = Omit<CellDeletionOptions, "rows" | "columns" | "active" | "range">;

/** Fill behavior options after shared grid, selection and frame facts are supplied by the composition. */
export type CellFillOperationOptions = Omit<CellFillOptions, "rows" | "columns" | "source" | "frame">;

/** Area fill options after shared grid and frame facts are supplied by the composition. */
export type CellFillAreaOperationOptions = Omit<CellFillAreaOptions, "rows" | "columns" | "frame">;

/** Autoscroll customization for {@link bindCellOperations}. */
export interface CellOperationsAutoscrollOptions {
  /** Edge velocity policy. Defaults to the runtime autoscroll policy. */
  readonly policy?: AutoscrollPolicy;
  /** Scrollers that may move for a gesture. Defaults to the grid scope itself. */
  readonly scrollers?: (scope: HTMLElement) => readonly Scroller[];
}

/** Options for {@link bindCellOperations}. */
export interface CellOperationsOptions {
  /** Logical row count, read per operation. */
  readonly rows: () => number;
  /** Logical column count, read per operation. */
  readonly columns: () => number;
  /** Selection facts shared by clipboard, deletion, fill and autoscroll. */
  readonly selection: CellOperationsSelection;
  /** Shared frame used by fill hit resampling and autoscroll. */
  readonly frame?: FrameLoop;
  /** Clipboard capability. Omit it to leave copy/paste unbound. */
  readonly clipboard?: CellClipboardOperationOptions;
  /** Delete/Backspace capability. Omit it to leave deletion unbound. */
  readonly deletion?: CellDeletionOperationOptions;
  /** Fill-handle capability. Omit it to leave fill input unbound. */
  readonly fill?: CellFillOperationOptions;
  /** Area fill capability, instead of `fill`. Omit it to keep the single-cell fill. */
  readonly fillArea?: CellFillAreaOperationOptions;
  /** Pointer-rectangle and fill autoscroll. Requires `frame`. */
  readonly autoscroll?: CellOperationsAutoscrollOptions;
}

/** The handle returned by {@link bindCellOperations}. */
export interface CellOperationsBinding {
  /** Handles one copy event through the composed clipboard behavior. */
  copyEvent(event: CellClipboardEvent): boolean;
  /** Handles one paste event through the composed clipboard behavior. */
  pasteEvent(event: CellClipboardEvent): boolean;
  /** Handles one deletion key event through the composed deletion behavior. */
  deleteEvent(event: CellDeletionEvent): boolean;
  /** The transient fill preview, or undefined when no fill gesture is active. */
  fillRange(): CellRange | undefined;
  /** Cancels a live fill gesture without committing. */
  cancelFill(): void;
  /** Reapplies transient operation attributes after the host renders virtual rows. */
  sync(): void;
  /** Stops autoscroll, removes listeners and disposes the composed behaviors. Idempotent. */
  dispose(): void;
}

/**
 * Binds the shared cell operations to one grid scope. Capability objects are
 * structural: changing whether clipboard, deletion, fill or autoscroll exists
 * should recreate the binding rather than mutate it in place.
 */
export function bindCellOperations(scope: HTMLElement, options: CellOperationsOptions): CellOperationsBinding {
  if (options.autoscroll !== undefined && options.frame === undefined) {
    throw new TypeError("bindCellOperations: autoscroll requires frame");
  }

  const cleanups: Cleanup[] = [];
  const writeFillPreview = (range: CellRange | undefined): void => {
    const bounds = range === undefined ? undefined : cellBounds(range);
    for (const element of scope.querySelectorAll<HTMLElement>("[data-row][data-col]")) {
      const address = cellAddressOf(element);
      const inPreview =
        bounds !== undefined &&
        address !== undefined &&
        address.row >= bounds.top &&
        address.row <= bounds.bottom &&
        address.column >= bounds.left &&
        address.column <= bounds.right;
      element.toggleAttribute("data-in-fill-preview", inPreview);
    }
  };
  const clipboard = options.clipboard === undefined
    ? undefined
    : createCellClipboard({
        rows: options.rows,
        columns: options.columns,
        active: options.selection.active,
        range: options.selection.range,
        ...(options.selection.select === undefined ? {} : { select: options.selection.select }),
        ...options.clipboard,
      });
  const deletion = options.deletion === undefined
    ? undefined
    : createCellDeletion({
        rows: options.rows,
        columns: options.columns,
        active: options.selection.active,
        range: options.selection.range,
        ...options.deletion,
      });
  const fillInput = options.fill;
  const fillAreaInput = options.fillArea;
  if (fillInput !== undefined && fillAreaInput !== undefined) {
    throw new TypeError("bindCellOperations: pass fill or fillArea, not both");
  }
  const frame = options.frame === undefined ? {} : { frame: options.frame };
  const fill: CellFill | undefined = fillAreaInput !== undefined
    ? createCellFill({
        rows: options.rows,
        columns: options.columns,
        ...frame,
        ...fillAreaInput,
        change: (preview) => {
          writeFillPreview(preview?.range);
          fillAreaInput.change?.(preview);
        },
      })
    : fillInput === undefined
      ? undefined
      : createCellFill({
          rows: options.rows,
          columns: options.columns,
          source: options.selection.active,
          ...frame,
          ...fillInput,
          change: (range) => {
            writeFillPreview(range);
            fillInput.change?.(range);
          },
        });

  if (clipboard !== undefined) {
    const release = clipboard.bind(scope);
    cleanups.push(() => {
      release();
      clipboard.dispose();
    });
  }
  if (deletion !== undefined) {
    const release = deletion.bind(scope);
    cleanups.push(() => {
      release();
      deletion.dispose();
    });
  }
  if (fill !== undefined) {
    const release = fill.bind(scope);
    cleanups.push(() => {
      release();
      fill.dispose();
    });
  }

  let point: Point | null = null;
  let trackedPointerId: number | undefined;
  let tracking = false;
  const doc = scope.ownerDocument;
  const gestureActive = (): boolean =>
    options.selection.pointerAnchor() !== undefined || fill?.range() !== undefined;

  const stopTracking = (): void => {
    if (!tracking) return;
    tracking = false;
    trackedPointerId = undefined;
    point = null;
    doc.removeEventListener("pointermove", onPointerMove, true);
    doc.removeEventListener("pointerup", onPointerEnd, true);
    doc.removeEventListener("pointercancel", onPointerEnd, true);
  };

  function onPointerMove(event: Event): void {
    if (!(event instanceof PointerEvent) || event.pointerId !== trackedPointerId) return;
    point = { x: event.clientX, y: event.clientY };
    if (gestureActive()) options.frame?.request();
  }

  function onPointerEnd(event: Event): void {
    if (!(event instanceof PointerEvent) || event.pointerId !== trackedPointerId) return;
    stopTracking();
  }

  const onPointerDown = (event: Event): void => {
    if (!(event instanceof PointerEvent) || event.isPrimary === false) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (tracking) stopTracking();
    trackedPointerId = event.pointerId;
    point = { x: event.clientX, y: event.clientY };
    tracking = true;
    doc.addEventListener("pointermove", onPointerMove, true);
    doc.addEventListener("pointerup", onPointerEnd, true);
    doc.addEventListener("pointercancel", onPointerEnd, true);
  };

  if (options.autoscroll !== undefined && options.frame !== undefined) {
    scope.addEventListener("pointerdown", onPointerDown);
    cleanups.push(() => {
      scope.removeEventListener("pointerdown", onPointerDown);
      stopTracking();
    });
    const stop = startAutoscroll({
      frame: options.frame,
      pointer: () => (gestureActive() ? point : null),
      scrollers: () => options.autoscroll?.scrollers?.(scope) ?? [scrollerOf(scope)],
      ...(options.autoscroll.policy === undefined ? {} : { policy: options.autoscroll.policy }),
    });
    cleanups.push(stop);
  }

  let disposed = false;
  return {
    copyEvent: (event) => clipboard?.copyEvent(event) === true,
    pasteEvent: (event) => clipboard?.pasteEvent(event) === true,
    deleteEvent: (event) => deletion?.deleteEvent(event) === true,
    fillRange: () => fill?.range(),
    cancelFill: () => fill?.cancel(),
    sync() {
      if (fill !== undefined) writeFillPreview(fill.range());
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const cleanup of [...cleanups].reverse()) cleanup();
      if (fill !== undefined) writeFillPreview(undefined);
    },
  };
}
