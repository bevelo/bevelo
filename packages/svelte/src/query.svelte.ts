// Svelte 5 rune helpers over `@bevelo/query`, bridged with `$state.raw` and `$effect`.
// @experimental

import { getContext, setContext, untrack } from "svelte";
import {
  CancelledError,
  InfiniteQueryObserver,
  MutationCache,
  MutationObserver,
  QueriesObserver,
  QueryCache,
  QueryClient,
  QueryObserver,
  TaskCancelledError,
  createInfiniteWatcher,
  createMutationWatcher,
  createQueriesWatcher,
  createQueryClient,
  createQueryWatcher,
  defaultShouldDehydrateMutation,
  defaultShouldDehydrateQuery,
  dehydrate,
  environmentManager,
  focusManager,
  hashKey,
  hydrate,
  infiniteQueryOptions,
  infiniteQuerySpec,
  isCancelledError,
  isTaskCancelled,
  keepEqual,
  keepPrevious,
  keepPreviousData,
  matchMutation,
  matchQuery,
  mutationOptions,
  mutationSpec,
  notifyManager,
  onlineManager,
  partialMatchKey,
  partialMatchValue,
  queryOptions,
  querySpec,
  replaceEqualDeep,
  serializeKey,
  skipToken,
  streamedQuery,
  timeoutManager,
} from "@bevelo/query";
import type {
  CancelOptions,
  DefaultOptions,
  DehydratedCache,
  DehydratedState,
  DehydrateOptions,
  FetchInfiniteQueryOptions,
  FetchPhase,
  FetchStatus,
  HydrateOptions,
  InfiniteData,
  InfiniteQueryObserverOptions,
  InfiniteQueryObserverResult,
  InfiniteQuerySpec,
  InfiniteSnapshot,
  InvalidateOptions,
  InvalidateQueryFilters,
  MutateAsyncFunction,
  MutateCallOptions,
  MutateFunction,
  MutateOptions,
  MutationCacheConfig,
  MutationFilter,
  MutationFilters,
  MutationObserverOptions,
  MutationObserverResult,
  MutationSnapshot,
  MutationSpec,
  MutationStatus,
  PageData,
  PrefetchInfiniteQueryOptions,
  QueryCacheConfig,
  QueryClientConfig,
  QueryFilter,
  QueryFilters,
  QueryKey,
  QueryLike,
  QueryObserverOptions,
  QueryObserverResult,
  QueryRefetchOptions,
  QuerySnapshot,
  QuerySpec,
  QueryStatus,
  RefetchOptions,
  RefetchQueryFilters,
  ResetOptions,
  ResetQueryFilters,
  SetDataOptions,
} from "@bevelo/query";
import { fromStore } from "./engine-state.svelte.js";

const SVELTE_QUERY_CLIENT = Symbol("bevelo.svelte.queryClient");

/** Provides a `QueryClient` through Svelte context. */
export function setQueryClient(client: QueryClient): void {
  setContext(SVELTE_QUERY_CLIENT, client);
  $effect(() => {
    client.mount();
    return () => client.unmount();
  });
}

/** Reads the `QueryClient` from Svelte context. */
export function getQueryClient(explicitClient?: QueryClient): QueryClient {
  const client = explicitClient ?? getContext<QueryClient | undefined>(SVELTE_QUERY_CLIENT);
  if (!client) {
    throw new Error("No QueryClient set in Svelte context; call setQueryClient(client)");
  }
  return client;
}

export interface SvelteQueryResult<TData, TError> {
  readonly data: TData | undefined;
  readonly error: TError | null;
  readonly status: QueryStatus;
  readonly fetchPhase: FetchPhase;
  readonly fetchStatus: FetchStatus;
  readonly isEnabled: boolean;
  readonly isPending: boolean;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly isSuccess: boolean;
  readonly isFetching: boolean;
  readonly isPaused: boolean;
  readonly isStale: boolean;
  readonly isPlaceholderData: boolean;
  readonly failureCount: number;
  refetch(options?: QueryRefetchOptions): Promise<QuerySnapshot<TData, TError>>;
}

/** Rune-based reactive query helper in Svelte 5. */
export function createQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: () => QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  explicitClient?: QueryClient,
): SvelteQueryResult<TData, TError> {
  const client = getQueryClient(explicitClient);
  const watcher = createQueryWatcher(client, untrack(options));
  $effect(() => watcher.update(options()));
  $effect(() => () => watcher.dispose());
  const snapshot = fromStore(watcher, (s) => s);

  return {
    get data() {
      return snapshot.current.data;
    },
    get error() {
      return snapshot.current.error;
    },
    get status() {
      return snapshot.current.status;
    },
    get fetchPhase() {
      return snapshot.current.fetchPhase;
    },
    get fetchStatus() {
      return snapshot.current.fetchStatus;
    },
    get isEnabled() {
      return snapshot.current.isEnabled;
    },
    get isPending() {
      return snapshot.current.isPending;
    },
    get isLoading() {
      return snapshot.current.isLoading;
    },
    get isError() {
      return snapshot.current.isError;
    },
    get isSuccess() {
      return snapshot.current.isSuccess;
    },
    get isFetching() {
      return snapshot.current.isFetching;
    },
    get isPaused() {
      return snapshot.current.isPaused;
    },
    get isStale() {
      return snapshot.current.isStale;
    },
    get isPlaceholderData() {
      return snapshot.current.isPlaceholderData;
    },
    get failureCount() {
      return snapshot.current.failureCount;
    },
    refetch: watcher.refetch,
  };
}

export interface SvelteInfiniteQueryResult<TPage, TParam, TError, TData = PageData<TPage, TParam>>
  extends Omit<SvelteQueryResult<TData, TError>, "refetch"> {
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly isFetchingPreviousPage: boolean;
  fetchNextPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
  fetchPreviousPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
  refetch(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
}

/** Rune-based infinite query helper in Svelte 5. */
export function createInfiniteQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  options: () => InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
  explicitClient?: QueryClient,
): SvelteInfiniteQueryResult<TQueryFnData, TPageParam, TError, TData> {
  const client = getQueryClient(explicitClient);
  const watcher = createInfiniteWatcher(client, untrack(options));
  $effect(() => watcher.update(options()));
  $effect(() => () => watcher.dispose());
  const snapshot = fromStore(watcher, (s) => s);

  return {
    get data() {
      return snapshot.current.data;
    },
    get error() {
      return snapshot.current.error;
    },
    get status() {
      return snapshot.current.status;
    },
    get fetchPhase() {
      return snapshot.current.fetchPhase;
    },
    get fetchStatus() {
      return snapshot.current.fetchStatus;
    },
    get isEnabled() {
      return snapshot.current.isEnabled;
    },
    get isPending() {
      return snapshot.current.isPending;
    },
    get isLoading() {
      return snapshot.current.isLoading;
    },
    get isError() {
      return snapshot.current.isError;
    },
    get isSuccess() {
      return snapshot.current.isSuccess;
    },
    get isFetching() {
      return snapshot.current.isFetching;
    },
    get isPaused() {
      return snapshot.current.isPaused;
    },
    get isStale() {
      return snapshot.current.isStale;
    },
    get isPlaceholderData() {
      return snapshot.current.isPlaceholderData;
    },
    get failureCount() {
      return snapshot.current.failureCount;
    },
    get hasNextPage() {
      return snapshot.current.hasNextPage;
    },
    get hasPreviousPage() {
      return snapshot.current.hasPreviousPage;
    },
    get isFetchingNextPage() {
      return snapshot.current.isFetchingNextPage;
    },
    get isFetchingPreviousPage() {
      return snapshot.current.isFetchingPreviousPage;
    },
    fetchNextPage: watcher.fetchNextPage,
    fetchPreviousPage: watcher.fetchPreviousPage,
    refetch: watcher.refetch,
  };
}

/** Watches multiple parallel queries using Svelte 5 runes. */
export function createQueries<TCombined = readonly QuerySnapshot<unknown, unknown>[]>(
  options: () => {
    readonly queries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[];
    readonly combine?: ((results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined) | undefined;
  },
  explicitClient?: QueryClient,
): { readonly current: TCombined } {
  const client = getQueryClient(explicitClient);
  const initial = untrack(options);
  const watcher = createQueriesWatcher(client, initial.queries, initial.combine);
  $effect(() => {
    const next = options();
    watcher.update(next.queries, next.combine);
  });
  $effect(() => () => watcher.dispose());
  return fromStore(watcher, (s) => s);
}

export interface SvelteMutationResult<TData, TError, TVariables, TContext> {
  readonly data: TData | undefined;
  readonly error: TError | null;
  readonly status: MutationStatus;
  readonly isIdle: boolean;
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly isSuccess: boolean;
  readonly variables: TVariables | undefined;
  readonly mutate: MutateFunction<TData, TError, TVariables, TContext>;
  readonly mutateAsync: MutateAsyncFunction<TData, TError, TVariables, TContext>;
  reset(): void;
}

/** Rune-based mutation helper in Svelte 5. */
export function createMutation<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
>(
  options: () => MutationSpec<TData, TError, TVariables, TContext>,
  explicitClient?: QueryClient,
): SvelteMutationResult<TData, TError, TVariables, TContext> {
  const client = getQueryClient(explicitClient);
  const watcher = createMutationWatcher(client, untrack(options));
  $effect(() => watcher.update(options()));
  $effect(() => () => watcher.dispose());
  const snapshot = fromStore(watcher, (s) => s);

  return {
    get data() {
      return snapshot.current.data;
    },
    get error() {
      return snapshot.current.error;
    },
    get status() {
      return snapshot.current.status;
    },
    get isIdle() {
      return snapshot.current.isIdle;
    },
    get isPending() {
      return snapshot.current.isPending;
    },
    get isError() {
      return snapshot.current.isError;
    },
    get isSuccess() {
      return snapshot.current.isSuccess;
    },
    get variables() {
      return snapshot.current.variables;
    },
    mutate: watcher.mutate,
    mutateAsync: watcher.mutateAsync,
    reset: watcher.reset,
  };
}

/** Reactive counter of active queries matching `filters`. */
export function useIsFetching(
  filters?: () => QueryFilter | undefined,
  explicitClient?: QueryClient,
): { readonly current: number } {
  const client = getQueryClient(explicitClient);
  let count = $state(client.isFetching(filters ? untrack(filters) : undefined));
  $effect(() => {
    const sync = (): void => {
      count = client.isFetching(filters?.());
    };
    sync();
    return client.getQueryCache().subscribe(sync);
  });
  return {
    get current() {
      return count;
    },
  };
}

/** Reactive counter of active mutations matching `filters`. */
export function useIsMutating(
  filters?: () => MutationFilter | undefined,
  explicitClient?: QueryClient,
): { readonly current: number } {
  const client = getQueryClient(explicitClient);
  let count = $state(client.isMutating(filters ? untrack(filters) : undefined));
  $effect(() => {
    const sync = (): void => {
      count = client.isMutating(filters?.());
    };
    sync();
    return client.getMutationCache().subscribe(sync);
  });
  return {
    get current() {
      return count;
    },
  };
}

const NOOP_MUTATE = (): void => undefined;

/** Reactive projection of matching cached mutations in Svelte 5. */
export function useMutationState<TResult = MutationSnapshot<unknown, unknown, unknown, unknown>>(
  options?: () => {
    readonly filters?: MutationFilter | undefined;
    readonly select?: ((state: MutationSnapshot<unknown, unknown, unknown, unknown>) => TResult) | undefined;
  },
  explicitClient?: QueryClient,
): { readonly current: readonly TResult[] } {
  const client = getQueryClient(explicitClient);
  const read = (resolved?: {
    readonly filters?: MutationFilter | undefined;
    readonly select?: ((state: MutationSnapshot<unknown, unknown, unknown, unknown>) => TResult) | undefined;
  }): readonly TResult[] =>
    client.getMutationCache().findAll(resolved?.filters).map((m) => {
      const snap = {
        status: m.state.status,
        data: m.state.data,
        error: m.state.error,
        variables: m.state.variables,
        context: m.state.context,
        failureCount: m.state.failureCount,
        failureReason: m.state.failureReason,
        isPaused: m.state.isPaused,
        submittedAt: m.state.submittedAt,
        isIdle: m.state.status === "idle",
        isPending: m.state.status === "pending",
        isError: m.state.status === "error",
        isSuccess: m.state.status === "success",
        reset: NOOP_MUTATE,
        mutate: NOOP_MUTATE,
        mutateAsync: async () => m.state.data,
      } as unknown as MutationSnapshot<unknown, unknown, unknown, unknown>;
      return resolved?.select ? resolved.select(snap) : (snap as unknown as TResult);
    });

  let state = $state.raw<readonly TResult[]>(read(options ? untrack(options) : undefined));
  $effect(() => {
    const sync = (): void => {
      state = read(options?.());
    };
    sync();
    return client.getMutationCache().subscribe(sync);
  });
  return {
    get current() {
      return state;
    },
  };
}

export {
  CancelledError,
  InfiniteQueryObserver,
  MutationCache,
  MutationObserver,
  QueriesObserver,
  QueryCache,
  QueryClient,
  QueryObserver,
  TaskCancelledError,
  createQueryClient,
  defaultShouldDehydrateMutation,
  defaultShouldDehydrateQuery,
  dehydrate,
  environmentManager,
  focusManager,
  hashKey,
  hydrate,
  infiniteQueryOptions,
  infiniteQuerySpec,
  isCancelledError,
  isTaskCancelled,
  keepEqual,
  keepPrevious,
  keepPreviousData,
  matchMutation,
  matchQuery,
  mutationOptions,
  mutationSpec,
  notifyManager,
  onlineManager,
  partialMatchKey,
  partialMatchValue,
  queryOptions,
  querySpec,
  replaceEqualDeep,
  serializeKey,
  skipToken,
  streamedQuery,
  timeoutManager,
};

export type {
  CancelOptions,
  DefaultOptions,
  DehydratedCache,
  DehydratedState,
  DehydrateOptions,
  FetchInfiniteQueryOptions,
  FetchPhase,
  FetchStatus,
  HydrateOptions,
  InfiniteData,
  InfiniteQueryObserverOptions,
  InfiniteQueryObserverResult,
  InfiniteQuerySpec,
  InfiniteSnapshot,
  InvalidateOptions,
  InvalidateQueryFilters,
  MutateAsyncFunction,
  MutateCallOptions,
  MutateFunction,
  MutateOptions,
  MutationCacheConfig,
  MutationFilter,
  MutationFilters,
  MutationObserverOptions,
  MutationObserverResult,
  MutationSnapshot,
  MutationSpec,
  MutationStatus,
  PageData,
  PrefetchInfiniteQueryOptions,
  QueryCacheConfig,
  QueryClientConfig,
  QueryFilter,
  QueryFilters,
  QueryKey,
  QueryLike,
  QueryObserverOptions,
  QueryObserverResult,
  QueryRefetchOptions,
  QuerySnapshot,
  QuerySpec,
  QueryStatus,
  RefetchOptions,
  RefetchQueryFilters,
  ResetOptions,
  ResetQueryFilters,
  SetDataOptions,
};
