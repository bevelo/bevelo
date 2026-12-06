// Pure staleness, retry backoff, network scheduling, page clamping, and typed spec builders.
import type {
  FetchDirection,
  InfiniteQuerySpec,
  MutationSpec,
  NetworkPolicy,
  PageData,
  QueryEntryState,
  QueryKey,
  QuerySpec,
  RetryDelay,
  RetryPolicy,
  StaleWindow,
  TaggedKey,
} from "./types";

/** Resolves dynamic or static staleness window into milliseconds (`Infinity` for static). */
export function resolveStaleMs<TData, TError>(
  staleTime: StaleWindow<TData, TError> | undefined,
  state: QueryEntryState<TData, TError>,
): number {
  const resolved = typeof staleTime === "function" ? staleTime(state) : staleTime;
  if (resolved === "static") return Infinity;
  return resolved ?? 0;
}

/** Returns true when a query entry must be treated as stale at `now`. */
export function isEntryStale<TData, TError>(
  state: QueryEntryState<TData, TError>,
  staleTime: StaleWindow<TData, TError> | undefined,
  now: number,
): boolean {
  if (state.data === undefined && state.status === "pending") return true;
  if (state.invalidated) return true;
  const windowMs = resolveStaleMs(staleTime, state);
  if (windowMs === Infinity) return false;
  if (windowMs <= 0) return true;
  if (state.dataUpdatedAt === 0) return true;
  return now - state.dataUpdatedAt >= windowMs;
}

/** Decides whether another attempt should run after `failureCount` failures (1-based after failure). */
export function shouldRetryAttempt<TError>(
  policy: RetryPolicy<TError> | undefined,
  failureCount: number,
  error: TError,
  isServer: boolean,
): boolean {
  if (policy === false) return false;
  if (typeof policy === "function") return policy(failureCount, error);
  if (policy === true) return true;
  const maxRetries = typeof policy === "number" ? policy : isServer ? 0 : 3;
  return failureCount <= maxRetries;
}

/** Computes exponential backoff in milliseconds, capped at 30 seconds by default. */
export function computeBackoffMs<TError>(
  delay: RetryDelay<TError> | undefined,
  attemptIndex: number,
  error: TError,
): number {
  if (typeof delay === "function") {
    return Math.max(0, delay(attemptIndex, error));
  }
  if (typeof delay === "number") {
    return Math.max(0, delay);
  }
  return Math.min(1000 * 2 ** attemptIndex, 30_000);
}

/** Determines whether an attempt can execute immediately or should pause while offline. */
export function resolveNetworkAction(
  policy: NetworkPolicy | undefined,
  online: boolean,
  hasRunOnce: boolean,
): "run" | "pause" {
  const mode = policy ?? "online";
  if (mode === "always") return "run";
  if (online) return "run";
  if (mode === "offline-first" && !hasRunOnce) return "run";
  return "pause";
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
): Omit<QuerySpec<TQueryFnData, TError, TData, TaggedKey<TQueryKey, TQueryFnData, TError>>, "queryKey"> & {
  readonly queryKey: TaggedKey<TQueryKey, TQueryFnData, TError>;
} {
  return spec as Omit<
    QuerySpec<TQueryFnData, TError, TData, TaggedKey<TQueryKey, TQueryFnData, TError>>,
    "queryKey"
  > & {
    readonly queryKey: TaggedKey<TQueryKey, TQueryFnData, TError>;
  };
}

/** Reusable infinite query builder that tags `queryKey` with `PageData` types. */
export function infiniteQuerySpec<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  spec: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
): Omit<
  InfiniteQuerySpec<
    TQueryFnData,
    TError,
    TData,
    TaggedKey<TQueryKey, PageData<TQueryFnData, TPageParam>, TError>,
    TPageParam
  >,
  "queryKey"
> & {
  readonly queryKey: TaggedKey<TQueryKey, PageData<TQueryFnData, TPageParam>, TError>;
} {
  return spec as Omit<
    InfiniteQuerySpec<
      TQueryFnData,
      TError,
      TData,
      TaggedKey<TQueryKey, PageData<TQueryFnData, TPageParam>, TError>,
      TPageParam
    >,
    "queryKey"
  > & {
    readonly queryKey: TaggedKey<TQueryKey, PageData<TQueryFnData, TPageParam>, TError>;
  };
}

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
