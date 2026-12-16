// React lifecycle adapter for composed cell operations. The core binding owns
// clipboard, deletion, fill and autoscroll composition; this hook owns only
// scope timing, structural rebinding, latest callbacks and disposal.
//
// @experimental — may change in any minor release.

import { useLayoutEffect, useMemo, useRef } from "react";
import { bindCellOperations } from "@bevelo/core/cell-operations";
import type { CellOperationsBinding, CellOperationsOptions } from "@bevelo/core/cell-operations";
import { scrollerOf } from "@bevelo/runtime";
import type { FrameLoop } from "@bevelo/runtime";

export type {
  CellClipboardOperationOptions,
  CellDeletionOperationOptions,
  CellFillAreaOperationOptions,
  CellFillOperationOptions,
  CellOperationsAutoscrollOptions,
  CellOperationsBinding,
  CellOperationsOptions,
  CellOperationsSelection,
} from "@bevelo/core/cell-operations";

/** Options for {@link useCellOperations}. */
export interface UseCellOperationsOptions extends CellOperationsOptions {
  /** The grid scope element. Read after each commit, never during render. */
  readonly scope: () => HTMLElement | null;
}

/** What {@link useCellOperations} returns. Imperative methods are stable across renders. */
export type UseCellOperationsBinding = Pick<
  CellOperationsBinding,
  "copyEvent" | "pasteEvent" | "deleteEvent" | "fillRange" | "cancelFill"
>;

interface ConnectedOperations {
  readonly scope: HTMLElement;
  readonly frame: FrameLoop | undefined;
  readonly clipboard: boolean;
  readonly clipboardWrite: boolean;
  readonly deletion: boolean;
  readonly fill: boolean;
  readonly fillExtend: boolean;
  readonly fillArea: boolean;
  readonly fillAreaExtend: boolean;
  readonly autoscroll: boolean;
  readonly autoscrollScrollers: boolean;
  readonly policyThreshold: number | undefined;
  readonly policyMaxSpeed: number | undefined;
  readonly selectionSelect: boolean;
}

function connection(scope: HTMLElement, options: UseCellOperationsOptions): ConnectedOperations {
  return {
    scope,
    frame: options.frame,
    clipboard: options.clipboard !== undefined,
    clipboardWrite: options.clipboard?.write !== undefined,
    deletion: options.deletion !== undefined,
    fill: options.fill !== undefined,
    fillExtend: options.fill?.extend !== undefined,
    fillArea: options.fillArea !== undefined,
    fillAreaExtend: options.fillArea?.extend !== undefined,
    autoscroll: options.autoscroll !== undefined,
    autoscrollScrollers: options.autoscroll?.scrollers !== undefined,
    policyThreshold: options.autoscroll?.policy?.threshold,
    policyMaxSpeed: options.autoscroll?.policy?.maxSpeed,
    selectionSelect: options.selection.select !== undefined,
  };
}

function sameConnection(a: ConnectedOperations | undefined, b: ConnectedOperations): boolean {
  return a !== undefined &&
    a.scope === b.scope &&
    a.frame === b.frame &&
    a.clipboard === b.clipboard &&
    a.clipboardWrite === b.clipboardWrite &&
    a.deletion === b.deletion &&
    a.fill === b.fill &&
    a.fillExtend === b.fillExtend &&
    a.fillArea === b.fillArea &&
    a.fillAreaExtend === b.fillAreaExtend &&
    a.autoscroll === b.autoscroll &&
    a.autoscrollScrollers === b.autoscrollScrollers &&
    a.policyThreshold === b.policyThreshold &&
    a.policyMaxSpeed === b.policyMaxSpeed &&
    a.selectionSelect === b.selectionSelect;
}

/**
 * Binds clipboard, deletion, fill and gesture-driven autoscroll to a
 * React-rendered grid. Capability presence is structural; callback
 * implementations are read latest. The host still owns data, property types,
 * editing, validation, persistence and undo.
 */
export function useCellOperations(options: UseCellOperationsOptions): UseCellOperationsBinding {
  const latest = useRef(options);
  const binding = useRef<CellOperationsBinding | undefined>(undefined);
  const connected = useRef<ConnectedOperations | undefined>(undefined);

  useLayoutEffect(() => {
    latest.current = options;
    const scope = options.scope();
    if (scope === null) {
      if (connected.current === undefined) return;
      binding.current?.dispose();
      binding.current = undefined;
      connected.current = undefined;
      return;
    }

    const next = connection(scope, options);
    if (sameConnection(connected.current, next)) return;

    binding.current?.dispose();
    connected.current = next;

    const clipboard = options.clipboard;
    const deletion = options.deletion;
    const fill = options.fill;
    const fillArea = options.fillArea;
    const autoscroll = options.autoscroll;
    binding.current = bindCellOperations(scope, {
      rows: () => latest.current.rows(),
      columns: () => latest.current.columns(),
      selection: {
        active: () => latest.current.selection.active(),
        range: () => latest.current.selection.range(),
        ...(next.selectionSelect
          ? { select: (range) => latest.current.selection.select?.(range) }
          : {}),
        pointerAnchor: () => latest.current.selection.pointerAnchor(),
      },
      ...(next.frame === undefined ? {} : { frame: next.frame }),
      ...(clipboard === undefined
        ? {}
        : {
            clipboard: {
              read: (row, column) => latest.current.clipboard?.read(row, column) ?? "",
              ...(next.clipboardWrite
                ? { write: (row, column, text) => latest.current.clipboard?.write?.(row, column, text) }
                : {}),
              readOnly: () => latest.current.clipboard?.readOnly?.() === true,
            },
          }),
      ...(deletion === undefined
        ? {}
        : {
            deletion: {
              eligible: (row, column) => latest.current.deletion?.eligible?.(row, column) !== false,
              enabled: () => latest.current.deletion?.enabled?.() !== false,
              commit: (event) => latest.current.deletion?.commit(event),
            },
          }),
      ...(fill === undefined
        ? {}
        : {
            fill: {
              enabled: () => latest.current.fill?.enabled?.() !== false,
              change: (range) => latest.current.fill?.change?.(range),
              commit: (event) => latest.current.fill?.commit(event),
              ...(next.fillExtend
                ? { extend: (source) => latest.current.fill?.extend?.(source) }
                : {}),
            },
          }),
      ...(fillArea === undefined
        ? {}
        : {
            fillArea: {
              area: () => latest.current.fillArea?.area(),
              enabled: () => latest.current.fillArea?.enabled?.() !== false,
              change: (preview) => latest.current.fillArea?.change?.(preview),
              commit: (event) => latest.current.fillArea?.commit(event),
              ...(next.fillAreaExtend
                ? { extend: (source) => latest.current.fillArea?.extend?.(source) }
                : {}),
            },
          }),
      ...(autoscroll === undefined
        ? {}
        : {
            autoscroll: {
              ...(autoscroll.policy === undefined ? {} : { policy: autoscroll.policy }),
              ...(next.autoscrollScrollers
                ? {
                    scrollers: (boundScope: HTMLElement) =>
                      latest.current.autoscroll?.scrollers?.(boundScope) ?? [scrollerOf(boundScope)],
                  }
                : {}),
            },
          }),
    });
  });

  useLayoutEffect(() => {
    binding.current?.sync();
  });

  useLayoutEffect(() => () => {
    binding.current?.dispose();
    binding.current = undefined;
    connected.current = undefined;
  }, []);

  return useMemo(() => ({
    copyEvent: (event) => binding.current?.copyEvent(event) === true,
    pasteEvent: (event) => binding.current?.pasteEvent(event) === true,
    deleteEvent: (event) => binding.current?.deleteEvent(event) === true,
    fillRange: () => binding.current?.fillRange(),
    cancelFill: () => binding.current?.cancelFill(),
  }), []);
}
