// The option model an asynchronously loaded list feeds, plus React's `useAsyncOptions` hook.
//
// @stable — follows semver.
import { createAsyncOptions } from "@bevelo/core";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export {
  enabledValues,
  firstEnabled,
  indexOptions,
  lastEnabled,
  moveEnabled,
  resolveActive,
} from "@bevelo/core";
export type { IndexedOption, ListboxOption, ValueChange } from "@bevelo/core";

export type AsyncOptionsStatus = "idle" | "loading" | "ready" | "error";

export interface AsyncOptionsContext {
  readonly signal: AbortSignal;
  readonly page: number;
}

export interface AsyncOptionsOptions {
  readonly debounceMs?: number;
  readonly debounce?: number;
  readonly immediate?: boolean;
  readonly query?: string | undefined;
}

export interface AsyncOptionsState<Item> {
  readonly items: readonly Item[];
  readonly status: AsyncOptionsStatus;
  readonly hasMore: boolean;
  readonly error?: unknown;
  readonly query: string;
}

/** Loads options asynchronously as a query changes, keeping only the latest response. */
export function useAsyncOptions<Item>(
  load: (
    query: string,
    context: AsyncOptionsContext,
  ) => Promise<Item[] | { items: Item[]; hasMore?: boolean }>,
  options: AsyncOptionsOptions = {},
) {
  const latestLoad = useRef(load);
  useLayoutEffect(() => {
    latestLoad.current = load;
  });
  const debounceMs = options.debounceMs ?? options.debounce ?? 150;
  const [query, setQueryState] = useState(options.query ?? "");
  const [state, setState] = useState<AsyncOptionsState<Item>>({
    items: [],
    status: options.immediate ? "loading" : "idle",
    hasMore: false,
    query: options.query ?? "",
  });
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef = useRef(0);
  // The last page that landed for the current query; a fresh load starts over.
  const pageRef = useRef(0);

  const runLoad = useCallback(async (q: string, append = false, page = 0) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const seq = ++seqRef.current;
    setState((prev) => ({ ...prev, status: "loading", query: q, error: undefined }));
    try {
      const res = await latestLoad.current(q, { signal: ctrl.signal, page });
      if (ctrl.signal.aborted || seq !== seqRef.current) return;
      const items = Array.isArray(res) ? res : res.items;
      const hasMore = Array.isArray(res) ? false : Boolean(res.hasMore);
      pageRef.current = page;
      setState((prev) => ({
        items: append ? [...prev.items, ...items] : items,
        status: "ready",
        hasMore,
        query: q,
      }));
    } catch (error) {
      if (ctrl.signal.aborted || seq !== seqRef.current) return;
      setState((prev) => ({ ...prev, status: "error", error, query: q }));
    }
  }, []);

  const setQuery = useCallback(
    (next: string) => {
      setQueryState(next);
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      if (debounceMs <= 0) {
        void runLoad(next);
      } else {
        timerRef.current = setTimeout(() => void runLoad(next), debounceMs);
      }
    },
    [debounceMs, runLoad],
  );

  const reload = useCallback(() => {
    void runLoad(query);
  }, [query, runLoad]);

  // Resolves once the page has landed or failed, so a list can wait on it.
  const loadMore = useCallback(() => runLoad(query, true, pageRef.current + 1), [query, runLoad]);

  // Cancels on unmount only. StrictMode unmounts and mounts again at once,
  // which keeps the load the first mount started instead of running it twice.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    if (options.immediate && seqRef.current === 0) {
      void runLoad("");
    }
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (mounted.current) return;
        if (timerRef.current !== null) clearTimeout(timerRef.current);
        abortRef.current?.abort();
      });
    };
  }, [options.immediate, runLoad]);

  return { ...state, setQuery, reload, loadMore };
}

export { createAsyncOptions };
export type AsyncOptions = ReturnType<typeof createAsyncOptions>;
