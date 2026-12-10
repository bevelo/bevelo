// Internal conversion from an infinite public spec to the raw cached-query spec.
import type { InfiniteQuerySpec, PageData, QueryKey, QuerySpec } from "../../pure/types";
import type { FetchStrategy } from "../cache/query";

/**
 * Returns the raw query spec stored in the cache for an infinite query.
 *
 * The page-aware `queryFn` is deliberately not stored as an ordinary query
 * function. Pagination behavior owns page sequencing for every fetch path,
 * including invalidation and focus refetches that never pass through the
 * infinite observer.
 */
export function infiniteBaseQuerySpec<
  TQueryFnData,
  TError,
  TData,
  TQueryKey extends QueryKey,
  TPageParam,
>(
  spec: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
  behavior: FetchStrategy<PageData<TQueryFnData, TPageParam>, TError, TQueryKey>,
): QuerySpec<PageData<TQueryFnData, TPageParam>, TError, PageData<TQueryFnData, TPageParam>, TQueryKey> & {
  readonly fetchStrategy: FetchStrategy<PageData<TQueryFnData, TPageParam>, TError, TQueryKey>;
} {
  const {
    queryFn: _queryFn,
    behavior: _behavior,
    persister: _persister,
    select: _select,
    initialPageParam: _initialPageParam,
    getNextPageParam: _getNextPageParam,
    getPreviousPageParam: _getPreviousPageParam,
    maxPages: _maxPages,
    ...base
  } = spec;
  return { ...base, fetchStrategy: behavior };
}
