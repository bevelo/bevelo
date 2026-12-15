// Core React bindings over single-query `@bevelo/query/query` without barrel imports.
// Internal shared module backing both `@bevelo/react/query-basic` and `@bevelo/react/query`.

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
import { shallowEqualRecord } from "@bevelo/runtime/equal";
import { hashQueryKeyByOptions, samePrimitiveKey, skipToken } from "@bevelo/query/core";
import type {
  BivariantFn,
  DefinedQuerySnapshot,
  QueryKey,
  QueryLike,
  QuerySnapshot,
  QuerySpec,
} from "@bevelo/query/core";
import { createQueryStore } from "@bevelo/query/query";
import type { QueryCoreClient } from "@bevelo/query/query";
import type { QueryClient } from "@bevelo/query";
import { useEngine } from "./engine";

export const QueryClientContext = /* @__PURE__ */ createContext<QueryCoreClient | undefined>(undefined);

export interface QueryClientProviderProps {
  readonly client: QueryCoreClient;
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
    throw new Error("No QueryClient set");
  }
  return client;
}

export const IsRestoringContext = /* @__PURE__ */ createContext<boolean>(false);

/** Marks a subtree whose persistence layer is actively restoring cache state. */
export function IsRestoringProvider(props: { readonly value: boolean; readonly children?: ReactNode }): ReactNode {
  return createElement(IsRestoringContext.Provider, { value: props.value }, props.children);
}

export function useIsRestoring() {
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

const defaultErrorResetValue = /* @__PURE__ */ createErrorResetValue();
const QueryErrorResetContext = /* @__PURE__ */ createContext<QueryErrorResetValue>(defaultErrorResetValue);

export interface QueryErrorResetBoundaryProps {
  readonly children: ReactNode | ((value: QueryErrorResetValue) => ReactNode);
}

/** Coordinates error boundary recovery for failed queries under the boundary. */
export function QueryErrorResetBoundary(props: QueryErrorResetBoundaryProps): ReactNode {
  const [value] = useState(createErrorResetValue);
  const content = typeof props.children === "function" ? props.children(value) : props.children;
  return createElement(QueryErrorResetContext.Provider, { value }, content);
}

export function useQueryErrorReset() {
  return useContext(QueryErrorResetContext);
}

/** Returns the nearest `QueryErrorResetBoundary` reset controller. */
export const useQueryErrorResetBoundary = useQueryErrorReset;

export const noopSubscribe = (): (() => void) => () => undefined;

export type SyncedQueryOptions<TQueryKey extends QueryKey> = {
  readonly queryKey: TQueryKey;
  readonly queryHash?: string | undefined;
  readonly queryKeyHashFn?: BivariantFn<[queryKey: TQueryKey], string> | undefined;
  readonly queryFn?: unknown;
  readonly enabled?: unknown;
  readonly throwOnError?: unknown;
};

export function hashQueryKeyWithSpec<TQueryKey extends QueryKey>(spec: SyncedQueryOptions<TQueryKey>) {
  return spec.queryHash ?? hashQueryKeyByOptions(spec.queryKey, spec);
}

function sameShallowOptions(a: SyncedQueryOptions<QueryKey>, b: SyncedQueryOptions<QueryKey>) {
  return (
    a === b ||
    (samePrimitiveKey(a.queryKey, b.queryKey) &&
      shallowEqualRecord(a, a.queryKey === b.queryKey ? b : { ...b, queryKey: a.queryKey }))
  );
}

export function useSyncedQueryStore<
  TSnapshot extends QuerySnapshot<unknown, unknown>,
  TOptions extends SyncedQueryOptions<TQueryKey>,
  TQueryFnData,
  TError,
  TQueryKey extends QueryKey,
>(
  client: QueryCoreClient,
  options: TOptions,
  createWatcher: () => {
    get(): TSnapshot;
    getOptimistic(opts: TOptions): TSnapshot;
    update(opts: TOptions): void;
    subscribe(listener: () => void): () => void;
    getCurrentQuery(): QueryLike<TQueryFnData, TError, TQueryKey>;
    track(snap: TSnapshot): TSnapshot;
    dispose(): void;
  },
): TSnapshot {
  const isRestoring = useContext(IsRestoringContext);
  const errorReset = useContext(QueryErrorResetContext);
  const watcher = useEngine(createWatcher);
  const lastSynced = useRef<{ readonly client: QueryCoreClient; readonly options: TOptions } | null>(null);

  useEffect(() => {
    const prev = lastSynced.current;
    if (prev !== null && prev.client === client && sameShallowOptions(prev.options, options)) return;
    lastSynced.current = { client, options };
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
  const customHash =
    options.queryHash !== undefined ||
    options.queryKeyHashFn !== undefined ||
    client.getDefaultOptions().queries?.queryKeyHashFn !== undefined;
  let staleRender = skippedChanged || boolEnabledChanged;
  if (!staleRender) {
    if (customHash) {
      const spec = client.defaultQueryOptions(options);
      staleRender = currentQuery.queryHash !== (spec.queryHash ?? hashQueryKeyByOptions(spec.queryKey, spec));
    } else {
      staleRender = !samePrimitiveKey(currentQuery.queryKey, options.queryKey);
    }
  }
  const result = staleRender ? watcher.getOptimistic(options) : snapshot;

  if (
    result.isError &&
    !result.isFetching &&
    !errorReset.isReset() &&
    (typeof options.throwOnError === "function"
      ? (options.throwOnError as (error: TError, query: QueryLike<TQueryFnData, TError, TQueryKey>) => boolean)(
          result.error as TError,
          currentQuery,
        )
      : options.throwOnError === true)
  ) {
    throw result.error;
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
  queryClient?: QueryCoreClient,
): QuerySnapshot<TData, TError> {
  const client = (queryClient as QueryClient | undefined) ?? useQueryClient();
  return useSyncedQueryStore<
    QuerySnapshot<TData, TError>,
    QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
    TQueryFnData,
    TError,
    TQueryKey
  >(client, options, () => createQueryStore(client, options));
}

/** Suspense-enabled query hook that guarantees `data` is defined once resolved. */
export function useSuspenseQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  queryClient?: QueryCoreClient,
): DefinedQuerySnapshot<TData, TError> {
  const client = (queryClient as QueryClient | undefined) ?? useQueryClient();
  const errorReset = useQueryErrorReset();
  const safeOptions: QuerySpec<TQueryFnData, TError, TData, TQueryKey> = {
    ...options,
    enabled: true,
    gcTime: Math.max(options.gcTime ?? 1_000, 1_000),
    throwOnError: true,
  };
  const result = useQuery(safeOptions, client);

  if (result.isPending || (result.isError && errorReset.isReset())) {
    const entry = client.getQueryCache().build(client.defaultQueryOptions(safeOptions));
    throw entry.promise ?? entry.fetch();
  }

  return result as DefinedQuerySnapshot<TData, TError>;
}
