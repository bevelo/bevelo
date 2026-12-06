// Vue 3 composables over `@bevelo/query` with shallowRef field projections and Suspense support.
// @experimental

import { inject, onScopeDispose, provide, shallowRef, toValue, watch } from "vue";
import type { App, InjectionKey, MaybeRefOrGetter, ShallowRef } from "vue";
import {
  QueryClient,
  createInfiniteWatcher,
  createMutationWatcher,
  createQueriesWatcher,
  createQueryWatcher,
} from "@bevelo/query";
import type {
  FetchPhase,
  InfiniteQuerySpec,
  InfiniteSnapshot,
  MutateCallOptions,
  MutationFilter,
  MutationSnapshot,
  MutationSpec,
  MutationStatus,
  PageData,
  QueryFilter,
  QueryKey,
  QueryRefetchOptions,
  QuerySnapshot,
  QuerySpec,
  QueryStatus,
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

export interface VueInfiniteQueryReturn<TPage, TParam, TError>
  extends Omit<VueQueryReturn<PageData<TPage, TParam>, TError>, "refetch" | "suspense"> {
  readonly hasNextPage: Readonly<ShallowRef<boolean>>;
  readonly hasPreviousPage: Readonly<ShallowRef<boolean>>;
  readonly isFetchingNextPage: Readonly<ShallowRef<boolean>>;
  readonly isFetchingPreviousPage: Readonly<ShallowRef<boolean>>;
  fetchNextPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError>>;
  fetchPreviousPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError>>;
  refetch(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError>>;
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
): VueInfiniteQueryReturn<TQueryFnData, TPageParam, TError> {
  const client = useQueryClient(explicitClient);
  const watcher = createInfiniteWatcher(client, toValue(options));

  watch(
    () => toValue(options),
    (next) => watcher.update(next),
  );

  onScopeDispose(() => watcher.dispose());

  const field = <K extends keyof InfiniteSnapshot<TQueryFnData, TPageParam, TError>>(key: K) =>
    storeRef(watcher, (s) => s[key]) as Readonly<ShallowRef<InfiniteSnapshot<TQueryFnData, TPageParam, TError>[K]>>;

  return {
    data: field("data") as Readonly<ShallowRef<PageData<TQueryFnData, TPageParam> | undefined>>,
    error: field("error") as Readonly<ShallowRef<TError | null>>,
    status: field("status"),
    fetchPhase: field("fetchPhase"),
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
  mutate(variables: TVariables, options?: MutateCallOptions<TData, TError, TVariables, TContext>): void;
  mutateAsync(variables: TVariables, options?: MutateCallOptions<TData, TError, TVariables, TContext>): Promise<TData>;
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
export function useIsFetching(filters?: MaybeRefOrGetter<QueryFilter | undefined>, explicitClient?: QueryClient): Readonly<ShallowRef<number>> {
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
export function useIsMutating(filters?: MaybeRefOrGetter<MutationFilter | undefined>, explicitClient?: QueryClient): Readonly<ShallowRef<number>> {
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
