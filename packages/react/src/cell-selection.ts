// React lifecycle adapter for logical cell selection. The core binding owns
// selection behavior and DOM facts; this hook owns scope timing, post-commit
// synchronization, active-cell retention, disposal and the subscription
// boundary a host uses when it genuinely renders one selection fact.
//
// @experimental — may change in any minor release.

import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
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
  /**
   * Subscribes to committed selection changes. The listener rereads the stable
   * `active()` or `range()` snapshot it needs; visual cell attributes are
   * already owned by the core binding.
   */
  subscribe(listener: () => void): () => void;
}

const EMPTY_SELECTION: CellSelectionChange = { active: undefined, range: undefined };

interface ConnectedScope {
  readonly scope: HTMLElement;
  readonly frame: FrameLoop | undefined;
  readonly ignore: string | undefined;
  readonly reveal: boolean;
  readonly pageRows: boolean;
}

interface SelectionStore {
  active: CellAddress | undefined;
  range: CellRange | undefined;
  readonly listeners: Set<() => void>;
}

interface ActiveRetention {
  readonly cell: CellAddress;
  readonly release: (() => void) | undefined;
}

function sameScope(a: ConnectedScope | undefined, b: ConnectedScope): boolean {
  return a !== undefined &&
    a.scope === b.scope &&
    a.frame === b.frame &&
    a.ignore === b.ignore &&
    a.reveal === b.reveal &&
    a.pageRows === b.pageRows;
}

function sameCell(a: CellAddress | undefined, b: CellAddress | undefined): boolean {
  return a?.row === b?.row && a?.column === b?.column;
}

function sameRange(a: CellRange | undefined, b: CellRange | undefined): boolean {
  return sameCell(a?.anchor, b?.anchor) && sameCell(a?.end, b?.end);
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
  const store = useRef<SelectionStore | undefined>(undefined);
  const retention = useRef<ActiveRetention | undefined>(undefined);
  if (store.current === undefined) {
    store.current = { active: undefined, range: undefined, listeners: new Set() };
  }
  const stateStore = store.current;

  const emit = (): void => {
    for (const listener of stateStore.listeners) listener();
  };

  const releaseRetention = (): void => {
    retention.current?.release?.();
    retention.current = undefined;
  };

  const reconcileRetention = (): void => {
    const active = stateStore.active;
    const retain = latest.current.retainActive;
    if (active === undefined || retain === undefined) {
      releaseRetention();
      return;
    }
    if (sameCell(retention.current?.cell, active)) return;
    releaseRetention();
    retention.current = { cell: active, release: retain(active) ?? undefined };
  };

  const writeStore = (state: CellSelectionChange): void => {
    if (!sameCell(stateStore.active, state.active)) stateStore.active = state.active;
    if (!sameRange(stateStore.range, state.range)) stateStore.range = state.range;
    reconcileRetention();
    emit();
  };

  const publish = (state: CellSelectionChange): void => {
    writeStore(state);
    latest.current.change?.(state);
  };

  useLayoutEffect(() => {
    latest.current = options;
    reconcileRetention();
    const scope = options.scope();
    if (scope === null) {
      if (connected.current === undefined) return;
      binding.current?.dispose();
      binding.current = undefined;
      connected.current = undefined;
      writeStore(EMPTY_SELECTION);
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
    writeStore(EMPTY_SELECTION);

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
      focusTarget: (cell, element) => latest.current.focusTarget?.(cell, element) ?? null,
      change: publish,
    });
    binding.current = bound;
  });

  useLayoutEffect(() => () => {
    binding.current?.dispose();
    binding.current = undefined;
    connected.current = undefined;
    writeStore(EMPTY_SELECTION);
  }, []);

  useLayoutEffect(() => {
    binding.current?.sync();
  });

  return useMemo<UseCellSelectionBinding>(() => ({
    active: () => stateStore.active,
    range: () => stateStore.range,
    pointerAnchor: () => binding.current?.pointerAnchor(),
    activate: (row, column, activateOptions) => binding.current?.activate(row, column, activateOptions),
    select: (range: CellRange | undefined, active?: CellAddress) => binding.current?.select(range, active),
    subscribe(listener) {
      stateStore.listeners.add(listener);
      return () => {
        stateStore.listeners.delete(listener);
      };
    },
  }), [stateStore]);
}

/** Subscribes only to the active cell. Range extensions do not rerender the consumer when active is unchanged. */
export function useCellSelectionActive(selection: UseCellSelectionBinding): CellAddress | undefined {
  return useSyncExternalStore(selection.subscribe, selection.active, selection.active);
}

/** Subscribes only to the selection rectangle. Consumers that need no rendered range do not pay for pointer-range frequency. */
export function useCellSelectionRange(selection: UseCellSelectionBinding): CellRange | undefined {
  return useSyncExternalStore(selection.subscribe, selection.range, selection.range);
}
