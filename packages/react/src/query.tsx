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
  QueryClient,
  createInfiniteWatcher,
  createMutationWatcher,
  createQueriesWatcher,
  createQueryWatcher,
} from "@bevelo/query";
import type {
  DehydratedCache,
  DefinedQuerySnapshot,
  HydrateOptions,
  InfiniteQuerySpec,
  InfiniteSnapshot,
  MutateCallOptions,
  MutationFilter,
  MutationSnapshot,
  MutationSpec,
  PageData,
  QueryFilter,
  QueryKey,
  QueryRefetchOptions,
  QuerySnapshot,
  QuerySpec,
} from "@bevelo/query";
import { useEngine } from "./engine";

export const QueryClientContext = createContext<QueryClient | undefined>(undefined);

export interface QueryClientProviderProps {
  readonly client: QueryClient;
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
  const client = explicitClient ?? useContext(QueryClientContext);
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
    client.hydrate(props.state, props.options);
  }
  return props.children ?? null;
}

const noopSubscribe = (): (() => void) => () => undefined;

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
  const isRestoring = useIsRestoring();
  const errorReset = useQueryErrorReset();
  const watcher = useEngine(() => createQueryWatcher(client, options));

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

  const snapshot = useSyncExternalStore(
    subscribe,
    () => watcher.get(),
    () => watcher.getOptimistic(options),
  );

  if (snapshot.isError && !snapshot.isFetching && !errorReset.isReset()) {
    const shouldThrow =
      typeof options.throwOnError === "function"
        ? options.throwOnError(snapshot.error, client.getQueryState(options.queryKey)!)
        : options.throwOnError === true;
    if (shouldThrow) {
      throw snapshot.error;
    }
  }

  return watcher.track(snapshot);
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
): InfiniteSnapshot<TQueryFnData, TPageParam, TError> {
  const client = useQueryClient(queryClient);
  const isRestoring = useIsRestoring();
  const watcher = useEngine(() => createInfiniteWatcher(client, options));

  useEffect(() => {
    watcher.update(options);
  });

  const subscribe = useCallback(
    (listener: () => void) => (isRestoring ? noopSubscribe() : watcher.subscribe(listener)),
    [watcher, isRestoring],
  );

  const snapshot = useSyncExternalStore(
    subscribe,
    () => watcher.get(),
    () => watcher.getOptimistic(options),
  );

  return watcher.track(snapshot);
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
): InfiniteSnapshot<TQueryFnData, TPageParam, TError> {
  const client = useQueryClient(queryClient);
  const safeOptions: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam> = {
    ...options,
    enabled: true,
    gcTime: Math.max(options.gcTime ?? 1_000, 1_000),
    throwOnError: true,
  };
  const result = useInfiniteQuery(safeOptions, client);
  if (result.isPending) {
    throw client.fetchInfiniteQuery(safeOptions);
  }
  return result;
}

export interface UseQueriesOptions<TCombined = readonly QuerySnapshot<unknown, unknown>[]> {
  readonly queries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[];
  readonly combine?: ((results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined) | undefined;
}

/** Subscribes to a dynamic array of parallel queries with optional combination. */
export function useQueries<TCombined = readonly QuerySnapshot<unknown, unknown>[]>(
  options: UseQueriesOptions<TCombined>,
  queryClient?: QueryClient,
): TCombined {
  const client = useQueryClient(queryClient);
  const isRestoring = useIsRestoring();
  const watcher = useEngine(() => createQueriesWatcher(client, options.queries, options.combine));

  useEffect(() => {
    watcher.update(options.queries, options.combine);
  });

  const subscribe = useCallback(
    (listener: () => void) => (isRestoring ? noopSubscribe() : watcher.subscribe(listener)),
    [watcher, isRestoring],
  );

  return useSyncExternalStore(
    subscribe,
    () => watcher.get(),
    () => watcher.getOptimistic(options.queries, options.combine),
  );
}

/** Suspense-enabled parallel query hook. */
export function useSuspenseQueries<TCombined = readonly QuerySnapshot<unknown, unknown>[]>(
  options: UseQueriesOptions<TCombined>,
  queryClient?: QueryClient,
): TCombined {
  const client = useQueryClient(queryClient);
  const normalized = options.queries.map((q) => ({
    ...q,
    enabled: true,
    gcTime: Math.max(q.gcTime ?? 1_000, 1_000),
  }));
  const results = useQueries({ queries: normalized }, client);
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
  return options.combine ? options.combine(results) : (results as unknown as TCombined);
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

  return useSyncExternalStore(watcher.subscribe, watcher.get, watcher.get);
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
  options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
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

export type {
  DehydratedCache,
  DefinedQuerySnapshot,
  HydrateOptions,
  InfiniteQuerySpec,
  InfiniteSnapshot,
  MutateCallOptions,
  MutationFilter,
  MutationSnapshot,
  MutationSpec,
  PageData,
  QueryFilter,
  QueryKey,
  QueryRefetchOptions,
  QuerySnapshot,
  QuerySpec,
};
