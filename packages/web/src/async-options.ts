// Remote options for a list element: `createAsyncOptionsLoader(load, options)`
// loads as the query changes and hands each new state to `onChange`, where the
// host writes it onto a `bevelo-select` or `bevelo-autocomplete` (`options` or
// `items`, and `status`). Core's `createAsyncOptions` owns the debounce, the
// abort and the rule that only the newest answer lands; this module maps its
// state to the shape the other adapters' helpers return. The loader starts at
// creation and stops at `dispose()`.
//
// @stable — follows semver.

import { createAsyncOptions } from "@bevelo/core";
import type { AsyncOptionsBinding } from "@bevelo/core";

/** Where the options stand. */
export type AsyncOptionsStatus = "idle" | "loading" | "ready" | "error";

/** What the loader receives beside the query. */
export interface AsyncOptionsContext {
  /** Aborts when a newer query, a reload or `dispose()` supersedes this load. */
  readonly signal: AbortSignal;
  /** 0 for the first page, then 1, 2… for each `loadMore()`. */
  readonly page: number;
}

/** One load: the items alone, or the items and whether another page exists. */
export type AsyncOptionsLoad<Item> = (
  query: string,
  context: AsyncOptionsContext,
) => Promise<readonly Item[] | { readonly items: readonly Item[]; readonly hasMore?: boolean }>;

/** The current answer. */
export interface AsyncOptionsState<Item> {
  /** The latest answer; kept while a newer query loads. */
  readonly items: readonly Item[];
  readonly status: AsyncOptionsStatus;
  /** Whether `loadMore()` has another page to ask for. */
  readonly hasMore: boolean;
  /** What the last load rejected with, while `status` is "error". */
  readonly error: unknown;
  /** The query the next answer is for. */
  readonly query: string;
}

/** Options for `createAsyncOptionsLoader`. */
export interface AsyncOptionsOptions<Item> {
  /** Milliseconds typing must pause before a load starts. Defaults to 150. */
  readonly debounceMs?: number;
  /** The same as `debounceMs`. */
  readonly debounce?: number;
  /** Loads the initial query at creation, without waiting for typing. */
  readonly immediate?: boolean;
  /** The initial query. Defaults to "". */
  readonly query?: string | undefined;
  /** Receives every new state. */
  readonly onChange?: (state: AsyncOptionsState<Item>) => void;
}

/** The loader: the current state and the setters that drive it. */
export interface AsyncOptionsLoader<Item> {
  state(): AsyncOptionsState<Item>;
  /** Changes the query; the load starts once typing pauses. */
  setQuery(query: string): void;
  /** Loads the current query again, now. */
  reload(): void;
  /** Appends the next page when one exists. */
  loadMore(): void;
  /** Aborts pending work; the loader reports nothing after it. */
  dispose(): void;
}

const STATUS = { idle: "idle", loading: "loading", loaded: "ready", failed: "error" } as const;
const DEFAULT_DEBOUNCE = 150;

/** Loads options as a query changes, keeping only the latest answer. */
export function createAsyncOptionsLoader<Item>(
  load: AsyncOptionsLoad<Item>,
  options: AsyncOptionsOptions<Item> = {},
): AsyncOptionsLoader<Item> {
  const debounce = options.debounceMs ?? options.debounce ?? DEFAULT_DEBOUNCE;
  let current: AsyncOptionsState<Item> = {
    items: [],
    status: options.immediate === true ? "loading" : "idle",
    hasMore: false,
    error: undefined,
    query: options.query ?? "",
  };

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
        current = {
          // While a load runs the shown items stay: a fresh binding from
          // `reload` starts empty, and the reducer keeps the previous answer
          // otherwise.
          items: state.status === "loading" ? current.items : state.items,
          status: STATUS[state.status],
          hasMore: state.hasMore,
          error: state.error,
          query: state.query,
        };
        options.onChange?.(current);
      },
    });
    return created;
  }

  let binding = create(current.query, options.immediate === true);
  binding.start();

  return {
    state: () => current,
    setQuery(query) {
      binding.query(query);
    },
    reload() {
      if (binding.state().status === "failed") {
        binding.retry();
        return;
      }
      binding.dispose();
      binding = create(current.query, true);
      binding.start();
    },
    loadMore() {
      binding.loadMore();
    },
    dispose() {
      binding.dispose();
    },
  };
}
