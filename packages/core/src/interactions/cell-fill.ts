// Fill-handle gestures for grid-like cells.
//
// The behavior owns the gesture facts that must not diverge between
// collections: pointer identity, the active source cell, same-column hit
// tolerance, the inclusive preview range, release fallback and cancellation.
// The host owns the handle render, eligibility, cell values, cloning,
// coercion, batching, persistence and undo grouping.
//
// Internal module: not a public subpath.

import type { FrameLoop } from "@bevelo/runtime";

import type { Cleanup } from "../signal";
import type { CellAddress, CellRange } from "../foundation/cells";
import { cellHitAt, closestPart } from "./shared";

const CELL_SELECTOR = "[data-row][data-col]";
const HANDLE_SELECTOR = "[data-cell-fill-handle]";

/** One completed fill gesture. `range` keeps the drag direction before normalization. */
export interface CellFillCommit {
  readonly source: CellAddress;
  readonly target: CellAddress;
  readonly range: CellRange;
}

/** Options for {@link createCellFill}. */
export interface CellFillOptions {
  /** Logical row count, read per hit so mutations do not rebuild the behavior. */
  readonly rows: () => number;
  /** Logical column count, read per hit. */
  readonly columns: () => number;
  /** The logical cell whose value may be filled from. */
  readonly source: () => CellAddress | undefined;
  /** Whether input is refused right now, read per press. */
  readonly enabled?: () => boolean;
  /** The transient inclusive preview range, undefined when no gesture is active. */
  readonly change?: (range: CellRange | undefined) => void;
  /** Shared frame used to resample the hit after host-owned scrolling. */
  readonly frame?: FrameLoop;
  /** Receives one completed non-empty fill after the gesture has ended. */
  readonly commit: (fill: CellFillCommit) => void;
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

interface Session {
  readonly scope: Element | Document;
  readonly doc: Document;
  readonly sel: string;
  readonly pointerId: number;
  readonly button: number;
  readonly source: CellAddress;
  target: CellAddress;
  x: number;
  y: number;
  stopFrame?: Cleanup;
}

const countOf = (value: number): number => (Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0);

const inGrid = (cell: CellAddress, rows: number, columns: number): boolean =>
  cell.row >= 0 && cell.row < rows && cell.column >= 0 && cell.column < columns;

const sameCell = (a: CellAddress, b: CellAddress): boolean => a.row === b.row && a.column === b.column;

/** Creates the fill-handle behavior. DOM-free until `bind`. */
export function createCellFill(options: CellFillOptions): CellFill {
  let preview: CellRange | undefined;
  const bound = new WeakSet<Element | Document>();
  let session: Session | null = null;
  let disposed = false;

  const shape = (): { rows: number; columns: number } => ({
    rows: countOf(options.rows()),
    columns: countOf(options.columns()),
  });

  const publish = (s: Session): void => {
    const next: CellRange = { anchor: s.source, end: s.target };
    preview = next;
    options.change?.(next);
  };

  const endSession = (): void => {
    const s = session;
    if (s === null) return;
    session = null;
    s.doc.removeEventListener("pointermove", onPointerMove, true);
    s.doc.removeEventListener("pointerup", onPointerUp, true);
    s.doc.removeEventListener("pointercancel", onPointerCancel, true);
    s.doc.removeEventListener("keydown", onKeyDown, true);
    s.stopFrame?.();
    preview = undefined;
    options.change?.(undefined);
  };

  const updateTarget = (s: Session): void => {
    const hit = cellHitAt(s.scope, s.x, s.y, s.sel);
    if (hit === undefined || hit.column !== s.source.column) return;
    const { rows, columns } = shape();
    if (!inGrid(hit, rows, columns) || sameCell(hit, s.target)) return;
    s.target = hit;
    publish(s);
  };

  function onPointerMove(event: Event): void {
    const s = session;
    if (s === null) return;
    const e = event as PointerEvent;
    if (e.pointerId !== s.pointerId) return;
    s.x = e.clientX;
    s.y = e.clientY;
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
    updateTarget(s);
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
    if ((event as KeyboardEvent).key !== "Escape") return;
    event.preventDefault();
    endSession();
  }

  const start = (event: PointerEvent, scope: Element | Document, sel: string, handle: string): boolean => {
    if (closestPart(event.target, handle, scope) === undefined) return false;
    event.stopPropagation();
    if (disposed || session !== null || options.enabled?.() === false) return false;
    if (event.isPrimary === false) return false;
    if (event.pointerType === "mouse" && event.button !== 0) return false;
    const source = options.source();
    const { rows, columns } = shape();
    if (source === undefined || !inGrid(source, rows, columns)) return false;

    event.preventDefault();
    const s: Session = {
      scope,
      doc: scope instanceof Document ? scope : scope.ownerDocument,
      sel,
      pointerId: event.pointerId,
      button: event.button,
      source,
      target: source,
      x: event.clientX,
      y: event.clientY,
    };
    session = s;
    publish(s);
    s.doc.addEventListener("pointermove", onPointerMove, true);
    s.doc.addEventListener("pointerup", onPointerUp, true);
    s.doc.addEventListener("pointercancel", onPointerCancel, true);
    s.doc.addEventListener("keydown", onKeyDown, true);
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
      const onPointerDown = (event: Event): void => {
        if (typeof PointerEvent === "undefined" || !(event instanceof PointerEvent)) return;
        start(event, scope, sel, handle);
      };
      scope.addEventListener("pointerdown", onPointerDown);
      return () => {
        scope.removeEventListener("pointerdown", onPointerDown);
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
