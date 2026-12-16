// Fill-handle gestures for grid-like cells.
//
// The behavior owns the gesture facts that must not diverge between
// collections: pointer identity, the active source, same-column hit tolerance
// for one cell, the area's direction and new cells, the inclusive preview
// range, release fallback and cancellation. The host owns the handle render,
// eligibility, cell values, cloning, coercion, batching, persistence and undo
// grouping.
//
// Internal module: not a public subpath.

import type { FrameLoop } from "@bevelo/runtime";
import { listen } from "@bevelo/runtime/events";

import type { Cleanup } from "../signal";
import { cellBounds } from "../foundation/cells";
import type { CellAddress, CellBounds, CellRange } from "../foundation/cells";
import { reachCellFill } from "../foundation/cell-fill";
import type { CellFillDirection, CellFillReach } from "../foundation/cell-fill";
import { bindPointerSession, cellCount, cellHitAt, cellInGrid, closestPart } from "./shared";

const CELL_SELECTOR = "[data-row][data-col]";
const HANDLE_SELECTOR = "[data-cell-fill-handle]";

/** One completed fill gesture from a single source cell. `range` keeps the drag direction before normalization. */
export interface CellFillCommit {
  readonly source: CellAddress;
  readonly target: CellAddress;
  readonly range: CellRange;
}

/**
 * One completed fill gesture from an area. `range` is the rectangle the fill
 * leaves: the source plus the new cells, normalised. `target` is the pointer
 * cell, clamped to the grid; it need not lie in `fillBounds`.
 */
export interface CellFillAreaCommit extends CellFillCommit {
  /** The source rectangle, normalised. */
  readonly sourceBounds: CellBounds;
  /** The cells the fill adds, normalised. Never clears a cell. */
  readonly fillBounds: CellBounds;
  /** The side the fill extends to. */
  readonly direction: CellFillDirection;
  /** Whether Alt was held at release. */
  readonly altKey: boolean;
}

/** The transient preview of an area fill. */
export interface CellFillAreaPreview {
  /** The rectangle the fill would leave: the source plus the new cells. */
  readonly range: CellRange;
  /** The source rectangle, normalised. */
  readonly sourceBounds: CellBounds;
  /** The cells the fill would add, or undefined while the pointer is inside the source. */
  readonly fillBounds: CellBounds | undefined;
  /** The side the fill would extend to, or undefined while the pointer is inside the source. */
  readonly direction: CellFillDirection | undefined;
  /** Whether Alt is held now. */
  readonly altKey: boolean;
}

interface CellFillCommonOptions {
  /** Logical row count, read per hit so mutations do not rebuild the behavior. */
  readonly rows: () => number;
  /** Logical column count, read per hit. */
  readonly columns: () => number;
  /** Whether input is refused right now, read per press. */
  readonly enabled?: () => boolean;
  /** Shared frame used to resample the hit after host-owned scrolling. */
  readonly frame?: FrameLoop;
  /**
   * Receives a double click on the handle with the source rectangle, once. The
   * host decides how far to fill. Without it a double click is an ordinary press.
   * Pointer events report no click count in Chromium, so the `dblclick` event
   * decides.
   */
  readonly extend?: (source: CellBounds) => void;
}

/** Options for {@link createCellFill} from one source cell, along one column. */
export interface CellFillOptions extends CellFillCommonOptions {
  /** The logical cell whose value may be filled from. */
  readonly source: () => CellAddress | undefined;
  /** The transient inclusive preview range, undefined when no gesture is active. */
  readonly change?: (range: CellRange | undefined) => void;
  /** Receives one completed non-empty fill after the gesture has ended. */
  readonly commit: (fill: CellFillCommit) => void;
}

/**
 * Options for {@link createCellFill} from a rectangle. The fill may go up,
 * down, left or right, one direction per gesture.
 */
export interface CellFillAreaOptions extends CellFillCommonOptions {
  /** The source rectangle, read per press. Undefined refuses the press. */
  readonly area: () => CellRange | undefined;
  /** The preview on every change, including Alt; undefined when the gesture ends. */
  readonly change?: (preview: CellFillAreaPreview | undefined) => void;
  /** Receives one completed fill that adds cells, after the gesture has ended. */
  readonly commit: (fill: CellFillAreaCommit) => void;
}

/** Options for {@link CellFill.bind}. */
export interface CellFillBindOptions {
  /** The cell selector. @default "[data-row][data-col]" */
  readonly cell?: string;
  /** The fill-handle selector. @default "[data-cell-fill-handle]" */
  readonly handle?: string;
}

/** The behavior object {@link createCellFill} returns. */
export interface CellFill {
  /** Reads the transient inclusive preview range imperatively; undefined when no gesture is active. */
  range(): CellRange | undefined;
  /** Wires fill-handle presses inside scope. Virtualized rows need no re-bind. */
  bind(scope: Element | Document, options?: CellFillBindOptions): Cleanup;
  /** Cancels a live gesture without committing. Idempotent. */
  cancel(): void;
  /** Cancels a live gesture and refuses new input. Idempotent. */
  dispose(): void;
}

interface Origin {
  readonly mode: "source" | "area";
  readonly source: CellAddress;
  readonly bounds: CellBounds;
}

interface Session {
  readonly scope: Element | Document;
  readonly doc: Document;
  readonly sel: string;
  readonly pointerId: number;
  readonly button: number;
  readonly mode: "source" | "area";
  readonly source: CellAddress;
  readonly sourceBounds: CellBounds;
  target: CellAddress;
  reach: CellFillReach;
  altKey: boolean;
  x: number;
  y: number;
  stopFrame?: Cleanup;
}

const sameCell = (a: CellAddress, b: CellAddress): boolean => a.row === b.row && a.column === b.column;

const isArea = (options: CellFillOptions | CellFillAreaOptions): options is CellFillAreaOptions => "area" in options;

const rectangleRange = (bounds: CellBounds): CellRange => ({
  anchor: { row: bounds.top, column: bounds.left },
  end: { row: bounds.bottom, column: bounds.right },
});

/** The nearest index inside `count` cells, for a pointer past the grid edge. */
const nearestIndex = (value: number, count: number): number => Math.min(Math.max(value, 0), count - 1);

/** Creates the fill-handle behavior. DOM-free until `bind`. */
export function createCellFill(options: CellFillOptions): CellFill;
export function createCellFill(options: CellFillAreaOptions): CellFill;
export function createCellFill(options: CellFillOptions | CellFillAreaOptions): CellFill {
  let preview: CellRange | undefined;
  const bound = new WeakSet<Element | Document>();
  let session: Session | null = null;
  let disposed = false;

  const shape = (): { rows: number; columns: number } => ({
    rows: cellCount(options.rows()),
    columns: cellCount(options.columns()),
  });

  const publish = (s: Session): void => {
    if (isArea(options)) {
      const next = rectangleRange(s.reach.resultBounds);
      preview = next;
      options.change?.({
        range: next,
        sourceBounds: s.sourceBounds,
        fillBounds: s.reach.fillBounds,
        direction: s.reach.direction,
        altKey: s.altKey,
      });
      return;
    }
    const next: CellRange = { anchor: s.source, end: s.target };
    preview = next;
    options.change?.(next);
  };

  let unbindSession: (() => void) | null = null;

  const endSession = (): void => {
    const s = session;
    if (s === null) return;
    session = null;
    unbindSession?.();
    unbindSession = null;
    s.stopFrame?.();
    preview = undefined;
    options.change?.(undefined);
  };

  const updateTarget = (s: Session): void => {
    const hit = cellHitAt(s.scope, s.x, s.y, s.sel);
    const { rows, columns } = shape();
    if (s.mode === "area") {
      // A pointer that resolves to no cell keeps the last target: the nearest row or column.
      if (hit === undefined || rows === 0 || columns === 0) return;
      const target: CellAddress = {
        row: nearestIndex(hit.row, rows),
        column: nearestIndex(hit.column, columns),
      };
      if (sameCell(target, s.target)) return;
      s.target = target;
      s.reach = reachCellFill(s.sourceBounds, target, s.reach.axis);
      publish(s);
      return;
    }
    if (hit === undefined || hit.column !== s.source.column) return;
    if (!cellInGrid(hit, rows, columns) || sameCell(hit, s.target)) return;
    s.target = hit;
    publish(s);
  };

  const syncAlt = (s: Session, altKey: boolean): void => {
    if (s.mode !== "area" || s.altKey === altKey) return;
    s.altKey = altKey;
    publish(s);
  };

  function onPointerMove(event: Event): void {
    const s = session;
    if (s === null) return;
    const e = event as PointerEvent;
    if (e.pointerId !== s.pointerId) return;
    s.x = e.clientX;
    s.y = e.clientY;
    syncAlt(s, e.altKey);
    updateTarget(s);
    options.frame?.request();
  }

  function onPointerUp(event: Event): void {
    const s = session;
    if (s === null) return;
    const e = event as PointerEvent;
    if (e.pointerId !== s.pointerId || e.button !== s.button) return;
    s.x = e.clientX;
    s.y = e.clientY;
    s.altKey = e.altKey;
    updateTarget(s);
    if (isArea(options)) {
      const { reach, target } = s;
      endSession();
      if (reach.fillBounds === undefined || reach.direction === undefined) return;
      options.commit({
        source: s.source,
        target,
        range: rectangleRange(reach.resultBounds),
        sourceBounds: s.sourceBounds,
        fillBounds: reach.fillBounds,
        direction: reach.direction,
        altKey: e.altKey,
      });
      return;
    }
    const fill: CellFillCommit = {
      source: s.source,
      target: s.target,
      range: { anchor: s.source, end: s.target },
    };
    endSession();
    if (!sameCell(fill.source, fill.target)) options.commit(fill);
  }

  function onPointerCancel(event: Event): void {
    const s = session;
    if (s === null || (event as PointerEvent).pointerId !== s.pointerId) return;
    endSession();
  }

  function onKeyDown(event: Event): void {
    const s = session;
    if (s === null) return;
    const e = event as KeyboardEvent;
    if (e.key === "Escape") {
      e.preventDefault();
      endSession();
      return;
    }
    syncAlt(s, e.altKey);
  }

  function onKeyUp(event: Event): void {
    const s = session;
    if (s === null) return;
    syncAlt(s, (event as KeyboardEvent).altKey);
  }

  const readOrigin = (): Origin | undefined => {
    const { rows, columns } = shape();
    if (isArea(options)) {
      const area = options.area();
      if (area === undefined) return undefined;
      const bounds = cellBounds(area);
      if (
        !cellInGrid({ row: bounds.top, column: bounds.left }, rows, columns) ||
        !cellInGrid({ row: bounds.bottom, column: bounds.right }, rows, columns)
      ) {
        return undefined;
      }
      return { mode: "area", source: area.anchor, bounds };
    }
    const source = options.source();
    if (source === undefined || !cellInGrid(source, rows, columns)) return undefined;
    return { mode: "source", source, bounds: { top: source.row, bottom: source.row, left: source.column, right: source.column } };
  };

  const start = (event: PointerEvent, scope: Element | Document, sel: string, handle: string): boolean => {
    if (closestPart(event.target, handle, scope) === undefined) return false;
    event.stopPropagation();
    if (disposed || session !== null || options.enabled?.() === false) return false;
    if (event.isPrimary === false) return false;
    if (event.pointerType === "mouse" && event.button !== 0) return false;
    const origin = readOrigin();
    if (origin === undefined) return false;

    event.preventDefault();
    const s: Session = {
      scope,
      doc: scope instanceof Document ? scope : scope.ownerDocument,
      sel,
      pointerId: event.pointerId,
      button: event.button,
      mode: origin.mode,
      source: origin.source,
      sourceBounds: origin.bounds,
      target: origin.source,
      reach: reachCellFill(origin.bounds, origin.source, "vertical"),
      altKey: event.altKey,
      x: event.clientX,
      y: event.clientY,
    };
    session = s;
    publish(s);
    unbindSession = bindPointerSession(s.doc, {
      move: onPointerMove,
      up: onPointerUp,
      cancel: onPointerCancel,
      keydown: onKeyDown,
      keyup: onKeyUp,
    });
    const active = s;
    const stopFrame = options.frame?.job({
      kind: "read",
      beat: "input",
      name: "cell-fill-hit",
      run() {
        if (session === active) updateTarget(active);
      },
    });
    if (stopFrame !== undefined) s.stopFrame = stopFrame;
    return true;
  };

  return {
    range: () => preview,
    bind(scope, bindOptions = {}) {
      if (disposed || bound.has(scope)) return () => {};
      bound.add(scope);
      const sel = bindOptions.cell ?? CELL_SELECTOR;
      const handle = bindOptions.handle ?? HANDLE_SELECTOR;
      let pressedHandle = false;
      const onPointerDown = (event: Event): void => {
        if (typeof PointerEvent === "undefined" || !(event instanceof PointerEvent)) return;
        pressedHandle = closestPart(event.target, handle, scope) !== undefined;
        start(event, scope, sel, handle);
      };
      // The second press decides, not the dblclick target: the browser reports the
      // element both releases landed on, which is not the handle while the handle is
      // hidden by a preview.
      const onDoubleClick = (): void => {
        const onHandle = pressedHandle;
        pressedHandle = false;
        if (!onHandle || disposed || session !== null || options.enabled?.() === false || options.extend === undefined) return;
        const origin = readOrigin();
        if (origin !== undefined) options.extend(origin.bounds);
      };
      const stopDown = listen(scope, "pointerdown", onPointerDown);
      const stopDouble = listen(scope, "dblclick", onDoubleClick);
      return () => {
        stopDown();
        stopDouble();
        bound.delete(scope);
        if (session?.scope === scope) endSession();
      };
    },
    cancel: endSession,
    dispose() {
      if (disposed) return;
      disposed = true;
      endSession();
    },
  };
}
