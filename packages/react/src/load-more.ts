// Asks a host for the next page of a list: one request at a time, and no
// repeat for an end that gave no rows.
//
// The request is `onLoadMore`, which may return a promise. While the promise is
// pending no second request is made. An end that gave no rows, or that failed,
// is not asked for again until the number of rows or the query changes or the
// list opens again: the loading row leaving scrolls the list, and would
// otherwise repeat a failing request for as long as it fails. The host's own
// error stays an unhandled rejection, so it is reported as usual.

import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { listen } from "@bevelo/runtime/events";
import type { ListData } from "./listbox";
import { useIsomorphicLayoutEffect } from "./primitive";

/** How long typing must pause before the count of matches is announced. */
export const COUNT_ANNOUNCE_DELAY = 500;
/** How close to the end of the list, in pixels, a scroll asks for the next page. */
export const LOAD_MORE_THRESHOLD = 8;

export function defaultCountLabel(count: number): string {
  return count === 1 ? "1 result" : `${count} results`;
}

/**
 * Watches capture-phase scroll inside a popup content container and calls
 * `requestMore` when a scrollable list nears the end.
 */
export function useScrollLoadMore(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  requestMore: () => void,
) {
  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!active || el === null) return;
    return listen(
      el,
      "scroll",
      (event) => {
        const target = event.target as HTMLElement | null;
        if (target === null || typeof target.scrollHeight !== "number") return;
        if (target.scrollHeight - target.scrollTop - target.clientHeight <= LOAD_MORE_THRESHOLD) {
          requestMore();
        }
      },
      true,
    );
  }, [active, requestMore]);
}

/** What a list reads to ask for the next page. */
export interface LoadMore {
  /** Whether a request is in flight. */
  readonly loading: boolean;
  /** Asks for the next page, when there is one and none is pending. Stable across renders. */
  readonly request: () => void;
}

/** How many rows a host's items hold, through their groups. */
export function countItems(items: ListData): number {
  let count = 0;
  for (const item of items) {
    const nested = typeof item === "string" ? undefined : (item as { readonly items?: unknown }).items;
    count += Array.isArray(nested) ? countItems(nested as ListData) : 1;
  }
  return count;
}

export function useLoadMore(options: {
  readonly onLoadMore: (() => void | Promise<void>) | undefined;
  /** How many rows the list has, whether or not the query matches them. */
  readonly rows: number;
  readonly query: string;
  readonly open: boolean;
  /** Stops requests while the field is disabled or read-only. */
  readonly blocked: boolean;
}): LoadMore {
  const { rows, query, open } = options;
  const latest = useRef(options);
  latest.current = options;
  const [loading, setLoading] = useState(false);
  const pending = useRef(false);
  const exhausted = useRef(false);
  useEffect(() => {
    exhausted.current = false;
  }, [rows, query, open]);

  const request = useCallback((): void => {
    const asked = latest.current;
    const { onLoadMore } = asked;
    if (onLoadMore === undefined || asked.blocked || pending.current || exhausted.current) return;
    pending.current = true;
    setLoading(true);
    const page = new Promise<void>((resolve) => resolve(onLoadMore()));
    void page.finally(() => {
      pending.current = false;
      setLoading(false);
      const now = latest.current;
      exhausted.current = now.rows === asked.rows && now.query === asked.query && now.open === asked.open;
    });
  }, []);

  return { loading, request };
}
