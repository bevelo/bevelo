// The cell rectangle: drag from one cell to another, select the box.
//
// `createCellRange` owns only the *selection rect* — the anchor cell, the
// cell the pointer currently covers, and the `CellRange` between them.
// The maths (`cellBounds`, TSV copy/paste) lives in
// `foundation/cells`; focus movement stays with `engines/grid`; marking
// the covered cells is the host's render, fed by the `range` signal.
//
// Cells are found by `[data-row][data-col]` inside the bound scope —
// index attributes, not DOM order, so a virtualized grid whose rows
// mount and unmount keeps honest coordinates. During the drag the cell
// under the pointer resolves through `elementFromPoint` (one native
// call per move, not a hit-test of every cell). When the host passes the
// shared frame its scroller uses, the same hit is resampled once per frame,
// so the host owns reveal and scrolling without learning the gesture's
// internals.
//
// Internal module: not a public subpath.

import type { FrameLoop } from "@bevelo/runtime";

import { atom } from "../signal";
import type { Cleanup, ReadonlySignal } from "../signal";
import type { AttrSink } from "../attaching";
import type { CellAddress, CellRange } from "../foundation/cells";
import { cellBounds } from "../foundation/cells";
import { directAttrs } from "./shared";

const CELL_SELECTOR = "[data-row][data-col]";

const markerElement = (scope: Element | Document): Element =>
  scope instanceof Element ? scope : scope.documentElement;

/** Why a range change fired: a pointer gesture, or the host replacing it programmatically. */
export type CellRangeChangeCause = "gesture" | "program";

/** Options for {@link createCellRange}. */
export interface CellRangeOptions {
  /**
   * The current range on every change. Release keeps the selection;
   * `clear()` fires with `undefined`. `cause` is `"gesture"` for pointer
   * input and `"program"` when the host replaces the range.
   */
  readonly change?: (range: CellRange | undefined, cause: CellRangeChangeCause) => void;
  /** Whether input is refused right now, read per press. */
  readonly disabled?: () => boolean;
  /**
   * The shared frame the host's virtualizer or scroller already uses. Passing it
   * lets an active gesture resample the stationary hit after those rows scroll;
   * without it the behavior still hit-tests every pointer move.
   */
  readonly frame?: FrameLoop;
}

/** Options for {@link CellRangeBehaviour.bind}. */
export interface CellRangeBindOptions {
  /** The cell selector. @default "[data-row][data-col]" */
  readonly cell?: string;
  /** Where the transient `data-cell-range` marker goes while a drag runs.
   * Default: direct writes. `attach()` passes `restoringAttrs()`. */
  readonly attrs?: AttrSink;
}

/** The behaviour object {@link createCellRange} returns. */
export interface CellRangeBehaviour {
  /** The selection rectangle; `undefined` when nothing is selected. */
  readonly range: ReadonlySignal<CellRange | undefined>;
  /** The cell the current gesture started from, while it runs. */
  readonly anchor: ReadonlySignal<CellAddress | undefined>;
  /**
   * Wires press-drag-release to every cell under `scope`. Cells resolve
   * lazily inside each gesture, so virtualized rows need no re-bind.
   * Returns the cleanup.
   */
  bind(scope: Element | Document, options?: CellRangeBindOptions): Cleanup;
  /**
   * Replaces the selection programmatically and fires `change(range, "program")`.
   * A live gesture is settled first; the host replacement is the resting state.
   */
  select(next: CellRange | undefined): void;
  /** Drops the selection and fires `change(undefined, "program")`. */
  clear(): void;
  /** Releases internal state and any live gesture. Idempotent. */
  dispose(): void;
}

interface Session {
  readonly scope: Element | Document;
  readonly doc: Document;
  readonly sink: AttrSink;
  readonly sel: string;
  /** The pointer and button that started the drag; only they may move or end it. */
  readonly pointerId: number;
  readonly button: number;
  anchor: CellAddress;
  end: CellAddress;
  x: number;
  y: number;
  stopFrame?: Cleanup;
}

/** The address a cell element carries, or undefined for a non-cell. */
function addressOf(element: Element | null): CellAddress | undefined {
  if (element === null) {
    return undefined;
  }
  const row = element.getAttribute("data-row");
  const column = element.getAttribute("data-col");
  if (row === null || column === null) {
    return undefined;
  }
  const r = Number(row);
  const c = Number(column);
  if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0) {
    return undefined;
  }
  return { row: r, column: c };
}

/**
 * Creates the cell-range behaviour. DOM-free until `bind` — safe inside
 * `setup()` during `describe()` (SSR) and inside `create()` before mount.
 */
export function createCellRange(options: CellRangeOptions = {}): CellRangeBehaviour {
  const range = atom<CellRange | undefined>(undefined);
  const anchor = atom<CellAddress | undefined>(undefined);
  const bound = new WeakSet<Element | Document>();
  let session: Session | null = null;
  let disposed = false;

  const cellAt = (x: number, y: number, scope: Element | Document, sel: string): CellAddress | undefined => {
    const doc = scope instanceof Document ? scope : scope.ownerDocument;
    const hit = doc.elementFromPoint?.(x, y) ?? null;
    if (hit === null) {
      return undefined;
    }
    const cell = hit.closest(sel);
    if (cell === null) {
      return undefined;
    }
    // The hit must live inside the bound scope, not a neighbouring grid.
    if (scope instanceof Element && !scope.contains(cell)) {
      return undefined;
    }
    return addressOf(cell);
  };

  const publish = (s: Session): void => {
    const next: CellRange = { anchor: s.anchor, end: s.end };
    range.set(next);
    anchor.set(s.anchor);
    options.change?.(next, "gesture");
  };

  let marker: { scope: Element | Document; sink: AttrSink } | undefined;

  const endSession = (): void => {
    const s = session;
    if (s === null) {
      return;
    }
    session = null;
    s.doc.removeEventListener("pointermove", onPointerMove, true);
    s.doc.removeEventListener("pointerup", onPointerUp, true);
    s.doc.removeEventListener("pointercancel", onPointerCancel, true);
    s.stopFrame?.();
    s.sink.set(markerElement(s.scope), "data-cell-range", rangeAttr(s.anchor, s.end));
    anchor.set(undefined);
    // The selection persists after release — only the gesture state clears.
  };

  const updateEnd = (s: Session): void => {
    const cell = cellAt(s.x, s.y, s.scope, s.sel);
    if (cell !== undefined && (cell.row !== s.end.row || cell.column !== s.end.column)) {
      s.end = cell;
      publish(s);
      s.sink.set(markerElement(s.scope), "data-cell-range", rangeAttr(s.anchor, s.end));
    }
  };

  function onPointerMove(event: Event): void {
    const s = session;
    if (s === null) {
      return;
    }
    const e = event as PointerEvent;
    if (e.pointerId !== s.pointerId) {
      return;
    }
    s.x = e.clientX;
    s.y = e.clientY;
    updateEnd(s);
    options.frame?.request();
  }

  function onPointerUp(event: Event): void {
    const s = session;
    if (s === null) {
      return;
    }
    const e = event as PointerEvent;
    if (e.pointerId !== s.pointerId || e.button !== s.button) {
      return;
    }
    s.x = e.clientX;
    s.y = e.clientY;
    updateEnd(s);
    endSession();
  }

  function onPointerCancel(event: Event): void {
    const s = session;
    if (s === null) {
      return;
    }
    if ((event as PointerEvent).pointerId !== s.pointerId) {
      return;
    }
    // A cancelled gesture keeps the last published range — like swipe, the
    // honest resting state is what was already shown.
    session = null;
    s.doc.removeEventListener("pointermove", onPointerMove, true);
    s.doc.removeEventListener("pointerup", onPointerUp, true);
    s.doc.removeEventListener("pointercancel", onPointerCancel, true);
    s.stopFrame?.();
    s.sink.set(markerElement(s.scope), "data-cell-range", rangeAttr(s.anchor, s.end));
    anchor.set(undefined);
  }

  const start = (event: PointerEvent, scope: Element | Document, sel: string, sink: AttrSink): boolean => {
    if (disposed || session !== null || options.disabled?.() === true) {
      return false;
    }
    if (event.isPrimary === false) {
      return false;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return false;
    }
    const target = event.target;
    if (!(target instanceof Element)) {
      return false;
    }
    const cell = target.closest(sel);
    if (cell === null || (scope instanceof Element && !scope.contains(cell))) {
      return false;
    }
    const first = addressOf(cell);
    if (first === undefined) {
      return false;
    }
    // Shift extends the existing selection from its anchor; a plain press
    // starts a fresh one.
    let anchorCell = first;
    let endCell = first;
    const existing = range();
    if (event.shiftKey && existing !== undefined) {
      anchorCell = existing.anchor;
    }
    const s: Session = {
      scope,
      doc: scope instanceof Document ? scope : scope.ownerDocument,
      sink,
      sel,
      pointerId: event.pointerId,
      button: event.button,
      anchor: anchorCell,
      end: endCell,
      x: event.clientX,
      y: event.clientY,
    };
    session = s;
    marker = { scope, sink };
    publish(s);
    s.sink.set(markerElement(scope), "data-cell-range", rangeAttr(anchorCell, endCell));
    s.doc.addEventListener("pointermove", onPointerMove, true);
    s.doc.addEventListener("pointerup", onPointerUp, true);
    s.doc.addEventListener("pointercancel", onPointerCancel, true);
    const active = s;
    const stopFrame = options.frame?.job({
      kind: "read",
      beat: "input",
      name: "cell-range-hit",
      run() {
        if (session === active) updateEnd(active);
      },
    });
    if (stopFrame !== undefined) s.stopFrame = stopFrame;
    return true;
  };

  const selectRange = (next: CellRange | undefined): void => {
    if (session !== null) {
      endSession();
    }
    range.set(next);
    anchor.set(undefined);
    options.change?.(next, "program");
    if (marker !== undefined) {
      marker.sink.set(
        markerElement(marker.scope),
        "data-cell-range",
        next === undefined ? undefined : rangeAttr(next.anchor, next.end),
      );
      if (next === undefined) marker = undefined;
    }
  };

  return {
    range,
    anchor,
    bind(scope, bindOptions = {}) {
      if (disposed || bound.has(scope)) {
        return () => {};
      }
      bound.add(scope);
      const sel = bindOptions.cell ?? CELL_SELECTOR;
      const sink = bindOptions.attrs ?? directAttrs;
      const onPointerDown = (event: Event): void => {
        if (typeof PointerEvent === "undefined" || !(event instanceof PointerEvent)) {
          return;
        }
        start(event, scope, sel, sink);
      };
      scope.addEventListener("pointerdown", onPointerDown, true);
      return () => {
        scope.removeEventListener("pointerdown", onPointerDown, true);
        if (session !== null && session.scope === scope) {
          endSession();
        }
        sink.restore?.();
      };
    },
    select: selectRange,
    clear() {
      selectRange(undefined);
    },
    dispose() {
      disposed = true;
      if (session !== null) {
        endSession();
      }
      range.set(undefined);
      anchor.set(undefined);
    },
  };
}

function rangeAttr(a: CellAddress, b: CellAddress): string {
  const box = cellBounds({ anchor: a, end: b });
  return `${box.top}:${box.left}-${box.bottom}:${box.right}`;
}
