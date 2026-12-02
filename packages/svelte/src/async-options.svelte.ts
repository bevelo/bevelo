// Options loaded asynchronously as a query changes, as runes state.
//
// `useAsyncOptions` runs core's `createAsyncOptions` behind `$state`-backed
// getters, so a template reads `results.items` and re-renders as answers land.
// Call it while a component initializes: an `$effect` starts the behavior on
// mount (an `immediate` load fires then, never during a server render) and
// disposes it on unmount, aborting the request in flight. `dispose()` ends it
// earlier.
//
// @stable — follows semver.

import { untrack } from "svelte";
import { createAsyncOptions } from "@bevelo/core";
import type { AsyncOptionsBinding, AsyncOptionsInit } from "@bevelo/core";

export type AsyncOptionsStatus = "idle" | "loading" | "ready" | "error";

/** What a load is called with besides the query. */
export interface AsyncOptionsContext {
  /** Aborts when a newer query replaces this load or the owner unmounts. */
  readonly signal: AbortSignal;
  /** 0 for the first page of a query, then 1, 2… for `loadMore`. */
  readonly page: number;
}

/** A load's answer: the items, or the items and whether another page exists. */
export type AsyncOptionsAnswer<Item> = readonly Item[] | { readonly items: readonly Item[]; readonly hasMore?: boolean };

export interface AsyncOptionsOptions {
  /** Milliseconds typing must pause before a load starts. Defaults to 150. */
  readonly debounceMs?: number | undefined;
  /** Alias of `debounceMs`. */
  readonly debounce?: number | undefined;
  /** Loads the starting query on mount without waiting for a query change. */
  readonly immediate?: boolean | undefined;
  /** The starting query. Defaults to "". */
  readonly query?: string | undefined;
}

/** The loaded options and the controls that change them. Every field is reactive. */
export interface AsyncOptionsResult<Item> {
  readonly items: readonly Item[];
  readonly status: AsyncOptionsStatus;
  readonly hasMore: boolean;
  readonly error: unknown;
  /** The query the latest load is for. */
  readonly query: string;
  /** Changes the query; the load starts once the debounce passes. Only the latest answer lands. */
  setQuery(query: string): void;
  /** Loads the current query again. */
  reload(): void;
  /** Appends the next page when one exists. */
  loadMore(): void;
  /** Aborts the request in flight and stops the behavior. Terminal. */
  dispose(): void;
}

const STATUS = {
  idle: "idle",
  loading: "loading",
  loaded: "ready",
  failed: "error",
} as const;

/** Loads options for a query, keeping only the latest response. */
export function useAsyncOptions<Item>(
  load: (query: string, context: AsyncOptionsContext) => Promise<AsyncOptionsAnswer<Item>>,
  options: AsyncOptionsOptions = {},
): AsyncOptionsResult<Item> {
  const debounce = options.debounceMs ?? options.debounce ?? 150;
  let disposed = false;

  const create = (init: AsyncOptionsInit): AsyncOptionsBinding<Item> =>
    createAsyncOptions<Item>({
      load: async (request, signal) => {
        const answer = await load(request.query, { signal, page: request.page });
        return Array.isArray(answer)
          ? { items: answer as readonly Item[], hasMore: false }
          : (answer as { readonly items: readonly Item[]; readonly hasMore?: boolean });
      },
      init,
      onChange: (next) => {
        state = next;
      },
    });

  let binding = create({
    query: options.query ?? "",
    debounce,
    immediate: options.immediate === true,
  });
  let state = $state.raw(binding.state());
  // Items a reload keeps on screen until its own answer lands.
  let carried = $state.raw<readonly Item[] | undefined>(undefined);

  $effect(() => {
    untrack(() => binding.start());
    return () => {
      disposed = true;
      binding.dispose();
    };
  });

  return {
    get items() {
      return carried !== undefined && state.status === "loading" ? carried : state.items;
    },
    get status() {
      return STATUS[state.status];
    },
    get hasMore() {
      return state.hasMore;
    },
    get error() {
      return state.error;
    },
    get query() {
      return state.query;
    },
    setQuery(query) {
      carried = undefined;
      binding.query(query);
    },
    reload() {
      if (disposed) return;
      if (state.status === "failed") {
        binding.retry();
        return;
      }
      // The behavior deduplicates a query it already answered, so a reload
      // starts a fresh one for the same query.
      carried = state.items;
      binding.dispose();
      binding = create({ query: state.query, debounce, immediate: true });
      state = binding.state();
      binding.start();
    },
    loadMore() {
      carried = undefined;
      binding.loadMore();
    },
    dispose() {
      disposed = true;
      binding.dispose();
    },
  };
}
