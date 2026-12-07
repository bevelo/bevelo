// Asks a host for the next page of a list: one request at a time, and no
// repeat for an end that gave no rows.
//
// The request is `onLoadMore`, which may return a promise. While the promise
// is pending no second request is made. It settles on resolve and on reject,
// so a failed page never leaves the list pending. An end is remembered by the
// rows it was asked for and the query: rows that arrive, or a new query, make
// it ask again.

import { useRef, useState } from "react";

/** What a list reads to ask for the next page. */
export interface LoadMore {
  /** Whether a request is in flight. */
  readonly loading: boolean;
  /** Asks for the next page, when there is one and none is pending. */
  readonly request: () => void;
}

/**
 * `rows` is the list's rows, compared by identity: new rows mean the end
 * moved. `blocked` stops requests while the field is disabled or read-only.
 */
export function useLoadMore(
  onLoadMore: (() => void | Promise<void>) | undefined,
  rows: unknown,
  query: string,
  blocked: boolean,
): LoadMore {
  const latest = useRef({ onLoadMore, rows, query, blocked });
  latest.current = { onLoadMore, rows, query, blocked };
  const [loading, setLoading] = useState(false);
  const pending = useRef(false);
  const exhausted = useRef<{ readonly rows: unknown; readonly query: string } | null>(null);

  const request = (): void => {
    const current = latest.current;
    const more = current.onLoadMore;
    if (more === undefined || pending.current || current.blocked) return;
    const asked = { rows: current.rows, query: current.query };
    const stalled = exhausted.current;
    if (stalled !== null && stalled.rows === asked.rows && stalled.query === asked.query) return;
    pending.current = true;
    setLoading(true);
    const settle = (): void => {
      pending.current = false;
      setLoading(false);
      // Rows that arrived since the request change `rows`, so only an end that gave none is remembered.
      const now = latest.current;
      if (now.rows === asked.rows && now.query === asked.query) exhausted.current = asked;
    };
    let result: void | Promise<void>;
    try {
      result = more();
    } catch {
      settle();
      return;
    }
    if (result !== undefined && typeof (result as Promise<void>).then === "function") {
      (result as Promise<void>).then(settle, settle);
    } else {
      settle();
    }
  };

  return { loading, request };
}
