// Remote options for a list widget on Solid: `createAsyncOptions(load, options)`
// returns an object whose getters read signals (`results.items`,
// `results.status`) and the setters a Select or Autocomplete calls as the
// reader types. Core's `createAsyncOptions` owns the debounce, the abort and
// the rule that only the newest answer lands; this module maps its state to
// the React hook's shape and ties its lifetime to the calling owner: the first
// load starts on mount, and `onCleanup` aborts pending work.
//
// @stable — follows semver.

import { createSignal, getOwner, onCleanup, onMount } from "solid-js";
import { createAsyncOptions as createAsyncOptionsBinding } from "@bevelo/core";
import type { AsyncOptionsBinding } from "@bevelo/core";

/** Where the options stand. */
export type AsyncOptionsStatus = "idle" | "loading" | "ready" | "error";

/** What the loader receives beside the query. */
export interface AsyncOptionsContext {
  /** Aborts when a newer query, a reload or the owner's disposal supersedes this load. */
  readonly signal: AbortSignal;
  /** 0 for the first page, then 1, 2… for each `loadMore()`. */
  readonly page: number;
}

/** One load: the items alone, or the items and whether another page exists. */
export type AsyncOptionsLoad<Item> = (
  query: string,
  context: AsyncOptionsContext,
) => Promise<readonly Item[] | { readonly items: readonly Item[]; readonly hasMore?: boolean }>;

/** Options for `createAsyncOptions`. */
export interface AsyncOptionsOptions {
  /** Milliseconds typing must pause before a load starts. Defaults to 150. */
  readonly debounceMs?: number;
  /** The same as `debounceMs`. */
  readonly debounce?: number;
  /** Loads the initial query once mounted, without waiting for typing. */
  readonly immediate?: boolean;
  /** The initial query. Defaults to "". */
  readonly query?: string | undefined;
}

/** The result: getters that track, and the setters that drive them. */
export interface AsyncOptionsResult<Item> {
  /** The latest answer; kept on screen while a newer query loads. */
  readonly items: readonly Item[];
  readonly status: AsyncOptionsStatus;
  /** Whether `loadMore()` has another page to ask for. */
  readonly hasMore: boolean;
  /** What the last load rejected with, while `status` is "error". */
  readonly error: unknown;
  /** The query the next answer is for. */
  readonly query: string;
  /** Changes the query; the load starts once typing pauses. */
  setQuery(query: string): void;
  /** Loads the current query again, now. */
  reload(): void;
  /** Appends the next page when one exists. */
  loadMore(): void;
}

const STATUS = { idle: "idle", loading: "loading", loaded: "ready", failed: "error" } as const;
const DEFAULT_DEBOUNCE = 150;

/**
 * Loads options as a query changes, keeping only the latest answer. Call it in
 * a component or another owner: the first load starts on mount and pending
 * work is aborted when the owner is disposed. Outside an owner it starts at
 * once and is never disposed.
 */
export function createAsyncOptions<Item>(
  load: AsyncOptionsLoad<Item>,
  options: AsyncOptionsOptions = {},
): AsyncOptionsResult<Item> {
  const debounce = options.debounceMs ?? options.debounce ?? DEFAULT_DEBOUNCE;
  const [items, setItems] = createSignal<readonly Item[]>([]);
  const [status, setStatus] = createSignal<AsyncOptionsStatus>(
    options.immediate === true ? "loading" : "idle",
  );
  const [hasMore, setHasMore] = createSignal(false);
  const [error, setError] = createSignal<unknown>(undefined);
  const [query, setQueryText] = createSignal(options.query ?? "");

  function create(initial: string, immediate: boolean): AsyncOptionsBinding<Item> {
    const created: AsyncOptionsBinding<Item> = createAsyncOptionsBinding<Item>({
      load: async (request, signal) => {
        const answer = await load(request.query, { signal, page: request.page });
        return Array.isArray(answer)
          ? { items: answer as readonly Item[], hasMore: false }
          : (answer as { readonly items: readonly Item[]; readonly hasMore?: boolean });
      },
      init: { query: initial, debounce, immediate },
      onChange: (state) => {
        if (created !== binding) return;
        setStatus(STATUS[state.status]);
        setQueryText(state.query);
        setError(() => state.error);
        setHasMore(state.hasMore);
        // While a load runs the shown items stay: a fresh binding from `reload`
        // starts empty, and the reducer keeps the previous answer otherwise.
        if (state.status !== "loading") setItems(() => state.items);
      },
    });
    return created;
  }

  let binding = create(options.query ?? "", options.immediate === true);
  if (getOwner() === null) {
    binding.start();
  } else {
    onMount(() => binding.start());
    onCleanup(() => binding.dispose());
  }

  return {
    get items() {
      return items();
    },
    get status() {
      return status();
    },
    get hasMore() {
      return hasMore();
    },
    get error() {
      return error();
    },
    get query() {
      return query();
    },
    setQuery(text: string): void {
      setQueryText(text);
      binding.query(text);
    },
    reload(): void {
      if (binding.state().status === "failed") {
        binding.retry();
        return;
      }
      binding.dispose();
      binding = create(query(), true);
      binding.start();
    },
    loadMore(): void {
      binding.loadMore();
    },
  };
}
