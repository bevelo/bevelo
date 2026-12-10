// Vue 3 composables over `@bevelo/query` with shallowRef field projections and Suspense support.
// @experimental

import { inject, onScopeDispose, provide, shallowRef, toValue, watch } from "vue";
import type { App, InjectionKey, MaybeRefOrGetter, ShallowRef } from "vue";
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
import { storeRef } from "./engine-refs";

export const VUE_QUERY_CLIENT: InjectionKey<QueryClient> = Symbol("bevelo.vue.queryClient");

export interface VueQueryPluginOptions {
  readonly queryClient?: QueryClient | undefined;
}

/** Vue plugin providing a shared `QueryClient` instance across the application. */
export const VueQueryPlugin = {
  install(app: App, options: VueQueryPluginOptions = {}): void {
    const client = options.queryClient ?? new QueryClient();
    client.mount();
    app.provide(VUE_QUERY_CLIENT, client);
    app.onUnmount(() => {
      client.unmount();
    });
  },
};

/** Provides a `QueryClient` inside a Vue component setup scope. */
export function provideQueryClient(client: QueryClient): void {
  client.mount();
  provide(VUE_QUERY_CLIENT, client);
  onScopeDispose(() => {
    client.unmount();
  });
}

/** Injects the nearest `QueryClient` from Vue DI context. */
export function useQueryClient(explicitClient?: QueryClient): QueryClient {
  const client = explicitClient ?? inject(VUE_QUERY_CLIENT, undefined);
  if (!client) {
    throw new Error("No QueryClient provided; install VueQueryPlugin or call provideQueryClient(client)");
  }
  return client;
}

export interface VueQueryReturn<TData, TError> {
  readonly data: Readonly<ShallowRef<TData | undefined>>;
  readonly error: Readonly<ShallowRef<TError | null>>;
  readonly status: Readonly<ShallowRef<QueryStatus>>;
  readonly fetchPhase: Readonly<ShallowRef<FetchPhase>>;
  readonly fetchStatus: Readonly<ShallowRef<FetchStatus>>;
  readonly isEnabled: Readonly<ShallowRef<boolean>>;
  readonly isPending: Readonly<ShallowRef<boolean>>;
  readonly isLoading: Readonly<ShallowRef<boolean>>;
  readonly isError: Readonly<ShallowRef<boolean>>;
  readonly isSuccess: Readonly<ShallowRef<boolean>>;
  readonly isFetching: Readonly<ShallowRef<boolean>>;
  readonly isPaused: Readonly<ShallowRef<boolean>>;
  readonly isStale: Readonly<ShallowRef<boolean>>;
  readonly isPlaceholderData: Readonly<ShallowRef<boolean>>;
  readonly failureCount: Readonly<ShallowRef<number>>;
  refetch(options?: QueryRefetchOptions): Promise<QuerySnapshot<TData, TError>>;
  suspense(): Promise<QuerySnapshot<TData, TError>>;
}

/** Reactive query composable exposing shallowRef state projections. */
export function useQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: MaybeRefOrGetter<QuerySpec<TQueryFnData, TError, TData, TQueryKey>>,
  explicitClient?: QueryClient,
): VueQueryReturn<TData, TError> {
  const client = useQueryClient(explicitClient);
  const watcher = createQueryWatcher(client, toValue(options));

  watch(
    () => toValue(options),
    (next) => watcher.update(next),
  );

  onScopeDispose(() => watcher.dispose());

  const field = <K extends keyof QuerySnapshot<TData, TError>>(key: K) =>
    storeRef(watcher, (s) => s[key]) as Readonly<ShallowRef<QuerySnapshot<TData, TError>[K]>>;

  return {
    data: field("data") as Readonly<ShallowRef<TData | undefined>>,
    error: field("error") as Readonly<ShallowRef<TError | null>>,
    status: field("status"),
    fetchPhase: field("fetchPhase"),
    fetchStatus: field("fetchStatus"),
    isEnabled: field("isEnabled"),
    isPending: field("isPending"),
    isLoading: field("isLoading"),
    isError: field("isError"),
    isSuccess: field("isSuccess"),
    isFetching: field("isFetching"),
    isPaused: field("isPaused"),
    isStale: field("isStale"),
    isPlaceholderData: field("isPlaceholderData"),
    failureCount: field("failureCount"),
    refetch: watcher.refetch,
    suspense: async () => {
      const snap = watcher.get();
      if (snap.isPending) {
        return await watcher.refetch();
      }
      return snap;
    },
  };
}

export interface VueInfiniteQueryReturn<TPage, TParam, TError, TData = PageData<TPage, TParam>>
  extends Omit<VueQueryReturn<TData, TError>, "refetch" | "suspense"> {
  readonly hasNextPage: Readonly<ShallowRef<boolean>>;
  readonly hasPreviousPage: Readonly<ShallowRef<boolean>>;
  readonly isFetchingNextPage: Readonly<ShallowRef<boolean>>;
  readonly isFetchingPreviousPage: Readonly<ShallowRef<boolean>>;
  fetchNextPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
  fetchPreviousPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
  refetch(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
}

/** Reactive infinite query composable for Vue 3. */
export function useInfiniteQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  options: MaybeRefOrGetter<InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>>,
  explicitClient?: QueryClient,
): VueInfiniteQueryReturn<TQueryFnData, TPageParam, TError, TData> {
  const client = useQueryClient(explicitClient);
  const watcher = createInfiniteWatcher(client, toValue(options));

  watch(
    () => toValue(options),
    (next) => watcher.update(next),
  );

  onScopeDispose(() => watcher.dispose());

  const field = <K extends keyof InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>>(key: K) =>
    storeRef(watcher, (s) => s[key]) as Readonly<ShallowRef<InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>[K]>>;

  return {
    data: field("data") as Readonly<ShallowRef<TData | undefined>>,
    error: field("error") as Readonly<ShallowRef<TError | null>>,
    status: field("status"),
    fetchPhase: field("fetchPhase"),
    fetchStatus: field("fetchStatus"),
    isEnabled: field("isEnabled"),
    isPending: field("isPending"),
    isLoading: field("isLoading"),
    isError: field("isError"),
    isSuccess: field("isSuccess"),
    isFetching: field("isFetching"),
    isPaused: field("isPaused"),
    isStale: field("isStale"),
    isPlaceholderData: field("isPlaceholderData"),
    failureCount: field("failureCount"),
    hasNextPage: field("hasNextPage"),
    hasPreviousPage: field("hasPreviousPage"),
    isFetchingNextPage: field("isFetchingNextPage"),
    isFetchingPreviousPage: field("isFetchingPreviousPage"),
    fetchNextPage: watcher.fetchNextPage,
    fetchPreviousPage: watcher.fetchPreviousPage,
    refetch: watcher.refetch,
  };
}

/** Watches multiple parallel queries inside Vue setup scope. */
export function useQueries<TCombined = readonly QuerySnapshot<unknown, unknown>[]>(
  options: MaybeRefOrGetter<{
    readonly queries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[];
    readonly combine?: ((results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined) | undefined;
  }>,
  explicitClient?: QueryClient,
): Readonly<ShallowRef<TCombined>> {
  const client = useQueryClient(explicitClient);
  const initial = toValue(options);
  const watcher = createQueriesWatcher(client, initial.queries, initial.combine);

  watch(
    () => toValue(options),
    (next) => watcher.update(next.queries, next.combine),
  );

  onScopeDispose(() => watcher.dispose());
  return storeRef(watcher, (s) => s);
}

export interface VueMutationReturn<TData, TError, TVariables, TContext> {
  readonly data: Readonly<ShallowRef<TData | undefined>>;
  readonly error: Readonly<ShallowRef<TError | null>>;
  readonly status: Readonly<ShallowRef<MutationStatus>>;
  readonly isIdle: Readonly<ShallowRef<boolean>>;
  readonly isPending: Readonly<ShallowRef<boolean>>;
  readonly isError: Readonly<ShallowRef<boolean>>;
  readonly isSuccess: Readonly<ShallowRef<boolean>>;
  readonly variables: Readonly<ShallowRef<TVariables | undefined>>;
  readonly mutate: MutateFunction<TData, TError, TVariables, TContext>;
  readonly mutateAsync: MutateAsyncFunction<TData, TError, TVariables, TContext>;
  reset(): void;
}

/** Executes mutations inside Vue setup scope with shallowRef status updates. */
export function useMutation<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
>(
  options: MaybeRefOrGetter<MutationSpec<TData, TError, TVariables, TContext>>,
  explicitClient?: QueryClient,
): VueMutationReturn<TData, TError, TVariables, TContext> {
  const client = useQueryClient(explicitClient);
  const watcher = createMutationWatcher(client, toValue(options));

  watch(
    () => toValue(options),
    (next) => watcher.update(next),
  );

  onScopeDispose(() => watcher.dispose());

  const field = <K extends keyof MutationSnapshot<TData, TError, TVariables, TContext>>(key: K) =>
    storeRef(watcher, (s) => s[key]) as Readonly<ShallowRef<MutationSnapshot<TData, TError, TVariables, TContext>[K]>>;

  return {
    data: field("data") as Readonly<ShallowRef<TData | undefined>>,
    error: field("error") as Readonly<ShallowRef<TError | null>>,
    status: field("status"),
    isIdle: field("isIdle"),
    isPending: field("isPending"),
    isError: field("isError"),
    isSuccess: field("isSuccess"),
    variables: field("variables") as Readonly<ShallowRef<TVariables | undefined>>,
    mutate: watcher.mutate,
    mutateAsync: watcher.mutateAsync,
    reset: watcher.reset,
  };
}

/** Returns a shallowRef tracking active query count. */
export function useIsFetching(
  filters?: MaybeRefOrGetter<QueryFilter | undefined>,
  explicitClient?: QueryClient,
): Readonly<ShallowRef<number>> {
  const client = useQueryClient(explicitClient);
  const count = shallowRef(client.isFetching(toValue(filters)));
  const sync = (): void => {
    count.value = client.isFetching(toValue(filters));
  };
  const unsub = client.getQueryCache().subscribe(sync);
  watch(() => toValue(filters), sync);
  onScopeDispose(unsub);
  return count;
}

/** Returns a shallowRef tracking active mutation count. */
export function useIsMutating(
  filters?: MaybeRefOrGetter<MutationFilter | undefined>,
  explicitClient?: QueryClient,
): Readonly<ShallowRef<number>> {
  const client = useQueryClient(explicitClient);
  const count = shallowRef(client.isMutating(toValue(filters)));
  const sync = (): void => {
    count.value = client.isMutating(toValue(filters));
  };
  const unsub = client.getMutationCache().subscribe(sync);
  watch(() => toValue(filters), sync);
  onScopeDispose(unsub);
  return count;
}

const NOOP_MUTATE = (): void => undefined;

/** Tracks projected state slices across matching cached mutations in Vue 3. */
export function useMutationState<TResult = MutationSnapshot<unknown, unknown, unknown, unknown>>(
  options?: MaybeRefOrGetter<{
    readonly filters?: MutationFilter | undefined;
    readonly select?: ((state: MutationSnapshot<unknown, unknown, unknown, unknown>) => TResult) | undefined;
  }>,
  explicitClient?: QueryClient,
): Readonly<ShallowRef<readonly TResult[]>> {
  const client = useQueryClient(explicitClient);
  const read = (): readonly TResult[] => {
    const resolved = toValue(options);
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
  const state = shallowRef<readonly TResult[]>(read());
  const sync = (): void => {
    state.value = read();
  };
  const unsub = client.getMutationCache().subscribe(sync);
  watch(() => toValue(options), sync);
  onScopeDispose(unsub);
  return state;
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
