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

export interface SolidInfiniteQueryResult<TPage, TParam, TError>
  extends Omit<SolidQueryResult<PageData<TPage, TParam>, TError>, "snapshot" | "refetch"> {
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly isFetchingPreviousPage: boolean;
  readonly snapshot: Accessor<InfiniteSnapshot<TPage, TParam, TError>>;
  fetchNextPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError>>;
  fetchPreviousPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError>>;
  refetch(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TPage, TParam, TError>>;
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
): SolidInfiniteQueryResult<TQueryFnData, TPageParam, TError> {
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
  mutate(variables: TVariables, options?: MutateCallOptions<TData, TError, TVariables, TContext>): void;
  mutateAsync(variables: TVariables, options?: MutateCallOptions<TData, TError, TVariables, TContext>): Promise<TData>;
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
