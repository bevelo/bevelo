// The DOM binding for logical cell selection. The engine owns active/anchor/end
// facts and `createCellRange` owns pointer input; this binding owns the document
// facts neither pure behavior can own: one tab stop, selection attributes,
// keyboard wiring, focus tracking, virtual reveal retry and teardown.
//
// Internal module: not a public subpath.

import type { FrameLoop } from "@bevelo/runtime";

import type { CellAddress, CellRange } from "../foundation/cells";
import { cellBounds } from "../foundation/cells";
import { createCellSelection } from "../engines/cell-selection";
import { createCellRange } from "../interactions/cell-range";
import { cellAddressOf, closestPart, isRtl, isTextEntryTarget } from "../interactions/shared";
import type { Cleanup } from "../signal";

const CELL_SELECTOR = "[data-row][data-col]";
const FOCUS_RETRY_LIMIT = 4;

/** The logical selection facts after one binding-owned change. */
export interface CellSelectionChange {
  readonly active: CellAddress | undefined;
  readonly range: CellRange | undefined;
}

/** Options for {@link bindCellSelection}. */
export interface CellSelectionBindingOptions {
  /** How many rows the logical grid has right now. */
  readonly rows: () => number;
  /** How many columns the logical grid has right now. */
  readonly columns: () => number;
  /** Cells keyboard movement may not land on. */
  readonly isDisabled?: (row: number, column: number) => boolean;
  /** How many rows PageUp/PageDown move. */
  readonly pageRows?: () => number;
  /** The shared frame used by the host's virtualizer or scroller. */
  readonly frame?: FrameLoop;
  /** Reveals a logical cell whose element is not mounted. */
  readonly reveal?: (cell: CellAddress) => void;
  /**
   * Maps a mounted gridcell to the element that should receive DOM focus.
   * Return null to use the gridcell itself.
   */
  readonly focusTarget?: (cell: CellAddress, element: HTMLElement) => HTMLElement | null;
  /**
   * Controls matching this selector neither start rectangle gestures nor activate
   * or reclaim cell-selection focus.
   */
  readonly ignore?: string;
  /** Whether pointer input is refused right now, read per press. */
  readonly disabled?: () => boolean;
  /**
   * Host keyboard interception before selection movement. Return true when the
   * key was consumed by an editor, picker or other type-specific behavior.
   */
  readonly beforeKeydown?: (event: KeyboardEvent, active: CellAddress | undefined) => boolean;
  /** Called after the logical selection changes. */
  readonly change?: (state: CellSelectionChange) => void;
}

/** The handle returned by {@link bindCellSelection}. */
export interface CellSelectionBinding {
  /** The keyboard interaction cell, or undefined before activation. */
  active(): CellAddress | undefined;
  /** The directional selection rectangle, collapsed to one cell when active. */
  range(): CellRange | undefined;
  /** The cell a pointer rectangle gesture started from, while that gesture runs. */
  pointerAnchor(): CellAddress | undefined;
  /** Activates one cell and optionally moves DOM focus to it. */
  activate(row: number, column: number, options?: { readonly focus?: boolean }): CellAddress | undefined;
  /**
   * Replaces the selection programmatically; `undefined` clears it. `active`
   * defaults to the range anchor, matching a press-started rectangle.
   */
  select(range: CellRange | undefined, active?: CellAddress): void;
  /** Rewrites tab stops and selection attributes on mounted cells. */
  sync(): void;
  /** Removes listeners and releases the composed behaviors. */
  dispose(): void;
}

/**
 * Binds logical cell selection to a grid whose mounted cells carry `data-row`
 * and `data-col`. The host keeps data, rendering, editing, clipboard and
 * business keyboard behavior; this binding owns only selection's DOM facts.
 */
export function bindCellSelection(scope: HTMLElement, options: CellSelectionBindingOptions): CellSelectionBinding {
  const engine = createCellSelection({
    rows: options.rows,
    columns: options.columns,
    ...(options.isDisabled === undefined ? {} : { isDisabled: options.isDisabled }),
    ...(options.pageRows === undefined ? {} : { pageRows: options.pageRows }),
  });

  let disposed = false;
  let stopFocusRetry: Cleanup | undefined;

  const cellElement = (cell: CellAddress): HTMLElement | null =>
    scope.querySelector<HTMLElement>(`${CELL_SELECTOR}[data-row="${String(cell.row)}"][data-col="${String(cell.column)}"]`);

  const state = (): CellSelectionChange => ({ active: engine.active(), range: engine.range() });

  const write = (): void => {
    const active = engine.active();
    const range = engine.range();
    const bounds = range === undefined ? undefined : cellBounds(range);
    const elements = scope.querySelectorAll<HTMLElement>(CELL_SELECTOR);
    let fallback: CellAddress | undefined;
    if (active === undefined) {
      for (const element of elements) {
        const address = cellAddressOf(element);
        if (address !== undefined && options.isDisabled?.(address.row, address.column) !== true) {
          fallback = address;
          break;
        }
      }
    }
    const tabStop = active ?? fallback ?? { row: 0, column: 0 };
    for (const element of elements) {
      const address = cellAddressOf(element);
      if (address === undefined) continue;
      const inRange =
        bounds !== undefined &&
        address.row >= bounds.top &&
        address.row <= bounds.bottom &&
        address.column >= bounds.left &&
        address.column <= bounds.right;
      element.tabIndex = address.row === tabStop.row && address.column === tabStop.column ? 0 : -1;
      element.toggleAttribute("data-active-cell", active !== undefined && active.row === address.row && active.column === address.column);
      element.toggleAttribute("data-in-range", inRange);
      element.setAttribute("aria-selected", inRange ? "true" : "false");
    }
  };

  const publish = (): void => {
    write();
    options.change?.(state());
  };

  const cancelFocusRetry = (): void => {
    stopFocusRetry?.();
    stopFocusRetry = undefined;
  };

  const focusElement = (cell: CellAddress, element: HTMLElement, preventScroll = false): void => {
    const target = options.focusTarget?.(cell, element) ?? element;
    target.focus(preventScroll ? { preventScroll: true } : undefined);
  };

  const focusCell = (cell: CellAddress): void => {
    cancelFocusRetry();
    const mounted = cellElement(cell);
    if (mounted !== null) {
      focusElement(cell, mounted);
      return;
    }
    scope.focus({ preventScroll: true });
    options.reveal?.(cell);
    const frame = options.frame;
    if (frame === undefined || options.reveal === undefined) return;
    frame.request();
    let attempts = 0;
    let stop = (): void => {};
    stop = frame.job({
      kind: "write",
      beat: "commit",
      name: "cell-selection-focus-retry",
      run() {
        if (disposed) {
          stop();
          return;
        }
        write();
        const target = cellElement(cell);
        if (target !== null) {
          focusElement(cell, target);
          stop();
          if (stopFocusRetry === stop) stopFocusRetry = undefined;
          return;
        }
        attempts += 1;
        if (attempts >= FOCUS_RETRY_LIMIT) {
          stop();
          if (stopFocusRetry === stop) stopFocusRetry = undefined;
          return;
        }
        frame.request();
      },
    });
    stopFocusRetry = stop;
  };

  const range = createCellRange({
    ...(options.frame === undefined ? {} : { frame: options.frame }),
    ...(options.disabled === undefined ? {} : { disabled: options.disabled }),
    change(next, cause) {
      if (cause === "program") return;
      if (next === undefined) engine.clear();
      else engine.select(next);
      publish();
    },
  });
  const releaseRange = range.bind(scope, {
    cell: CELL_SELECTOR,
    ...(options.ignore === undefined ? {} : { ignore: options.ignore }),
  });

  const syncPointerRange = (): void => {
    range.select(engine.range());
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (disposed || event.defaultPrevented || isTextEntryTarget(event.target)) return;
    const active = engine.active();
    if (options.beforeKeydown?.(event, active) === true) return;
    const handled = engine.key(event.key, {
      shift: event.shiftKey,
      ctrl: event.ctrlKey,
      meta: event.metaKey,
      alt: event.altKey,
      rtl: isRtl(scope),
    });
    if (!handled) return;
    event.preventDefault();
    syncPointerRange();
    publish();
    const next = engine.active();
    if (next !== undefined) focusCell(next);
  };

  const ignored = (target: EventTarget | null): boolean =>
    target instanceof Element && options.ignore !== undefined && closestPart(target, options.ignore, scope) !== undefined;

  const onFocusIn = (event: FocusEvent): void => {
    if (disposed || engine.active() !== undefined || !(event.target instanceof Element) || ignored(event.target)) return;
    const target = event.target.closest(CELL_SELECTOR);
    if (target === null || !scope.contains(target)) return;
    const address = cellAddressOf(target);
    if (address === undefined) return;
    engine.activate(address.row, address.column);
    syncPointerRange();
    publish();
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (disposed || isTextEntryTarget(event.target) || ignored(event.target)) return;
    const active = engine.active();
    if (active === undefined) return;
    const mounted = cellElement(active);
    if (mounted !== null) focusElement(active, mounted, true);
  };

  scope.addEventListener("keydown", onKeyDown);
  scope.addEventListener("focusin", onFocusIn);
  scope.addEventListener("pointerup", onPointerUp);
  write();

  return {
    active: () => engine.active(),
    range: () => engine.range(),
    pointerAnchor: () => range.anchor(),
    activate(row, column, activateOptions = {}) {
      const landed = engine.activate(row, column);
      if (landed === undefined) return undefined;
      syncPointerRange();
      publish();
      if (activateOptions.focus === true) focusCell(landed);
      return landed;
    },
    select(next, active) {
      if (next === undefined) engine.clear();
      else engine.select(next, active);
      syncPointerRange();
      publish();
    },
    sync: write,
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelFocusRetry();
      scope.removeEventListener("keydown", onKeyDown);
      scope.removeEventListener("focusin", onFocusIn);
      scope.removeEventListener("pointerup", onPointerUp);
      releaseRange();
      range.dispose();
    },
  };
}
