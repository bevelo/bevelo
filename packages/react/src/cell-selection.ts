// React lifecycle adapter for logical cell selection. The core binding owns
// selection behavior and DOM facts; this hook owns only scope timing,
// post-commit synchronization, optional active-cell retention, disposal and
// React-readable snapshots.
//
// @experimental — may change in any minor release.

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { bindCellSelection } from "@bevelo/core/cell-selection";
import type { CellSelectionBinding, CellSelectionBindingOptions, CellSelectionChange } from "@bevelo/core/cell-selection";
import type { CellAddress, CellRange } from "@bevelo/core/foundation/cells";
import type { FrameLoop } from "@bevelo/runtime";

export type { CellSelectionBindingOptions, CellSelectionChange } from "@bevelo/core/cell-selection";
export type { CellAddress, CellBounds, CellRange } from "@bevelo/core/foundation/cells";

/** Options for {@link useCellSelection}. */
export interface UseCellSelectionOptions extends CellSelectionBindingOptions {
  /** The grid scope element. Read after each commit, never during render. */
  readonly scope: () => HTMLElement | null;
  /**
   * Keeps the active cell's host representation alive while it is active. In a
   * virtual grid, return the virtualizer's row retention release from here.
   */
  readonly retainActive?: (cell: CellAddress) => (() => void) | void;
}

/** What {@link useCellSelection} returns. */
export interface UseCellSelectionBinding
  extends Pick<CellSelectionBinding, "active" | "range" | "pointerAnchor" | "activate" | "select"> {
  /** The active cell after the latest committed selection change. */
  readonly activeCell: CellAddress | undefined;
  /** The selection rectangle after the latest committed selection change. */
  readonly selectedRange: CellRange | undefined;
}

const EMPTY_SELECTION: CellSelectionChange = { active: undefined, range: undefined };

interface ConnectedScope {
  readonly scope: HTMLElement;
  readonly frame: FrameLoop | undefined;
  readonly ignore: string | undefined;
  readonly reveal: boolean;
  readonly pageRows: boolean;
}

function sameScope(a: ConnectedScope | undefined, b: ConnectedScope): boolean {
  return a !== undefined &&
    a.scope === b.scope &&
    a.frame === b.frame &&
    a.ignore === b.ignore &&
    a.reveal === b.reveal &&
    a.pageRows === b.pageRows;
}

/**
 * Binds logical cell selection to a React-rendered grid. The hook owns binding
 * creation, `sync()` after each commit, optional active-cell retention and
 * disposal. The host still owns data, rendering, editing, clipboard, deletion,
 * fill, validation, persistence and undo.
 */
export function useCellSelection(options: UseCellSelectionOptions): UseCellSelectionBinding {
  const latest = useRef(options);
  const binding = useRef<CellSelectionBinding | undefined>(undefined);
  const connected = useRef<ConnectedScope | undefined>(undefined);
  const [snapshot, setSnapshot] = useState<CellSelectionChange>(EMPTY_SELECTION);

  useLayoutEffect(() => {
    latest.current = options;
    const scope = options.scope();
    if (scope === null) {
      if (connected.current === undefined) return;
      binding.current?.dispose();
      binding.current = undefined;
      connected.current = undefined;
      setSnapshot(EMPTY_SELECTION);
      return;
    }

    const next: ConnectedScope = {
      scope,
      frame: options.frame,
      ignore: options.ignore,
      reveal: options.reveal !== undefined,
      pageRows: options.pageRows !== undefined,
    };
    if (sameScope(connected.current, next)) return;

    binding.current?.dispose();
    binding.current = undefined;
    connected.current = next;
    setSnapshot(EMPTY_SELECTION);

    const pageRows = options.pageRows;
    const bound = bindCellSelection(scope, {
      rows: () => latest.current.rows(),
      columns: () => latest.current.columns(),
      isDisabled: (row, column) => latest.current.isDisabled?.(row, column) === true,
      ...(pageRows === undefined ? {} : { pageRows: () => latest.current.pageRows?.() ?? pageRows() }),
      ...(next.frame === undefined ? {} : { frame: next.frame }),
      ...(next.reveal ? { reveal: (cell: CellAddress) => latest.current.reveal?.(cell) } : {}),
      ...(next.ignore === undefined ? {} : { ignore: next.ignore }),
      disabled: () => latest.current.disabled?.() === true,
      beforeKeydown: (event, active) => latest.current.beforeKeydown?.(event, active) === true,
      change: (state) => {
        setSnapshot(state);
        latest.current.change?.(state);
      },
    });
    binding.current = bound;
  });

  useLayoutEffect(() => () => {
    binding.current?.dispose();
    binding.current = undefined;
    connected.current = undefined;
  }, []);

  useLayoutEffect(() => {
    binding.current?.sync();
  });

  const activeRow = snapshot.active?.row;
  const activeColumn = snapshot.active?.column;
  const retainsActive = options.retainActive !== undefined;
  useLayoutEffect(() => {
    if (!retainsActive || activeRow === undefined || activeColumn === undefined) return;
    return latest.current.retainActive?.({ row: activeRow, column: activeColumn });
  }, [activeRow, activeColumn, retainsActive]);

  const facade = useMemo<Pick<CellSelectionBinding, "active" | "range" | "pointerAnchor" | "activate" | "select">>(() => ({
    active: () => binding.current?.active(),
    range: () => binding.current?.range(),
    pointerAnchor: () => binding.current?.pointerAnchor(),
    activate: (row, column, activateOptions) => binding.current?.activate(row, column, activateOptions),
    select: (range: CellRange | undefined) => binding.current?.select(range),
  }), []);

  return useMemo(() => ({
    ...facade,
    activeCell: snapshot.active,
    selectedRange: snapshot.range,
  }), [facade, snapshot]);
}
