// React binding for fixed-pixel column resizing. The hook returns SSR-safe
// separator attributes; after hydration the core session writes the transient
// range values directly, so a pointer drag does not render React on every move.
//
// @experimental — may change in any minor release.

import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import type { CSSProperties, RefCallback } from "react";
import { createColumnResize } from "@bevelo/core/column-resize";
import type { ColumnResizeOptions } from "@bevelo/core/column-resize";
import { useEngine } from "./engine";

export type {
  ColumnResizeDetails,
  ColumnResizeEdge,
  ColumnResizeOptions,
  ColumnResizeReason,
  ColumnResizeState,
} from "@bevelo/core/column-resize";

/** Options for {@link useColumnResize}. */
export type UseColumnResizeOptions = ColumnResizeOptions;

/** The separator attributes the host spreads on its resize handle. */
export interface ColumnResizeHandleProps {
  readonly role: "separator";
  readonly "aria-orientation": "vertical";
  readonly "aria-valuemin": number;
  readonly "aria-valuemax": number;
  readonly "aria-valuenow": number;
  readonly tabIndex: 0 | -1;
  readonly "data-column-resize-handle": "";
  readonly "data-disabled"?: "";
  readonly style: CSSProperties;
}

/** What {@link useColumnResize} returns. */
export interface ColumnResizeBinding {
  /** Put on the header cell whose width the separator changes. */
  readonly columnRef: RefCallback<HTMLElement>;
  /** Put on the separator. */
  readonly handleRef: RefCallback<HTMLElement>;
  /** Spread on the separator, before the host's own label and event-free props. */
  readonly handleProps: ColumnResizeHandleProps;
}

const HANDLE_STYLE: CSSProperties = {
  cursor: "col-resize",
  touchAction: "none",
  userSelect: "none",
};

/**
 * Binds one column's resize separator. The host owns the committed width and
 * applies it in `onCommit` (or keyboard `onInput`); the built-in drag preview
 * gives pointer feedback without table relayout.
 */
export function useColumnResize(options: UseColumnResizeOptions): ColumnResizeBinding {
  const session = useEngine(() => createColumnResize(options));
  const [column, setColumn] = useState<HTMLElement | null>(null);
  const [handle, setHandle] = useState<HTMLElement | null>(null);
  const columnRef = useCallback<RefCallback<HTMLElement>>((el) => setColumn(el), []);
  const handleRef = useCallback<RefCallback<HTMLElement>>((el) => setHandle(el), []);

  useLayoutEffect(() => session.update(options));
  useLayoutEffect(() => {
    if (column === null || handle === null) return undefined;
    return session.attach({ column, handle });
  }, [session, column, handle]);

  const handleProps = useMemo<ColumnResizeHandleProps>(() => {
    const min = Math.max(0, options.min ?? 0);
    const max = Math.max(min, options.max ?? Number.MAX_SAFE_INTEGER);
    return {
      role: "separator",
      "aria-orientation": "vertical",
      "aria-valuemin": Math.round(min),
      "aria-valuemax": Math.round(max),
      "aria-valuenow": Math.round(Math.min(max, Math.max(min, options.width))),
      tabIndex: options.disabled === true ? -1 : 0,
      "data-column-resize-handle": "",
      ...(options.disabled === true ? { "data-disabled": "" as const } : {}),
      style: HANDLE_STYLE,
    };
  }, [options.min, options.max, options.width, options.disabled]);

  return useMemo(() => ({ columnRef, handleRef, handleProps }), [columnRef, handleRef, handleProps]);
}
