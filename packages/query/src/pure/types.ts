// Shared type contracts, discriminated result unions, and option builders.
// @experimental

export const DATA_TAG: unique symbol = Symbol("bevelo.query.data");
export const ERROR_TAG: unique symbol = Symbol("bevelo.query.error");

/** Query key tuple stored by the cache. */
export type QueryKey = readonly unknown[];

/** Key carrying phantom data and error types for typed cache reads. */
export type TaggedKey<
  TKey extends QueryKey,
  TData,
  TError = Error,
> = TKey & {
  readonly [DATA_TAG]?: TData;
  readonly [ERROR_TAG]?: TError;
};

/** Branded query key type carrying data and error type metadata. */
export type DataTag<
  TType extends QueryKey,
  TValue,
  TError = Error,
> = TaggedKey<TType, TValue, TError>;

/** Infers the resolved data type attached to a tagged query key. */
export type DataOfKey<TKey, TFallback = unknown> = TKey extends {
  readonly [DATA_TAG]?: infer TData;
}
  ? TData
  : TFallback;

/** Infers the error type attached to a tagged query key. */
export type ErrorOfKey<TKey, TFallback = Error> = TKey extends {
  readonly [ERROR_TAG]?: infer TError;
}
  ? TError
  : TFallback;

/** Marker value passed instead of `queryFn` to pause a query cleanly. */
export const skipToken: unique symbol = Symbol("bevelo.query.skip");
export type SkipToken = typeof skipToken;

/** Placeholder helper that keeps the previous query data while keys change. */
export function keepPrevious<TData>(previousData: TData | undefined): TData | undefined {
  return previousData;
}

/** Placeholder function retaining previous data across query key transitions. */
export function keepPreviousData<TData>(previousData: TData | undefined): TData | undefined {
  return previousData;
}

export type QueryStatus = "pending" | "error" | "success";
export type FetchPhase = "idle" | "fetching" | "paused";
export type FetchStatus = FetchPhase;
export type NetworkPolicy = "online" | "always" | "offline-first";
export type MutationStatus = "idle" | "pending" | "error" | "success";
export type FetchDirection = "forward" | "backward";

export type QueryMeta = Readonly<Record<string, unknown>>;
export type MutationMeta = Readonly<Record<string, unknown>>;

/** Structural query entry surface passed to option callbacks and predicates. */
export interface QueryLike<
  TQueryFnData = unknown,
  TError = Error,
  TQueryKey extends QueryKey = QueryKey,
> {
  readonly queryKey: TQueryKey;
  readonly queryHash: string;
  readonly state: QueryEntryState<TQueryFnData, TError>;
  readonly meta: QueryMeta | undefined;
  readonly options: unknown;
  isStale(): boolean;
  isStaleByTime(staleTime?: number): boolean;
}

/** Structural client interface exposed inside query function contexts. */
export interface QueryClientLike {
  getQueryData<TKey extends QueryKey = QueryKey, TData = DataOfKey<TKey>>(queryKey: TKey): TData | undefined;
  setQueryData<TKey extends QueryKey = QueryKey, TData = DataOfKey<TKey>>(
    queryKey: TKey,
    updater: TData | undefined | ((prev: TData | undefined) => TData | undefined),
    options?: SetDataOptions,
  ): TData | undefined;
  getQueryState<TData = unknown, TError = Error>(queryKey: QueryKey): QueryEntryState<TData, TError> | undefined;
  invalidateQueries(filters?: InvalidateQueryFilters, options?: InvalidateOptions): Promise<void>;
  refetchQueries(filters?: RefetchQueryFilters, options?: RefetchOptions): Promise<void>;
  cancelQueries(filters?: QueryFilter, options?: CancelOptions): Promise<void>;
  removeQueries(filters?: QueryFilter): void;
  resetQueries(filters?: ResetQueryFilters, options?: ResetOptions): Promise<void>;
  isFetching(filters?: QueryFilter): number;
  isMutating(filters?: MutationFilter): number;
  clear(): void;
}

export interface QueryFnContext<TQueryKey extends QueryKey = QueryKey> {
  readonly queryKey: TQueryKey;
  readonly signal: AbortSignal;
  readonly meta: QueryMeta | undefined;
  readonly client: QueryClientLike;
  /** Optional progressive commit hook used by streaming query functions. */
  readonly commitChunk?: ((data: unknown) => void) | undefined;
}

/** Fetch context for one page of an infinite query. */
export interface InfiniteQueryFnContext<
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> extends QueryFnContext<TQueryKey> {
  readonly pageParam: TPageParam;
  readonly direction: FetchDirection | undefined;
}

export type BivariantFn<TArgs extends readonly unknown[], TReturn> = {
  bivariance(...args: TArgs): TReturn;
}["bivariance"];

/** Prevents a placeholder callback from being inferred as query data. */
export type NonFunctionGuard<T> = T extends Function ? never : T;

export type QueryFn<
  TData = unknown,
  TQueryKey extends QueryKey = QueryKey,
> = BivariantFn<[context: QueryFnContext<TQueryKey>], TData | Promise<TData>>;

export type InfiniteQueryFn<
  TData = unknown,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> = BivariantFn<[context: InfiniteQueryFnContext<TQueryKey, TPageParam>], TData | Promise<TData>>;

export type RetryPolicy<TError = Error> =
  | boolean
  | number
  | BivariantFn<[failureCount: number, error: TError], boolean>;

export type RetryDelay<TError = Error> =
  | number
  | BivariantFn<[failureCount: number, error: TError], number>;

export type StaleWindow<
  TData = unknown,
  TError = Error,
  TQueryKey extends QueryKey = QueryKey,
> =
  | number
  | "static"
  | BivariantFn<[query: QueryLike<TData, TError, TQueryKey>], number | "static">;

export interface QueryEntryState<TData = unknown, TError = Error> {
  readonly data: TData | undefined;
  readonly dataUpdatedAt: number;
  readonly dataUpdateCount: number;
  readonly error: TError | null;
  readonly errorUpdatedAt: number;
  readonly errorUpdateCount: number;
  readonly fetchFailureCount: number;
  readonly fetchFailureReason: TError | null;
  readonly fetchMeta: QueryMeta | null;
  readonly invalidated: boolean;
  readonly isInvalidated: boolean;
  readonly status: QueryStatus;
  readonly fetchPhase: FetchPhase;
  readonly fetchStatus: FetchStatus;
}

export type QueryState<TData = unknown, TError = Error> = QueryEntryState<TData, TError>;

export interface PageData<TPage = unknown, TParam = unknown> {
  readonly pages: readonly TPage[];
  readonly pageParams: readonly TParam[];
}

export type InfiniteData<TData = unknown, TPageParam = unknown> = PageData<TData, TPageParam>;

export interface QueryRefetchOptions {
  readonly cancelRefetch?: boolean | undefined;
  readonly throwOnError?: boolean | undefined;
  readonly meta?: { readonly fetchMore?: { readonly direction: "forward" | "backward" } } | undefined;
}

export type RefetchOptions = QueryRefetchOptions;

export interface CancelOptions {
  readonly revert?: boolean | undefined;
  readonly silent?: boolean | undefined;
}

export interface SetDataOptions {
  readonly updatedAt?: number | undefined;
}

export interface InvalidateOptions extends QueryRefetchOptions {}
export interface ResetOptions extends QueryRefetchOptions {}

interface SnapshotBase<TData, TError> {
  readonly dataUpdatedAt: number;
  readonly errorUpdatedAt: number;
  readonly failureCount: number;
  readonly failureReason: TError | null;
  readonly errorUpdateCount: number;
  readonly fetchPhase: FetchPhase;
  readonly fetchStatus: FetchStatus;
  readonly isEnabled: boolean;
  readonly isFetched: boolean;
  readonly isFetchedAfterMount: boolean;
  readonly isFetching: boolean;
  readonly isLoading: boolean;
  readonly isInitialLoading: boolean;
  readonly isPaused: boolean;
  readonly isPlaceholderData: boolean;
  readonly isRefetching: boolean;
  readonly isStale: boolean;
  readonly refetch: (options?: QueryRefetchOptions) => Promise<QuerySnapshot<TData, TError>>;
  readonly promise: Promise<TData>;
}

export interface PendingQuerySnapshot<TData, TError> extends SnapshotBase<TData, TError> {
  readonly status: "pending";
  readonly data: undefined;
  readonly error: null;
  readonly isPending: true;
  readonly isError: false;
  readonly isLoadingError: false;
  readonly isRefetchError: false;
  readonly isSuccess: false;
}

export interface LoadingErrorQuerySnapshot<TData, TError> extends SnapshotBase<TData, TError> {
  readonly status: "error";
  readonly data: undefined;
  readonly error: TError;
  readonly isPending: false;
  readonly isError: true;
  readonly isLoadingError: true;
  readonly isRefetchError: false;
  readonly isSuccess: false;
}

export interface RefetchErrorQuerySnapshot<TData, TError> extends SnapshotBase<TData, TError> {
  readonly status: "error";
  readonly data: TData;
  readonly error: TError;
  readonly isPending: false;
  readonly isError: true;
  readonly isLoadingError: false;
  readonly isRefetchError: true;
  readonly isSuccess: false;
}

export interface SuccessQuerySnapshot<TData, TError> extends SnapshotBase<TData, TError> {
  readonly status: "success";
  readonly data: TData;
  readonly error: null;
  readonly isPending: false;
  readonly isError: false;
  readonly isLoadingError: false;
  readonly isRefetchError: false;
  readonly isSuccess: true;
}

export interface PlaceholderQuerySnapshot<TData, TError> extends SnapshotBase<TData, TError> {
  readonly status: "success";
  readonly data: TData;
  readonly error: null;
  readonly isPending: false;
  readonly isError: false;
  readonly isLoadingError: false;
  readonly isRefetchError: false;
  readonly isSuccess: true;
  readonly isPlaceholderData: true;
}

/** Discriminated snapshot returned by a query watcher. */
export type QuerySnapshot<TData = unknown, TError = Error> =
  | PendingQuerySnapshot<TData, TError>
  | LoadingErrorQuerySnapshot<TData, TError>
  | RefetchErrorQuerySnapshot<TData, TError>
  | SuccessQuerySnapshot<TData, TError>
  | PlaceholderQuerySnapshot<TData, TError>;

export type QueryObserverResult<TData = unknown, TError = Error> = QuerySnapshot<TData, TError>;

export type DefinedQuerySnapshot<TData = unknown, TError = Error> =
  | RefetchErrorQuerySnapshot<TData, TError>
  | SuccessQuerySnapshot<TData, TError>;

export interface InfiniteExtra<TPage, TParam, TError, TData = PageData<TPage, TParam>> {
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly isFetchingPreviousPage: boolean;
  readonly isFetchNextPageError: boolean;
  readonly isFetchPreviousPageError: boolean;
  readonly fetchNextPage: (options?: QueryRefetchOptions) => Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
  readonly fetchPreviousPage: (options?: QueryRefetchOptions) => Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
}

/** Discriminated snapshot returned by an infinite query watcher. */
export type InfiniteSnapshot<
  TPage = unknown,
  TParam = unknown,
  TError = Error,
  TData = PageData<TPage, TParam>,
> = QuerySnapshot<TData, TError> &
  InfiniteExtra<TPage, TParam, TError, TData>;

export type InfiniteQueryObserverResult<
  TData = PageData<unknown, unknown>,
  TError = Error,
> = TData extends PageData<infer TPage, infer TParam>
  ? InfiniteSnapshot<TPage, TParam, TError, TData>
  : InfiniteSnapshot<unknown, unknown, TError, TData>;

export interface MutationEntryState<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> {
  readonly context: TContext | undefined;
  readonly data: TData | undefined;
  readonly error: TError | null;
  readonly failureCount: number;
  readonly failureReason: TError | null;
  readonly isPaused: boolean;
  readonly status: MutationStatus;
  readonly variables: TVariables | undefined;
  readonly submittedAt: number;
}

export interface MutateCallOptions<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> {
  readonly onSuccess?: (data: TData, variables: TVariables, context: TContext) => Promise<unknown> | void;
  readonly onError?: (error: TError, variables: TVariables, context: TContext | undefined) => Promise<unknown> | void;
  readonly onSettled?: (
    data: TData | undefined,
    error: TError | null,
    variables: TVariables,
    context: TContext | undefined,
  ) => Promise<unknown> | void;
}

export type MutateOptions<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> = MutateCallOptions<TData, TError, TVariables, TContext>;

export type MutateFunction<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> = undefined extends TVariables
  ? (variables?: TVariables, options?: MutateCallOptions<TData, TError, TVariables, TContext>) => void
  : (variables: TVariables, options?: MutateCallOptions<TData, TError, TVariables, TContext>) => void;

export type MutateAsyncFunction<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> = undefined extends TVariables
  ? (variables?: TVariables, options?: MutateCallOptions<TData, TError, TVariables, TContext>) => Promise<TData>
  : (variables: TVariables, options?: MutateCallOptions<TData, TError, TVariables, TContext>) => Promise<TData>;

interface MutationStateBase<TError, TVariables, TContext> {
  readonly variables: TVariables | undefined;
  readonly context: TContext | undefined;
  readonly failureCount: number;
  readonly failureReason: TError | null;
  readonly isPaused: boolean;
  readonly submittedAt: number;
}

/** Snapshot of a mutation as stored in the cache, without observer commands. */
export type MutationCacheSnapshot<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> = MutationStateBase<TError, TVariables, TContext> &
  (
    | {
        readonly status: "idle";
        readonly data: undefined;
        readonly error: null;
        readonly isIdle: true;
        readonly isPending: false;
        readonly isError: false;
        readonly isSuccess: false;
      }
    | {
        readonly status: "pending";
        readonly data: undefined;
        readonly error: null;
        readonly isIdle: false;
        readonly isPending: true;
        readonly isError: false;
        readonly isSuccess: false;
        readonly variables: TVariables;
      }
    | {
        readonly status: "error";
        readonly data: undefined;
        readonly error: TError;
        readonly isIdle: false;
        readonly isPending: false;
        readonly isError: true;
        readonly isSuccess: false;
        readonly variables: TVariables;
      }
    | {
        readonly status: "success";
        readonly data: TData;
        readonly error: null;
        readonly isIdle: false;
        readonly isPending: false;
        readonly isError: false;
        readonly isSuccess: true;
        readonly variables: TVariables;
      }
  );

interface MutationSnapshotCommands<TData, TError, TVariables, TContext> {
  readonly reset: () => void;
  readonly mutate: MutateFunction<TData, TError, TVariables, TContext>;
  readonly mutateAsync: MutateAsyncFunction<TData, TError, TVariables, TContext>;
}

/** Snapshot returned by a mutation observer, including commands bound to that observer. */
export type MutationSnapshot<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> = MutationCacheSnapshot<TData, TError, TVariables, TContext> & MutationSnapshotCommands<TData, TError, TVariables, TContext>;

export type MutationObserverResult<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> = MutationSnapshot<TData, TError, TVariables, TContext>;

export type QueryTypeFilter = "all" | "active" | "inactive";

export interface QueryFilterRecord {
  readonly queryKey: QueryKey;
  readonly queryHash: string;
  readonly state: QueryEntryState<unknown, unknown>;
  readonly staleTime: StaleWindow<unknown, unknown> | undefined;
  readonly observerCount: number;
  readonly meta?: QueryMeta | undefined;
  readonly options?: unknown;
  isStale?: () => boolean;
}

export interface QueryFilter {
  readonly queryKey?: QueryKey | undefined;
  readonly exact?: boolean | undefined;
  readonly type?: QueryTypeFilter | undefined;
  readonly stale?: boolean | undefined;
  readonly fetchPhase?: FetchPhase | undefined;
  readonly fetchStatus?: FetchStatus | undefined;
  readonly predicate?: ((record: QueryFilterRecord) => boolean) | undefined;
}

export type QueryFilters = QueryFilter;

export interface InvalidateQueryFilters extends QueryFilter {
  readonly refetchType?: "active" | "inactive" | "all" | "none" | undefined;
}

export interface RefetchQueryFilters extends QueryFilter {}
export interface ResetQueryFilters extends QueryFilter {}

export interface MutationFilterRecord {
  readonly mutationKey: QueryKey | undefined;
  readonly mutationHash?: string | undefined;
  readonly state: MutationEntryState<unknown, unknown, unknown, unknown>;
  readonly meta?: MutationMeta | undefined;
  readonly options?: unknown;
}

export interface MutationFilter {
  readonly mutationKey?: QueryKey | undefined;
  readonly exact?: boolean | undefined;
  readonly status?: MutationStatus | undefined;
  readonly predicate?: ((record: MutationFilterRecord) => boolean) | undefined;
}

export type MutationFilters = MutationFilter;

export type RefetchTrigger<
  TQueryFnData = unknown,
  TError = Error,
  TQueryKey extends QueryKey = QueryKey,
> =
  | boolean
  | "always"
  | BivariantFn<[query: QueryLike<TQueryFnData, TError, TQueryKey>], boolean | "always">;

export type RefetchIntervalValue<
  TData = unknown,
  TError = Error,
  TQueryKey extends QueryKey = QueryKey,
> =
  | number
  | false
  | BivariantFn<[query: QueryLike<TData, TError, TQueryKey>], number | false | undefined>;

export type PlaceholderDataFn<
  TQueryFnData = unknown,
  TError = Error,
  TQueryKey extends QueryKey = QueryKey,
> = BivariantFn<
  [
    previousValue: NonFunctionGuard<TQueryFnData> | undefined,
    previousQuery: QueryLike<TQueryFnData, TError, TQueryKey> | undefined,
  ],
  NonFunctionGuard<TQueryFnData> | undefined
>;

export type PlaceholderDataValue<
  TQueryFnData = unknown,
  TError = Error,
  TQueryKey extends QueryKey = QueryKey,
> = NonFunctionGuard<TQueryFnData> | PlaceholderDataFn<TQueryFnData, TError, TQueryKey>;

export type ChangePropList<TData, TError> =
  | readonly (keyof QuerySnapshot<TData, TError>)[]
  | "all"
  | BivariantFn<[], readonly (keyof QuerySnapshot<TData, TError>)[] | "all">;

/**
 * Context handed to a custom `QueryBehavior` fetch. Mirrors the subset of
 * TanStack Query's fetch context that Bevelo can supply.
 */
export interface QueryBehaviorContext<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = never,
> {
  readonly fetchFn: () => TQueryFnData | Promise<TQueryFnData>;
  readonly queryKey: TQueryKey;
  readonly state: QueryEntryState<TQueryFnData, TError>;
  readonly query: QueryLike<TQueryFnData, TError, TQueryKey>;
  readonly client: QueryClientLike;
  readonly signal: AbortSignal;
  readonly meta: QueryMeta | undefined;
  readonly options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>;
  readonly pageParam?: TPageParam | undefined;
  readonly direction?: FetchDirection | undefined;
  readonly setData: (data: TQueryFnData) => void;
}

/** Custom query fetch behavior accepted for TanStack Query compatibility. */
export interface QueryBehavior {
  onFetch(context: QueryBehaviorContext): unknown;
}

/**
 * Persister function accepted for TanStack Query compatibility. Bevelo's
 * persistence package uses its own `Persister` object instead.
 */
export type QueryPersister<
  TQueryFnData = unknown,
  TQueryKey extends QueryKey = QueryKey,
  TError = Error,
> = BivariantFn<
  [
    queryFn: QueryFn<TQueryFnData, TQueryKey>,
    context: QueryFnContext<TQueryKey>,
    query: QueryLike<TQueryFnData, TError, TQueryKey>,
  ],
  TQueryFnData | Promise<TQueryFnData>
>;

/** Infinite-query persister shape: persists raw page data, not `PageData`. */
export type InfiniteQueryPersister<
  TQueryFnData = unknown,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
  TError = Error,
> = BivariantFn<
  [
    queryFn: InfiniteQueryFn<TQueryFnData, TQueryKey, TPageParam>,
    context: InfiniteQueryFnContext<TQueryKey, TPageParam>,
    query: QueryLike<PageData<TQueryFnData, TPageParam>, TError, TQueryKey>,
  ],
  TQueryFnData | Promise<TQueryFnData>
>;

export interface QuerySpec<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> {
  readonly queryKey: TQueryKey;
  readonly queryFn?: QueryFn<TQueryFnData, TQueryKey> | SkipToken | undefined;
  readonly queryKeyHashFn?: BivariantFn<[queryKey: TQueryKey], string> | undefined;
  /**
   * Custom cache hash for this entry. Honored by query watchers (including
   * `QueryObserver` and `InfiniteQueryObserver`); `QueryClient.fetchQuery`
   * and cache-only helpers still derive the hash from `queryKeyHashFn` and
   * `queryKey`.
   */
  readonly queryHash?: string | undefined;
  /**
   * Custom fetch behavior accepted for TanStack Query compatibility.
   * Infinite pagination uses the entry-owned fetch strategy instead.
   */
  readonly behavior?: QueryBehavior | undefined;
  /**
   * Persister function accepted for TanStack Query compatibility. Accepted by
   * the option type but not consumed; use the `@bevelo/query/persist` layer
   * for cache persistence.
   */
  readonly persister?: QueryPersister<TQueryFnData, TQueryKey, TError> | undefined;
  /**
   * TanStack Query compatibility marker. Accepted but not used to skip
   * re-defaulting because `QueryClient.defaultQueryOptions` always merges.
   */
  readonly _defaulted?: boolean | undefined;
  /**
   * TanStack Query compatibility option. Accepted but not consumed; callers
   * compute optimistic results through `getOptimisticResult`.
   */
  readonly _optimisticResults?: "optimistic" | "isRestoring" | undefined;
  /**
   * TanStack Query compatibility flag for render-time prefetch thenables.
   * Accepted but not implemented; snapshots always expose a `promise`.
   */
  readonly experimental_prefetchInRender?: boolean | undefined;
  readonly staleTime?: StaleWindow<TQueryFnData, TError, TQueryKey> | undefined;
  readonly gcTime?: number | undefined;
  readonly retry?: RetryPolicy<TError> | undefined;
  readonly retryDelay?: RetryDelay<TError> | undefined;
  readonly retryOnMount?: boolean | undefined;
  readonly networkMode?: NetworkPolicy | undefined;
  readonly structuralSharing?: boolean | ((oldData: unknown, newData: unknown) => unknown) | undefined;
  readonly meta?: QueryMeta | undefined;
  readonly initialData?: TQueryFnData | BivariantFn<[], TQueryFnData | undefined> | undefined;
  readonly initialDataUpdatedAt?: number | (() => number | undefined) | undefined;
  readonly select?: BivariantFn<[data: TQueryFnData], TData> | undefined;
  readonly placeholderData?: PlaceholderDataValue<TQueryFnData, TError, TQueryKey> | undefined;
  readonly enabled?: boolean | BivariantFn<[query: QueryLike<TQueryFnData, TError, TQueryKey>], boolean> | undefined;
  readonly refetchOnMount?: RefetchTrigger<TQueryFnData, TError, TQueryKey> | undefined;
  readonly refetchOnFocus?: RefetchTrigger<TQueryFnData, TError, TQueryKey> | undefined;
  readonly refetchOnWindowFocus?: RefetchTrigger<TQueryFnData, TError, TQueryKey> | undefined;
  readonly refetchOnReconnect?: RefetchTrigger<TQueryFnData, TError, TQueryKey> | undefined;
  readonly refetchInterval?: RefetchIntervalValue<TQueryFnData, TError, TQueryKey> | undefined;
  readonly refetchIntervalInBackground?: boolean | undefined;
  readonly throwOnError?: boolean | BivariantFn<[error: TError, query: QueryLike<TQueryFnData, TError, TQueryKey>], boolean> | undefined;
  /**
   * Suspense mode. When `true`, implies `throwOnError: true` (unless
   * explicitly set) and suppresses optional refetches while an error result
   * is being thrown to the nearest boundary.
   */
  readonly suspense?: boolean | undefined;
  readonly trackedProps?: ChangePropList<TData, TError> | undefined;
  readonly notifyOnChangeProps?: ChangePropList<TData, TError> | undefined;
}

export type QueryObserverOptions<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = QuerySpec<TQueryFnData, TError, TData, TQueryKey>;

export interface InfiniteQuerySpec<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> extends Omit<
    QuerySpec<PageData<TQueryFnData, TPageParam>, TError, TData, TQueryKey>,
    "queryFn" | "initialData" | "placeholderData" | "persister" | "trackedProps" | "notifyOnChangeProps"
  > {
  readonly queryFn?: InfiniteQueryFn<TQueryFnData, TQueryKey, TPageParam> | SkipToken | undefined;
  readonly persister?: InfiniteQueryPersister<TQueryFnData, TQueryKey, TPageParam, TError> | undefined;
  readonly initialPageParam: TPageParam;
  readonly getNextPageParam: (
    lastPage: TQueryFnData,
    allPages: readonly TQueryFnData[],
    lastPageParam: TPageParam,
    allPageParams: readonly TPageParam[],
  ) => TPageParam | undefined | null;
  readonly getPreviousPageParam?: ((
    firstPage: TQueryFnData,
    allPages: readonly TQueryFnData[],
    firstPageParam: TPageParam,
    allPageParams: readonly TPageParam[],
  ) => TPageParam | undefined | null) | undefined;
  readonly maxPages?: number | undefined;
  readonly initialData?:
    | PageData<TQueryFnData, TPageParam>
    | (() => PageData<TQueryFnData, TPageParam> | undefined)
    | undefined;
  readonly placeholderData?: PlaceholderDataValue<PageData<TQueryFnData, TPageParam>, TError, TQueryKey> | undefined;
  readonly trackedProps?: ChangePropList<TData, TError> | undefined;
  readonly notifyOnChangeProps?: ChangePropList<TData, TError> | undefined;
}

export type InfiniteQueryObserverOptions<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> = InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>;

export interface FetchInfiniteQueryOptions<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> extends InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam> {
  readonly pages?: number | undefined;
}

export type PrefetchInfiniteQueryOptions<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> = FetchInfiniteQueryOptions<TQueryFnData, TError, TData, TQueryKey, TPageParam>;

export interface MutationSpec<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> {
  readonly mutationKey?: QueryKey | undefined;
  readonly mutationFn?: ((variables: TVariables) => Promise<TData>) | undefined;
  readonly retry?: RetryPolicy<TError> | undefined;
  readonly retryDelay?: RetryDelay<TError> | undefined;
  readonly networkMode?: NetworkPolicy | undefined;
  readonly gcTime?: number | undefined;
  readonly meta?: MutationMeta | undefined;
  readonly scope?: { readonly id: string } | undefined;
  readonly onMutate?: ((variables: TVariables) => Promise<TContext | undefined> | TContext | undefined) | undefined;
  readonly onSuccess?: ((data: TData, variables: TVariables, context: TContext) => Promise<unknown> | void) | undefined;
  readonly onError?: ((error: TError, variables: TVariables, context: TContext | undefined) => Promise<unknown> | void) | undefined;
  readonly onSettled?: ((
    data: TData | undefined,
    error: TError | null,
    variables: TVariables,
    context: TContext | undefined,
  ) => Promise<unknown> | void) | undefined;
  readonly throwOnError?: boolean | ((error: TError) => boolean) | undefined;
  /**
   * TanStack Query compatibility marker. Accepted but not used to skip
   * re-defaulting because `QueryClient.defaultMutationOptions` always merges.
   */
  readonly _defaulted?: boolean | undefined;
}

export type MutationObserverOptions<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> = MutationSpec<TData, TError, TVariables, TContext>;

export interface DefaultOptions<TError = Error> {
  readonly queries?: Partial<QuerySpec<unknown, TError, unknown, QueryKey>> | undefined;
  readonly mutations?: Partial<MutationSpec<unknown, TError, unknown, unknown>> | undefined;
}

export interface QueryCacheConfig {
  readonly onError?: ((error: Error, query: QueryLike<unknown, Error, QueryKey>) => void) | undefined;
  readonly onSuccess?: ((data: unknown, query: QueryLike<unknown, Error, QueryKey>) => void) | undefined;
  readonly onSettled?: ((data: unknown | undefined, error: Error | null, query: QueryLike<unknown, Error, QueryKey>) => void) | undefined;
}

export interface MutationCacheConfig {
  readonly onError?: ((error: unknown, variables: unknown, context: unknown, mutation: unknown) => Promise<unknown> | unknown) | undefined;
  readonly onSuccess?: ((data: unknown, variables: unknown, context: unknown, mutation: unknown) => Promise<unknown> | unknown) | undefined;
  readonly onMutate?: ((variables: unknown, mutation: unknown) => Promise<unknown> | unknown) | undefined;
  readonly onSettled?: ((data: unknown | undefined, error: unknown | null, variables: unknown, context: unknown, mutation: unknown) => Promise<unknown> | unknown) | undefined;
}

export interface DehydratedQuery {
  readonly queryHash: string;
  readonly queryKey: QueryKey;
  readonly state: QueryEntryState<unknown, unknown>;
  readonly promise?: Promise<unknown>;
  readonly meta?: QueryMeta;
}

export interface DehydratedMutation {
  readonly mutationKey?: QueryKey;
  readonly state: MutationEntryState<unknown, unknown, unknown, unknown>;
  readonly meta?: MutationMeta;
  readonly scope?: { readonly id: string };
}

export interface DehydratedCache {
  readonly queries: readonly DehydratedQuery[];
  readonly mutations: readonly DehydratedMutation[];
}

export type DehydratedState = DehydratedCache;

export interface DehydrateOptions {
  readonly shouldDehydrateQuery?: (record: {
    readonly queryKey: QueryKey;
    readonly queryHash: string;
    readonly state: QueryEntryState<unknown, unknown>;
    readonly meta?: QueryMeta | undefined;
  }) => boolean;
  readonly shouldDehydrateMutation?: (record: {
    readonly mutationKey: QueryKey | undefined;
    readonly state: MutationEntryState<unknown, unknown, unknown, unknown>;
    readonly meta?: MutationMeta | undefined;
  }) => boolean;
  readonly serializeData?: (data: unknown) => unknown;
}

export interface HydrateOptions {
  readonly deserializeData?: (data: unknown) => unknown;
  readonly defaultOptions?: DefaultOptions | undefined;
}
