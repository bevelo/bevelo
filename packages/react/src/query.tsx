// React bindings over `@bevelo/query`: Suspense, ErrorBoundary reset, hydration, and tracked hooks.
// @experimental

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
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
  createQueryClient,
  createQueryWatcher,
  defaultShouldDehydrateMutation,
  defaultShouldDehydrateQuery,
  dehydrate,
  environmentManager,
  focusManager,
  hashKey,
  hashQueryKeyByOptions,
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
  DefinedQuerySnapshot,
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
  SkipToken,
} from "@bevelo/query";
import type { QueryCoreClient } from "@bevelo/query";
import { useEngine } from "./engine";

export const QueryClientContext = createContext<QueryCoreClient | undefined>(undefined);

export interface QueryClientProviderProps {
  readonly client: QueryClient | QueryCoreClient;
  readonly children?: ReactNode;
}

/** Provides a `QueryClient` instance to descendant React trees. */
export function QueryClientProvider(props: QueryClientProviderProps): ReactNode {
  const { client, children } = props;
  useEffect(() => {
    client.mount();
    return () => client.unmount();
  }, [client]);
  return createElement(QueryClientContext.Provider, { value: client }, children);
}

/** Returns the nearest `QueryClient`, or an explicit override when provided. */
export function useQueryClient(explicitClient?: QueryClient): QueryClient {
  const client = explicitClient ?? (useContext(QueryClientContext) as QueryClient | undefined);
  if (!client) {
    throw new Error("No QueryClient set; wrap the tree in <QueryClientProvider client={...}>");
  }
  return client;
}

export const IsRestoringContext = createContext<boolean>(false);

/** Marks a subtree whose persistence layer is actively restoring cache state. */
export function IsRestoringProvider(props: { readonly value: boolean; readonly children?: ReactNode }): ReactNode {
  return createElement(IsRestoringContext.Provider, { value: props.value }, props.children);
}

export function useIsRestoring(): boolean {
  return useContext(IsRestoringContext);
}

export interface QueryErrorResetValue {
  reset(): void;
  clearReset(): void;
  isReset(): boolean;
}

function createErrorResetValue(): QueryErrorResetValue {
  let resetFlag = false;
  return {
    reset: () => {
      resetFlag = true;
    },
    clearReset: () => {
      resetFlag = false;
    },
    isReset: () => resetFlag,
  };
}

const defaultErrorResetValue = createErrorResetValue();
const QueryErrorResetContext = createContext<QueryErrorResetValue>(defaultErrorResetValue);

export interface QueryErrorResetBoundaryProps {
  readonly children: ReactNode | ((value: QueryErrorResetValue) => ReactNode);
}

/** Coordinates error boundary recovery for failed queries under the boundary. */
export function QueryErrorResetBoundary(props: QueryErrorResetBoundaryProps): ReactNode {
  const [value] = useState(createErrorResetValue);
  const content = typeof props.children === "function" ? props.children(value) : props.children;
  return createElement(QueryErrorResetContext.Provider, { value }, content);
}

export function useQueryErrorReset(): QueryErrorResetValue {
  return useContext(QueryErrorResetContext);
}

/** Returns the nearest `QueryErrorResetBoundary` reset controller. */
export const useQueryErrorResetBoundary = useQueryErrorReset;

export interface HydrationBoundaryProps {
  readonly state?: DehydratedCache | null | undefined;
  readonly options?: HydrateOptions | undefined;
  readonly queryClient?: QueryClient | undefined;
  readonly children?: ReactNode;
}

/** Hydrates serialized cache data cleanly once per dehydrated payload. */
export function HydrationBoundary(props: HydrationBoundaryProps): ReactNode {
  const client = useQueryClient(props.queryClient);
  const hydratedRef = useRef<DehydratedCache | null | undefined>(null);
  if (props.state && hydratedRef.current !== props.state) {
    hydratedRef.current = props.state;
    hydrate(client, props.state, props.options);
  }
  return props.children ?? null;
}

const noopSubscribe = (): (() => void) => () => undefined;

function hashQueryKeyWithSpec<TQueryFnData, TError, TData, TQueryKey extends QueryKey>(
  spec: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
): string {
  return spec.queryHash ?? hashQueryKeyByOptions(spec.queryKey, spec);
}

function shouldThrowQueryError<TQueryFnData, TError, TData, TQueryKey extends QueryKey>(
  throwOnError: QuerySpec<TQueryFnData, TError, TData, TQueryKey>["throwOnError"],
  error: TError,
  query: QueryLike<TQueryFnData, TError, TQueryKey>,
): boolean {
  if (typeof throwOnError === "function") {
    return throwOnError(error, query);
  }
  return throwOnError === true;
}

function useSyncedQueryStore<
  TSnapshot extends QuerySnapshot<unknown, unknown>,
  TQueryFnData,
  TError,
  TData,
  TQueryKey extends QueryKey,
>(
  client: QueryClient,
  options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  createWatcher: () => {
    get(): TSnapshot;
    getOptimistic(opts: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): TSnapshot;
    update(opts: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): void;
    subscribe(listener: () => void): () => void;
    getCurrentQuery(): QueryLike<TQueryFnData, TError, TQueryKey>;
    track(snap: TSnapshot): TSnapshot;
    dispose(): void;
  },
): TSnapshot {
  const isRestoring = useIsRestoring();
  const errorReset = useQueryErrorReset();
  const watcher = useEngine(createWatcher);

  useEffect(() => {
    watcher.update(options);
  });

  useEffect(() => {
    errorReset.clearReset();
  }, [errorReset]);

  const subscribe = useCallback(
    (listener: () => void) => (isRestoring ? noopSubscribe() : watcher.subscribe(listener)),
    [watcher, isRestoring],
  );

  const snapshot = useSyncExternalStore(subscribe, watcher.get, () => watcher.getOptimistic(options));
  const currentQuery = watcher.getCurrentQuery();
  const skippedChanged = (options.queryFn === skipToken) === snapshot.isEnabled;
  const boolEnabledChanged =
    typeof options.enabled === "boolean" && !skippedChanged && snapshot.isEnabled !== options.enabled;
  const result =
    currentQuery.queryHash !== hashQueryKeyWithSpec(client.defaultQueryOptions(options)) || skippedChanged || boolEnabledChanged
      ? watcher.getOptimistic(options)
      : snapshot;

  if (result.isError && !result.isFetching && !errorReset.isReset()) {
    if (shouldThrowQueryError(options.throwOnError, result.error as TError, currentQuery)) {
      throw result.error;
    }
  }

  return watcher.track(result);
}

/** Subscribes a React component to a single cached query with tracked property reads. */
export function useQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  queryClient?: QueryClient,
): QuerySnapshot<TData, TError> {
  const client = useQueryClient(queryClient);
  return useSyncedQueryStore(
    client,
    options,
    () =>
      createQueryWatcher(client, options) as unknown as {
        get(): QuerySnapshot<TData, TError>;
        getOptimistic(opts: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): QuerySnapshot<TData, TError>;
        update(opts: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): void;
        subscribe(listener: () => void): () => void;
        getCurrentQuery(): QueryLike<TQueryFnData, TError, TQueryKey>;
        track(snap: QuerySnapshot<TData, TError>): QuerySnapshot<TData, TError>;
        dispose(): void;
      },
  ) as QuerySnapshot<TData, TError>;
}

/** Suspense-enabled query hook that guarantees `data` is defined once resolved. */
export function useSuspenseQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  queryClient?: QueryClient,
): DefinedQuerySnapshot<TData, TError> {
  const client = useQueryClient(queryClient);
  const errorReset = useQueryErrorReset();
  const safeOptions: QuerySpec<TQueryFnData, TError, TData, TQueryKey> = {
    ...options,
    enabled: true,
    gcTime: Math.max(options.gcTime ?? 1_000, 1_000),
    throwOnError: true,
  };
  const result = useQuery(safeOptions, client);

  if (result.isPending || (result.isError && errorReset.isReset())) {
    const entry = client.getQueryCache().build(
      client.defaultQueryOptions(safeOptions) as unknown as QuerySpec<TQueryFnData, TError, unknown, QueryKey>,
    );
    throw entry.promise ?? entry.fetch();
  }

  return result as DefinedQuerySnapshot<TData, TError>;
}

/** Subscribes a React component to paginated/infinite query results. */
export function useInfiniteQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
  queryClient?: QueryClient,
): InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData> {
  const client = useQueryClient(queryClient);
  return useSyncedQueryStore(
    client,
    options as unknown as QuerySpec<PageData<TQueryFnData, TPageParam>, TError, TData, TQueryKey>,
    () =>
      createInfiniteWatcher(client, options) as unknown as {
        get(): InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>;
        getOptimistic(opts: QuerySpec<PageData<TQueryFnData, TPageParam>, TError, TData, TQueryKey>): InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>;
        update(opts: QuerySpec<PageData<TQueryFnData, TPageParam>, TError, TData, TQueryKey>): void;
        subscribe(listener: () => void): () => void;
        getCurrentQuery(): QueryLike<PageData<TQueryFnData, TPageParam>, TError, TQueryKey>;
        track(snap: InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>): InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>;
        dispose(): void;
      },
  );
}

/** Suspense-enabled variant of `useInfiniteQuery`. */
export function useSuspenseInfiniteQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
  queryClient?: QueryClient,
): InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData> {
  const client = useQueryClient(queryClient);
  const errorReset = useQueryErrorReset();
  const safeOptions: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam> = {
    ...options,
    enabled: true,
    gcTime: Math.max(options.gcTime ?? 1_000, 1_000),
    throwOnError: true,
  };
  const result = useInfiniteQuery(safeOptions, client);
  if (result.isPending || (result.isError && errorReset.isReset())) {
    const entry = client.getQueryCache().build(
      client.defaultQueryOptions(
        safeOptions as unknown as QuerySpec<unknown, TError, unknown, QueryKey>,
      ),
    );
    throw entry.promise ?? client.fetchInfiniteQuery(safeOptions);
  }
  return result;
}

type MAXIMUM_DEPTH = 20;

type GetQuerySpec<T> = T extends QuerySpec<infer TQueryFnData, infer TError, infer TData, infer TQueryKey>
  ? QuerySpec<TQueryFnData, TError, TData, TQueryKey>
  : QuerySpec<unknown, Error, unknown, QueryKey>;

type GetQuerySnapshot<T> = T extends {
  queryKey: QueryKey;
  select?: ((data: never) => infer TData) | undefined;
  queryFn?: ((...args: never[]) => infer TFnReturn) | SkipToken | undefined;
  throwOnError?: unknown;
}
  ? T extends QuerySpec<infer QFnData, infer TError, infer TSelected, QueryKey>
    ? QuerySnapshot<
        [TSelected] extends [never]
          ? Awaited<TFnReturn>
          : unknown extends TSelected
            ? QFnData
            : TSelected,
        unknown extends TError ? Error : TError
      >
    : QuerySnapshot<Awaited<TFnReturn> extends infer R ? (unknown extends TData ? R : TData) : unknown, Error>
  : T extends QuerySpec<infer TQueryFnData, infer TError, infer TData, QueryKey>
    ? QuerySnapshot<unknown extends TData ? TQueryFnData : TData, unknown extends TError ? Error : TError>
    : QuerySnapshot<unknown, Error>;

/** Infers normalized query specs across a tuple or dynamic array. */
export type QueriesOptions<
  T extends readonly unknown[],
  TResults extends readonly unknown[] = [],
  Depth extends readonly unknown[] = [],
> = Depth["length"] extends MAXIMUM_DEPTH
  ? readonly QuerySpec<unknown, Error, unknown, QueryKey>[]
  : T extends readonly []
    ? TResults
    : T extends readonly [infer Head]
      ? [...TResults, GetQuerySpec<Head>]
      : T extends readonly [infer Head, ...infer Tail]
        ? QueriesOptions<Tail, [...TResults, GetQuerySpec<Head>], [...Depth, 1]>
        : ReadonlyArray<unknown> extends T
          ? T
          : T extends readonly (infer Element)[]
            ? readonly GetQuerySpec<Element>[]
            : readonly QuerySpec<unknown, Error, unknown, QueryKey>[];

/** Infers per-element `QuerySnapshot` result types across a tuple or array of query specs. */
export type QueriesResults<
  T extends readonly unknown[],
  TResults extends readonly unknown[] = [],
  Depth extends readonly unknown[] = [],
> = Depth["length"] extends MAXIMUM_DEPTH
  ? readonly QuerySnapshot<unknown, Error>[]
  : T extends readonly []
    ? TResults
    : T extends readonly [infer Head]
      ? [...TResults, GetQuerySnapshot<Head>]
      : T extends readonly [infer Head, ...infer Tail]
        ? QueriesResults<Tail, [...TResults, GetQuerySnapshot<Head>], [...Depth, 1]>
        : { readonly [K in keyof T]: GetQuerySnapshot<T[K]> };

export interface UseQueriesOptions<
  T extends readonly unknown[] = readonly QuerySpec<unknown, unknown, unknown, QueryKey>[],
  TCombined = QueriesResults<T>,
> {
  readonly queries:
    | readonly [...QueriesOptions<T>]
    | readonly [...{ [K in keyof T]: GetQuerySpec<T[K]> }];
  readonly combine?: ((results: QueriesResults<T>) => TCombined) | undefined;
}

/** Subscribes to a dynamic or tuple array of parallel queries with optional combination. */
export function useQueries<
  T extends readonly unknown[],
  TCombined = QueriesResults<T>,
>(
  options: {
    readonly queries:
      | readonly [...QueriesOptions<T>]
      | readonly [...{ [K in keyof T]: GetQuerySpec<T[K]> }];
    readonly combine?: ((results: QueriesResults<T>) => TCombined) | undefined;
  },
  queryClient?: QueryClient,
): TCombined {
  const client = useQueryClient(queryClient);
  const isRestoring = useIsRestoring();
  const normalizedQueries = options.queries as readonly QuerySpec<unknown, unknown, unknown, QueryKey>[];
  const normalizedCombine = options.combine as
    | ((results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined)
    | undefined;

  const observer = useEngine(
    () =>
      new QueriesObserver(client, normalizedQueries, {
        ...(normalizedCombine !== undefined ? { combine: normalizedCombine } : {}),
      }),
  );

  const [, getCombinedResult, trackResult] = observer.getOptimisticResult(
    normalizedQueries,
    normalizedCombine,
  );

  useEffect(() => {
    observer.setQueries(normalizedQueries, {
      ...(normalizedCombine !== undefined ? { combine: normalizedCombine } : {}),
    });
  });

  const subscribe = useCallback(
    (listener: () => void) => (isRestoring ? noopSubscribe() : observer.subscribe(listener)),
    [observer, isRestoring],
  );

  useSyncExternalStore(
    subscribe,
    () => observer.getCurrentResult(),
    () => observer.getCurrentResult(),
  );

  return getCombinedResult(trackResult() as readonly QuerySnapshot<unknown, unknown>[]);
}

/** Suspense-enabled parallel query hook. */
export function useSuspenseQueries<
  T extends readonly unknown[],
  TCombined = QueriesResults<T>,
>(
  options: {
    readonly queries:
      | readonly [...QueriesOptions<T>]
      | readonly [...{ [K in keyof T]: GetQuerySpec<T[K]> }];
    readonly combine?: ((results: QueriesResults<T>) => TCombined) | undefined;
  },
  queryClient?: QueryClient,
): TCombined {
  const client = useQueryClient(queryClient);
  const rawQueries = options.queries as readonly QuerySpec<unknown, unknown, unknown, QueryKey>[];
  const normalized = rawQueries.map((q) => ({
    ...q,
    enabled: true,
    gcTime: Math.max(q.gcTime ?? 1_000, 1_000),
  }));
  const results = useQueries({ queries: normalized }, client) as readonly QuerySnapshot<unknown, unknown>[];
  const pendingPromises: Promise<unknown>[] = [];
  for (let i = 0; i < results.length; i += 1) {
    const snap = results[i]!;
    if (snap.isError && !snap.isFetching) throw snap.error;
    if (snap.isPending) {
      pendingPromises.push(client.fetchQuery(normalized[i]!));
    }
  }
  if (pendingPromises.length > 0) {
    throw Promise.all(pendingPromises);
  }
  return options.combine
    ? options.combine(results as unknown as QueriesResults<T>)
    : (results as unknown as TCombined);
}

/** Executes mutations with optimistic updates, serial scope queues, and callbacks. */
export function useMutation<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
>(
  options: MutationSpec<TData, TError, TVariables, TContext>,
  queryClient?: QueryClient,
): MutationSnapshot<TData, TError, TVariables, TContext> {
  const client = useQueryClient(queryClient);
  const watcher = useEngine(() => createMutationWatcher(client, options));

  useEffect(() => {
    watcher.update(options);
  });

  const result = useSyncExternalStore(watcher.subscribe, watcher.get, watcher.get);

  if (result.isError) {
    const shouldThrow =
      typeof options.throwOnError === "function"
        ? options.throwOnError(result.error)
        : options.throwOnError === true;
    if (shouldThrow) {
      throw result.error;
    }
  }

  return result;
}

/** Prefetches a query lazily during render when its cached entry is stale or absent. */
export function usePrefetchQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  queryClient?: QueryClient,
): void {
  const client = useQueryClient(queryClient);
  const state = client.getQueryState(options.queryKey);
  if (!state) {
    void client.prefetchQuery(options);
  }
}

/** Prefetches an infinite query lazily during render when absent from cache. */
export function usePrefetchInfiniteQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  options: FetchInfiniteQueryOptions<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
  queryClient?: QueryClient,
): void {
  const client = useQueryClient(queryClient);
  const state = client.getQueryState(options.queryKey);
  if (!state) {
    void client.prefetchInfiniteQuery(options);
  }
}

const EMPTY_MUTATIONS: readonly never[] = [];
const NOOP_MUTATE = (): void => undefined;

/** Returns the live count of in-flight queries matching `filters`. */
export function useIsFetching(filters?: QueryFilter, queryClient?: QueryClient): number {
  const client = useQueryClient(queryClient);
  const subscribe = useCallback(
    (listener: () => void) => client.getQueryCache().subscribe(listener),
    [client],
  );
  return useSyncExternalStore(
    subscribe,
    () => client.isFetching(filters),
    () => client.isFetching(filters),
  );
}

/** Returns the live count of in-flight mutations matching `filters`. */
export function useIsMutating(filters?: MutationFilter, queryClient?: QueryClient): number {
  const client = useQueryClient(queryClient);
  const subscribe = useCallback(
    (listener: () => void) => client.getMutationCache().subscribe(listener),
    [client],
  );
  return useSyncExternalStore(
    subscribe,
    () => client.isMutating(filters),
    () => client.isMutating(filters),
  );
}

/** Subscribes to projected state slices of matching cached mutations. */
export function useMutationState<TResult = MutationSnapshot<unknown, unknown, unknown, unknown>>(
  options?: {
    readonly filters?: MutationFilter | undefined;
    readonly select?: ((state: MutationSnapshot<unknown, unknown, unknown, unknown>) => TResult) | undefined;
  },
  queryClient?: QueryClient,
): readonly TResult[] {
  const client = useQueryClient(queryClient);
  const subscribe = useCallback(
    (listener: () => void) => client.getMutationCache().subscribe(listener),
    [client],
  );
  const cacheRef = useRef<{
    readonly key: string;
    readonly result: readonly TResult[];
  }>({ key: "", result: EMPTY_MUTATIONS });

  const read = (): readonly TResult[] => {
    const entries = client.getMutationCache().findAll(options?.filters);
    if (entries.length === 0) {
      return EMPTY_MUTATIONS;
    }
    const keyParts: string[] = [];
    for (const m of entries) {
      keyParts.push(`${m.mutationId}:${m.state.status}:${m.state.submittedAt}:${m.state.failureCount}`);
    }
    const key = keyParts.join("|");
    if (key === cacheRef.current.key && cacheRef.current.result.length === entries.length) {
      return cacheRef.current.result;
    }
    const next = entries.map((m) => {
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
      return options?.select ? options.select(snap) : (snap as unknown as TResult);
    });
    cacheRef.current = { key, result: next };
    return next;
  };

  return useSyncExternalStore(subscribe, read, read);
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
  hashQueryKeyByOptions,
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
  DefinedQuerySnapshot,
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
  SkipToken,
};
