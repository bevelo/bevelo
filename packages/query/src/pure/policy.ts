// Pure staleness, retry backoff, network scheduling, page clamping, and typed spec builders.
import type {
  FetchDirection,
  InfiniteQuerySpec,
  MutationSpec,
  NetworkPolicy,
  PageData,
  QueryEntryState,
  QueryKey,
  QueryLike,
  QuerySpec,
  RetryDelay,
  RetryPolicy,
  StaleWindow,
  TaggedKey,
} from "./types";

/** Resolves dynamic or static staleness window into milliseconds (`Infinity` for static). */
export function resolveStaleMs<TData, TError, TQueryKey extends QueryKey = QueryKey>(
  staleTime: StaleWindow<TData, TError, TQueryKey> | undefined,
  state: QueryEntryState<TData, TError>,
  query?: QueryLike<TData, TError, TQueryKey>,
) {
  const resolved =
    typeof staleTime === "function"
      ? staleTime(
          query ?? {
            queryKey: [] as unknown as TQueryKey,
            queryHash: "",
            state,
            meta: undefined,
            options: {},
            isStale: () => isEntryStale(state, 0, 0),
            isStaleByTime: (ms = 0) => isEntryStale(state, ms, 0),
          },
        )
      : staleTime;
  return resolved === "static" ? Infinity : resolved ?? 0;
}

/** Returns true when a query entry must be treated as stale at `now`. */
export function isEntryStale<TData, TError, TQueryKey extends QueryKey = QueryKey>(
  state: QueryEntryState<TData, TError>,
  staleTime: StaleWindow<TData, TError, TQueryKey> | undefined,
  now: number,
  query?: QueryLike<TData, TError, TQueryKey>,
): boolean {
  if ((state.data === undefined && state.status === "pending") || state.invalidated) return true;
  const windowMs = resolveStaleMs(staleTime, state, query);
  if (windowMs === Infinity) return false;
  return windowMs <= 0 || state.dataUpdatedAt === 0 || now - state.dataUpdatedAt >= windowMs;
}

/** Decides whether another attempt should run after `failureCount` failures (1-based after failure). */
export function shouldRetryAttempt<TError>(
  policy: RetryPolicy<TError> | undefined,
  failureCount: number,
  error: TError,
  isServer: boolean,
) {
  if (typeof policy === "boolean") return policy;
  if (typeof policy === "function") return policy(failureCount, error);
  return failureCount <= (typeof policy === "number" ? policy : isServer ? 0 : 3);
}

/** Computes exponential backoff in milliseconds, capped at 30 seconds by default. */
export function computeBackoffMs<TError>(
  delay: RetryDelay<TError> | undefined,
  attemptIndex: number,
  error: TError,
) {
  const raw =
    typeof delay === "function"
      ? delay(attemptIndex, error)
      : typeof delay === "number"
        ? delay
        : Math.min(1000 * 2 ** attemptIndex, 30_000);
  return Math.max(0, raw);
}

/** Determines whether an attempt can execute immediately or should pause while offline. */
export function resolveNetworkAction(
  policy: NetworkPolicy | undefined,
  online: boolean,
  hasRunOnce: boolean,
) {
  return policy === "always" || online || (policy === "offline-first" && !hasRunOnce) ? ("run" as const) : ("pause" as const);
}

/** Applies a `maxPages` sliding window after appending/prepending a page. */
export function clampPages<TPage, TParam>(
  data: PageData<TPage, TParam>,
  maxPages: number | undefined,
  direction: FetchDirection,
): PageData<TPage, TParam> {
  if (maxPages === undefined || maxPages <= 0 || data.pages.length <= maxPages) {
    return data;
  }
  const excess = data.pages.length - maxPages;
  if (direction === "forward") {
    return {
      pages: data.pages.slice(excess),
      pageParams: data.pageParams.slice(excess),
    };
  }
  return {
    pages: data.pages.slice(0, maxPages),
    pageParams: data.pageParams.slice(0, maxPages),
  };
}

/** Reusable builder that tags `queryKey` with phantom data and error types. */
export function querySpec<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  spec: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
): Omit<QuerySpec<TQueryFnData, TError, TData, TQueryKey>, "queryKey"> & {
  readonly queryKey: TaggedKey<TQueryKey, TQueryFnData, TError>;
} {
  return spec as Omit<QuerySpec<TQueryFnData, TError, TData, TQueryKey>, "queryKey"> & {
    readonly queryKey: TaggedKey<TQueryKey, TQueryFnData, TError>;
  };
}

/** Creates a strongly typed query configuration object with tagged `queryKey` inference. */
export const queryOptions = querySpec;

/** Reusable infinite query builder that tags `queryKey` with `PageData` types. */
export function infiniteQuerySpec<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  spec: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
): Omit<InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>, "queryKey"> & {
  readonly queryKey: TaggedKey<TQueryKey, PageData<TQueryFnData, TPageParam>, TError>;
} {
  return spec as Omit<InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>, "queryKey"> & {
    readonly queryKey: TaggedKey<TQueryKey, PageData<TQueryFnData, TPageParam>, TError>;
  };
}

/** Creates a strongly typed infinite query configuration object with tagged `queryKey` inference. */
export const infiniteQueryOptions = infiniteQuerySpec;

/** Identity helper for typing reusable mutation specifications. */
export function mutationSpec<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
>(
  spec: MutationSpec<TData, TError, TVariables, TContext>,
): MutationSpec<TData, TError, TVariables, TContext> {
  return spec;
}

/** Creates a strongly typed mutation configuration object. */
export const mutationOptions = mutationSpec;
