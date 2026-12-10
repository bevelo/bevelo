// Solid primitives over `@bevelo/query`, updating accessors synchronously within effect owners.
// @experimental

import {
  createComponent,
  createContext,
  createEffect,
  createRenderEffect,
  createSignal,
  onCleanup,
  untrack,
  useContext,
} from "solid-js";
import type { Accessor, JSX } from "solid-js";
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
import { storeSignal } from "./engine-signal";

export const QueryClientContext = createContext<QueryClient | undefined>(undefined);

/** Provides a `QueryClient` instance to descendant Solid components. */
export function QueryClientProvider(props: { readonly client: QueryClient; readonly children?: JSX.Element }): JSX.Element {
  createEffect(() => {
    props.client.mount();
    onCleanup(() => props.client.unmount());
  });
  return createComponent(QueryClientContext.Provider, {
    value: props.client,
    get children() {
      return props.children;
    },
  });
}

/** Reads the nearest `QueryClient` from Solid context. */
export function useQueryClient(explicitClient?: QueryClient): QueryClient {
  const client = explicitClient ?? useContext(QueryClientContext);
  if (!client) {
    throw new Error("No QueryClient set; wrap the tree in <QueryClientProvider client={...}>");
  }
  return client;
}

export interface SolidQueryResult<TData, TError> {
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
  readonly snapshot: Accessor<QuerySnapshot<TData, TError>>;
  refetch(options?: QueryRefetchOptions): Promise<QuerySnapshot<TData, TError>>;
}

/** Creates a reactive query subscription whose properties read a Solid signal. */
export function createQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: Accessor<QuerySpec<TQueryFnData, TError, TData, TQueryKey>>,
  explicitClient?: QueryClient,
): SolidQueryResult<TData, TError> {
  const client = useQueryClient(explicitClient);
  const watcher = createQueryWatcher(client, untrack(options));
  const sig = storeSignal(watcher);
  createRenderEffect(() => watcher.update(options()));
  onCleanup(() => watcher.dispose());

  return {
    get data() {
      return sig().data;
    },
    get error() {
      return sig().error;
    },
    get status() {
      return sig().status;
    },
    get fetchPhase() {
      return sig().fetchPhase;
    },
    get fetchStatus() {
      return sig().fetchStatus;
    },
    get isEnabled() {
      return sig().isEnabled;
    },
    get isPending() {
      return sig().isPending;
    },
    get isLoading() {
      return sig().isLoading;
    },
    get isError() {
      return sig().isError;
    },
    get isSuccess() {
      return sig().isSuccess;
    },
    get isFetching() {
      return sig().isFetching;
    },
    get isPaused() {
      return sig().isPaused;
    },
    get isStale() {
      return sig().isStale;
    },
    get isPlaceholderData() {
      return sig().isPlaceholderData;
    },
    get failureCount() {
      return sig().failureCount;
    },
    snapshot: sig,
    refetch: watcher.refetch,
  };
}

export const useQuery = createQuery;

export interface SolidInfiniteQueryResult<TPage, TParam, TError, TData = PageData<TPage, TParam>>
  extends Omit<SolidQueryResult<TData, TError>, "snapshot" | "refetch"> {
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly isFetchingPreviousPage: boolean;
  readonly snapshot: Accessor<InfiniteSnapshot<TPage, TParam, TError, TData>>;
  fetchNextPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
  fetchPreviousPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
  refetch(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
}

/** Creates an infinite query primitive in Solid. */
export function createInfiniteQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  options: Accessor<InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>>,
  explicitClient?: QueryClient,
): SolidInfiniteQueryResult<TQueryFnData, TPageParam, TError, TData> {
  const client = useQueryClient(explicitClient);
  const watcher = createInfiniteWatcher(client, untrack(options));
  const sig = storeSignal(watcher);
  createRenderEffect(() => watcher.update(options()));
  onCleanup(() => watcher.dispose());

  return {
    get data() {
      return sig().data;
    },
    get error() {
      return sig().error;
    },
    get status() {
      return sig().status;
    },
    get fetchPhase() {
      return sig().fetchPhase;
    },
    get fetchStatus() {
      return sig().fetchStatus;
    },
    get isEnabled() {
      return sig().isEnabled;
    },
    get isPending() {
      return sig().isPending;
    },
    get isLoading() {
      return sig().isLoading;
    },
    get isError() {
      return sig().isError;
    },
    get isSuccess() {
      return sig().isSuccess;
    },
    get isFetching() {
      return sig().isFetching;
    },
    get isPaused() {
      return sig().isPaused;
    },
    get isStale() {
      return sig().isStale;
    },
    get isPlaceholderData() {
      return sig().isPlaceholderData;
    },
    get failureCount() {
      return sig().failureCount;
    },
    get hasNextPage() {
      return sig().hasNextPage;
    },
    get hasPreviousPage() {
      return sig().hasPreviousPage;
    },
    get isFetchingNextPage() {
      return sig().isFetchingNextPage;
    },
    get isFetchingPreviousPage() {
      return sig().isFetchingPreviousPage;
    },
    snapshot: sig,
    fetchNextPage: watcher.fetchNextPage,
    fetchPreviousPage: watcher.fetchPreviousPage,
    refetch: watcher.refetch,
  };
}

export const useInfiniteQuery = createInfiniteQuery;

/** Watches parallel queries in Solid and returns an accessor to combined results. */
export function createQueries<TCombined = readonly QuerySnapshot<unknown, unknown>[]>(
  options: Accessor<{
    readonly queries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[];
    readonly combine?: ((results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined) | undefined;
  }>,
  explicitClient?: QueryClient,
): Accessor<TCombined> {
  const client = useQueryClient(explicitClient);
  const init = untrack(options);
  const watcher = createQueriesWatcher(client, init.queries, init.combine);
  const sig = storeSignal(watcher);
  createRenderEffect(() => {
    const next = options();
    watcher.update(next.queries, next.combine);
  });
  onCleanup(() => watcher.dispose());
  return sig;
}

export const useQueries = createQueries;

export interface SolidMutationResult<TData, TError, TVariables, TContext> {
  readonly data: TData | undefined;
  readonly error: TError | null;
  readonly status: MutationStatus;
  readonly isIdle: boolean;
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly isSuccess: boolean;
  readonly variables: TVariables | undefined;
  readonly snapshot: Accessor<MutationSnapshot<TData, TError, TVariables, TContext>>;
  readonly mutate: MutateFunction<TData, TError, TVariables, TContext>;
  readonly mutateAsync: MutateAsyncFunction<TData, TError, TVariables, TContext>;
  reset(): void;
}

/** Creates a mutation primitive in Solid. */
export function createMutation<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
>(
  options: Accessor<MutationSpec<TData, TError, TVariables, TContext>>,
  explicitClient?: QueryClient,
): SolidMutationResult<TData, TError, TVariables, TContext> {
  const client = useQueryClient(explicitClient);
  const watcher = createMutationWatcher(client, untrack(options));
  const sig = storeSignal(watcher);
  createRenderEffect(() => watcher.update(options()));
  onCleanup(() => watcher.dispose());

  return {
    get data() {
      return sig().data;
    },
    get error() {
      return sig().error;
    },
    get status() {
      return sig().status;
    },
    get isIdle() {
      return sig().isIdle;
    },
    get isPending() {
      return sig().isPending;
    },
    get isError() {
      return sig().isError;
    },
    get isSuccess() {
      return sig().isSuccess;
    },
    get variables() {
      return sig().variables;
    },
    snapshot: sig,
    mutate: watcher.mutate,
    mutateAsync: watcher.mutateAsync,
    reset: watcher.reset,
  };
}

export const useMutation = createMutation;

/** Tracks in-flight query count in Solid. */
export function createIsFetching(filters?: Accessor<QueryFilter | undefined>, explicitClient?: QueryClient): Accessor<number> {
  const client = useQueryClient(explicitClient);
  const [count, setCount] = createSignal(client.isFetching(filters?.()));
  const sync = (): void => {
    setCount(client.isFetching(filters?.()));
  };
  createRenderEffect(sync);
  onCleanup(client.getQueryCache().subscribe(sync));
  return count;
}

export const useIsFetching = createIsFetching;

/** Tracks in-flight mutation count in Solid. */
export function createIsMutating(filters?: Accessor<MutationFilter | undefined>, explicitClient?: QueryClient): Accessor<number> {
  const client = useQueryClient(explicitClient);
  const [count, setCount] = createSignal(client.isMutating(filters?.()));
  const sync = (): void => {
    setCount(client.isMutating(filters?.()));
  };
  createRenderEffect(sync);
  onCleanup(client.getMutationCache().subscribe(sync));
  return count;
}

export const useIsMutating = createIsMutating;

const NOOP_MUTATE = (): void => undefined;

/** Tracks projected state slices across matching cached mutations in Solid. */
export function createMutationState<TResult = MutationSnapshot<unknown, unknown, unknown, unknown>>(
  options?: Accessor<{
    readonly filters?: MutationFilter | undefined;
    readonly select?: ((state: MutationSnapshot<unknown, unknown, unknown, unknown>) => TResult) | undefined;
  }>,
  explicitClient?: QueryClient,
): Accessor<readonly TResult[]> {
  const client = useQueryClient(explicitClient);
  const read = (): readonly TResult[] => {
    const resolved = options?.();
    return client.getMutationCache().findAll(resolved?.filters).map((m) => {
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
  };
  const [state, setState] = createSignal<readonly TResult[]>(read());
  const sync = (): void => {
    setState(() => read());
  };
  createRenderEffect(sync);
  onCleanup(client.getMutationCache().subscribe(sync));
  return state;
}

export const useMutationState = createMutationState;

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
