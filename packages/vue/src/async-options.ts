// Remote options for a list widget on Vue: `useAsyncOptions(load, options)`
// returns a reactive object a template reads (`results.items`,
// `results.status`) and the setters a Select or Autocomplete calls as the
// reader types. Core's `createAsyncOptions` owns the debounce, the abort and
// the rule that only the newest answer lands; this module maps its state to
// the React hook's shape and ties its lifetime to the calling scope.
//
// @stable — follows semver.

import { getCurrentInstance, getCurrentScope, onMounted, onScopeDispose, shallowReactive } from "vue";
import { createAsyncOptions } from "@bevelo/core";
import type { AsyncOptionsBinding } from "@bevelo/core";

/** Where the options stand. */
export type AsyncOptionsStatus = "idle" | "loading" | "ready" | "error";

/** What the loader receives beside the query. */
export interface AsyncOptionsContext {
  /** Aborts when a newer query, a reload or the scope's disposal supersedes this load. */
  readonly signal: AbortSignal;
  /** 0 for the first page, then 1, 2… for each `loadMore()`. */
  readonly page: number;
}

/** One load: the items alone, or the items and whether another page exists. */
export type AsyncOptionsLoad<Item> = (
  query: string,
  context: AsyncOptionsContext,
) => Promise<readonly Item[] | { readonly items: readonly Item[]; readonly hasMore?: boolean }>;

/** Options for `useAsyncOptions`. */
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

/** The reactive result: the current answer and the setters that drive it. */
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
 * Loads options as a query changes, keeping only the latest answer. Disposal
 * follows the calling effect scope (a component's setup included): pending
 * work is aborted when it ends.
 */
export function useAsyncOptions<Item>(
  load: AsyncOptionsLoad<Item>,
  options: AsyncOptionsOptions = {},
): AsyncOptionsResult<Item> {
  const debounce = options.debounceMs ?? options.debounce ?? DEFAULT_DEBOUNCE;
  const result = shallowReactive({
    items: [] as readonly Item[],
    status: (options.immediate === true ? "loading" : "idle") as AsyncOptionsStatus,
    hasMore: false,
    error: undefined as unknown,
    query: options.query ?? "",
    setQuery(query: string): void {
      result.query = query;
      binding.query(query);
    },
    reload(): void {
      if (binding.state().status === "failed") {
        binding.retry();
        return;
      }
      binding.dispose();
      binding = create(result.query, true);
      binding.start();
    },
    loadMore(): void {
      binding.loadMore();
    },
  });

  function create(query: string, immediate: boolean): AsyncOptionsBinding<Item> {
    const created: AsyncOptionsBinding<Item> = createAsyncOptions<Item>({
      load: async (request, signal) => {
        const answer = await load(request.query, { signal, page: request.page });
        return Array.isArray(answer)
          ? { items: answer as readonly Item[], hasMore: false }
          : (answer as { readonly items: readonly Item[]; readonly hasMore?: boolean });
      },
      init: { query, debounce, immediate },
      onChange: (state) => {
        if (created !== binding) return;
        result.status = STATUS[state.status];
        result.query = state.query;
        result.error = state.error;
        result.hasMore = state.hasMore;
        // While a load runs the shown items stay: a fresh binding from `reload`
        // starts empty, and the reducer keeps the previous answer otherwise.
        if (state.status !== "loading") result.items = state.items;
      },
    });
    return created;
  }

  let binding = create(options.query ?? "", options.immediate === true);
  if (getCurrentInstance() !== null) {
    onMounted(() => binding.start());
  } else {
    binding.start();
  }
  if (getCurrentScope() !== undefined) {
    onScopeDispose(() => binding.dispose());
  }
  return result;
}
