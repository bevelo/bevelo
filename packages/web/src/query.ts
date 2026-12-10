// DOM custom element controllers and event-based context resolution over `@bevelo/query`.
// @experimental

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
  InfiniteWatcherHandle,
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
  MutationWatcherHandle,
  PageData,
  PrefetchInfiniteQueryOptions,
  QueriesWatcherHandle,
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
  QueryWatcherHandle,
  RefetchOptions,
  RefetchQueryFilters,
  ResetOptions,
  ResetQueryFilters,
  SetDataOptions,
} from "@bevelo/query";

export const QUERY_CLIENT_REQUEST_EVENT = "bevelo-query-client-request";

export interface QueryHost {
  addEventListener: HTMLElement["addEventListener"];
  removeEventListener: HTMLElement["removeEventListener"];
  dispatchEvent: HTMLElement["dispatchEvent"];
}

/** Registers a provider host that supplies `client` to descendant custom elements. */
export function provideQueryClient(host: QueryHost, client: QueryClient): () => void {
  const handler = (event: Event): void => {
    const detail = (event as CustomEvent<{ client?: QueryClient }>).detail;
    if (detail && detail.client === undefined) {
      detail.client = client;
      event.stopPropagation();
    }
  };
  client.mount();
  host.addEventListener(QUERY_CLIENT_REQUEST_EVENT, handler);
  return () => {
    host.removeEventListener(QUERY_CLIENT_REQUEST_EVENT, handler);
    client.unmount();
  };
}

/** Looks up the nearest ancestor `QueryClient` via composed DOM event context. */
export function resolveQueryClient(host: QueryHost): QueryClient | undefined {
  const detail: { client?: QueryClient } = {};
  host.dispatchEvent(
    new CustomEvent(QUERY_CLIENT_REQUEST_EVENT, {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail,
    }),
  );
  return detail.client;
}

export interface WebQueryController<TData, TError, TQueryFnData = TData, TQueryKey extends QueryKey = QueryKey> {
  readonly snapshot: QuerySnapshot<TData, TError>;
  connect(): void;
  disconnect(): void;
  update(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): void;
  refetch(options?: QueryRefetchOptions): Promise<QuerySnapshot<TData, TError>>;
}

/** Binds a single query watcher to a custom element host lifecycle. */
export function createQueryController<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  host: QueryHost,
  initialOptions: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  onUpdate: (snapshot: QuerySnapshot<TData, TError>) => void,
  explicitClient?: QueryClient,
): WebQueryController<TData, TError, TQueryFnData, TQueryKey> {
  let options = initialOptions;
  let watcher: QueryWatcherHandle<TQueryFnData, TError, TData, TQueryKey> | undefined;
  let unsub: (() => void) | undefined;

  const ensureWatcher = (): QueryWatcherHandle<TQueryFnData, TError, TData, TQueryKey> => {
    if (!watcher) {
      const client = explicitClient ?? resolveQueryClient(host);
      if (!client) {
        throw new Error("No ancestor QueryClient provided via provideQueryClient()");
      }
      watcher = createQueryWatcher(client, options);
    }
    return watcher;
  };

  return {
    get snapshot() {
      return ensureWatcher().get();
    },
    connect(): void {
      const w = ensureWatcher();
      unsub?.();
      unsub = w.subscribe(() => onUpdate(w.get()));
      onUpdate(w.get());
    },
    disconnect(): void {
      unsub?.();
      unsub = undefined;
      watcher?.dispose();
    },
    update(nextOptions): void {
      options = nextOptions;
      if (watcher) {
        watcher.update(nextOptions);
        onUpdate(watcher.get());
      }
    },
    refetch(opts): Promise<QuerySnapshot<TData, TError>> {
      return ensureWatcher().refetch(opts);
    },
  };
}

export interface WebInfiniteQueryController<TPage, TParam, TError, TData = PageData<TPage, TParam>, TQueryKey extends QueryKey = QueryKey> {
  readonly snapshot: InfiniteSnapshot<TPage, TParam, TError, TData>;
  connect(): void;
  disconnect(): void;
  update(options: InfiniteQuerySpec<TPage, TError, TData, TQueryKey, TParam>): void;
  fetchNextPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
  fetchPreviousPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
  refetch(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
}

/** Binds an infinite query watcher to a custom element host lifecycle. */
export function createInfiniteQueryController<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  host: QueryHost,
  initialOptions: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
  onUpdate: (snapshot: InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>) => void,
  explicitClient?: QueryClient,
): WebInfiniteQueryController<TQueryFnData, TPageParam, TError, TData, TQueryKey> {
  let options = initialOptions;
  let watcher: InfiniteWatcherHandle<TQueryFnData, TError, TData, TQueryKey, TPageParam> | undefined;
  let unsub: (() => void) | undefined;

  const ensureWatcher = (): InfiniteWatcherHandle<TQueryFnData, TError, TData, TQueryKey, TPageParam> => {
    if (!watcher) {
      const client = explicitClient ?? resolveQueryClient(host);
      if (!client) {
        throw new Error("No ancestor QueryClient provided via provideQueryClient()");
      }
      watcher = createInfiniteWatcher(client, options);
    }
    return watcher;
  };

  return {
    get snapshot() {
      return ensureWatcher().get();
    },
    connect(): void {
      const w = ensureWatcher();
      unsub?.();
      unsub = w.subscribe(() => onUpdate(w.get()));
      onUpdate(w.get());
    },
    disconnect(): void {
      unsub?.();
      unsub = undefined;
      watcher?.dispose();
    },
    update(nextOptions): void {
      options = nextOptions;
      if (watcher) {
        watcher.update(nextOptions);
        onUpdate(watcher.get());
      }
    },
    fetchNextPage: (opts) => ensureWatcher().fetchNextPage(opts),
    fetchPreviousPage: (opts) => ensureWatcher().fetchPreviousPage(opts),
    refetch: (opts) => ensureWatcher().refetch(opts),
  };
}

export interface WebQueriesController<TCombined = readonly QuerySnapshot<unknown, unknown>[]> {
  readonly snapshot: TCombined;
  connect(): void;
  disconnect(): void;
  update(
    queries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[],
    combine?: (results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined,
  ): void;
}

/** Binds parallel queries to a custom element host lifecycle. */
export function createQueriesController<TCombined = readonly QuerySnapshot<unknown, unknown>[]>(
  host: QueryHost,
  initialQueries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[],
  onUpdate: (combined: TCombined) => void,
  combine?: (results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined,
  explicitClient?: QueryClient,
): WebQueriesController<TCombined> {
  let currentQueries = initialQueries;
  let currentCombine = combine;
  let watcher: QueriesWatcherHandle<TCombined> | undefined;
  let unsub: (() => void) | undefined;

  const ensureWatcher = (): QueriesWatcherHandle<TCombined> => {
    if (!watcher) {
      const client = explicitClient ?? resolveQueryClient(host);
      if (!client) {
        throw new Error("No ancestor QueryClient provided via provideQueryClient()");
      }
      watcher = createQueriesWatcher(client, currentQueries, currentCombine);
    }
    return watcher;
  };

  return {
    get snapshot() {
      return ensureWatcher().get();
    },
    connect(): void {
      const w = ensureWatcher();
      unsub?.();
      unsub = w.subscribe(() => onUpdate(w.get()));
      onUpdate(w.get());
    },
    disconnect(): void {
      unsub?.();
      unsub = undefined;
      watcher?.dispose();
    },
    update(queries, nextCombine): void {
      currentQueries = queries;
      currentCombine = nextCombine;
      if (watcher) {
        watcher.update(queries, nextCombine);
        onUpdate(watcher.get());
      }
    },
  };
}

export interface WebMutationController<TData, TError, TVariables, TContext> {
  readonly snapshot: MutationSnapshot<TData, TError, TVariables, TContext>;
  connect(): void;
  disconnect(): void;
  update(options: MutationSpec<TData, TError, TVariables, TContext>): void;
  readonly mutate: MutateFunction<TData, TError, TVariables, TContext>;
  readonly mutateAsync: MutateAsyncFunction<TData, TError, TVariables, TContext>;
  reset(): void;
}

/** Binds a mutation watcher to a custom element host lifecycle. */
export function createMutationController<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
>(
  host: QueryHost,
  initialOptions: MutationSpec<TData, TError, TVariables, TContext>,
  onUpdate: (snapshot: MutationSnapshot<TData, TError, TVariables, TContext>) => void,
  explicitClient?: QueryClient,
): WebMutationController<TData, TError, TVariables, TContext> {
  let options = initialOptions;
  let watcher: MutationWatcherHandle<TData, TError, TVariables, TContext> | undefined;
  let unsub: (() => void) | undefined;

  const ensureWatcher = (): MutationWatcherHandle<TData, TError, TVariables, TContext> => {
    if (!watcher) {
      const client = explicitClient ?? resolveQueryClient(host);
      if (!client) {
        throw new Error("No ancestor QueryClient provided via provideQueryClient()");
      }
      watcher = createMutationWatcher(client, options);
    }
    return watcher;
  };

  return {
    get snapshot() {
      return ensureWatcher().get();
    },
    connect(): void {
      const w = ensureWatcher();
      unsub?.();
      unsub = w.subscribe(() => onUpdate(w.get()));
      onUpdate(w.get());
    },
    disconnect(): void {
      unsub?.();
      unsub = undefined;
      watcher?.dispose();
    },
    update(nextOptions): void {
      options = nextOptions;
      watcher?.update(nextOptions);
    },
    mutate: ((v?: TVariables, c?: MutateCallOptions<TData, TError, TVariables, TContext>) =>
      ensureWatcher().mutate(v as TVariables, c)) as MutateFunction<TData, TError, TVariables, TContext>,
    mutateAsync: ((v?: TVariables, c?: MutateCallOptions<TData, TError, TVariables, TContext>) =>
      ensureWatcher().mutateAsync(v as TVariables, c)) as MutateAsyncFunction<TData, TError, TVariables, TContext>,
    reset: () => ensureWatcher().reset(),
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
  RefetchOptions,
  RefetchQueryFilters,
  ResetOptions,
  ResetQueryFilters,
  SetDataOptions,
};
