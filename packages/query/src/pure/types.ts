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

export type QueryStatus = "pending" | "error" | "success";
export type FetchPhase = "idle" | "fetching" | "paused";
export type NetworkPolicy = "online" | "always" | "offline-first";
export type MutationStatus = "idle" | "pending" | "error" | "success";
export type FetchDirection = "forward" | "backward";

export type QueryMeta = Readonly<Record<string, unknown>>;
export type MutationMeta = Readonly<Record<string, unknown>>;

export interface QueryFnContext<TQueryKey extends QueryKey = QueryKey> {
  readonly queryKey: TQueryKey;
  readonly signal: AbortSignal;
  readonly meta: QueryMeta | undefined;
  readonly direction: FetchDirection | undefined;
  /** Optional progressive commit hook used by streaming query functions. */
  readonly commitChunk?: ((data: unknown) => void) | undefined;
}

/** The context a paged query function receives: the base fetch context plus the requested page. */
export interface InfiniteQueryFnContext<
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> extends QueryFnContext<TQueryKey> {
  readonly pageParam: TPageParam;
}

export type QueryFn<
  TData = unknown,
  TQueryKey extends QueryKey = QueryKey,
> = (context: QueryFnContext<TQueryKey>) => TData | Promise<TData>;

export type InfiniteQueryFn<
  TData = unknown,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> = (context: InfiniteQueryFnContext<TQueryKey, TPageParam>) => TData | Promise<TData>;

export type RetryPolicy<TError = Error> =
  | boolean
  | number
  | ((failureCount: number, error: TError) => boolean);

export type RetryDelay<TError = Error> =
  | number
  | ((failureCount: number, error: TError) => number);

export type StaleWindow<TData = unknown, TError = Error> =
  | number
  | "static"
  | ((state: QueryEntryState<TData, TError>) => number | "static");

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
  readonly status: QueryStatus;
  readonly fetchPhase: FetchPhase;
}

export interface PageData<TPage = unknown, TParam = unknown> {
  readonly pages: readonly TPage[];
  readonly pageParams: readonly TParam[];
}

export interface QueryRefetchOptions {
  readonly cancelRefetch?: boolean | undefined;
  readonly throwOnError?: boolean | undefined;
}

interface SnapshotBase<TData, TError> {
  readonly dataUpdatedAt: number;
  readonly errorUpdatedAt: number;
  readonly failureCount: number;
  readonly failureReason: TError | null;
  readonly errorUpdateCount: number;
  readonly fetchPhase: FetchPhase;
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

export type DefinedQuerySnapshot<TData = unknown, TError = Error> =
  | RefetchErrorQuerySnapshot<TData, TError>
  | SuccessQuerySnapshot<TData, TError>;

export interface InfiniteExtra<TPage, TParam, TError> {
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly isFetchingPreviousPage: boolean;
  readonly isFetchNextPageError: boolean;
  readonly isFetchPreviousPageError: boolean;
  readonly fetchNextPage: (options?: QueryRefetchOptions) => Promise<InfiniteSnapshot<TPage, TParam, TError>>;
  readonly fetchPreviousPage: (options?: QueryRefetchOptions) => Promise<InfiniteSnapshot<TPage, TParam, TError>>;
}

/** Discriminated snapshot returned by an infinite query watcher. */
export type InfiniteSnapshot<TPage = unknown, TParam = unknown, TError = Error> =
  QuerySnapshot<PageData<TPage, TParam>, TError> &
    InfiniteExtra<TPage, TParam, TError>;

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

interface MutationSnapshotBase<TData, TError, TVariables, TContext> {
  readonly variables: TVariables | undefined;
  readonly context: TContext | undefined;
  readonly failureCount: number;
  readonly failureReason: TError | null;
  readonly isPaused: boolean;
  readonly submittedAt: number;
  readonly reset: () => void;
  readonly mutate: (
    variables: TVariables,
    options?: MutateCallOptions<TData, TError, TVariables, TContext>,
  ) => void;
  readonly mutateAsync: (
    variables: TVariables,
    options?: MutateCallOptions<TData, TError, TVariables, TContext>,
  ) => Promise<TData>;
}

export type MutationSnapshot<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> = MutationSnapshotBase<TData, TError, TVariables, TContext> &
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

export type QueryTypeFilter = "all" | "active" | "inactive";

export interface QueryFilterRecord {
  readonly queryKey: QueryKey;
  readonly queryHash: string;
  readonly state: QueryEntryState<unknown, unknown>;
  readonly staleTime: StaleWindow<unknown, unknown> | undefined;
  readonly observerCount: number;
}

export interface QueryFilter {
  readonly queryKey?: QueryKey | undefined;
  readonly exact?: boolean | undefined;
  readonly type?: QueryTypeFilter | undefined;
  readonly stale?: boolean | undefined;
  readonly fetchPhase?: FetchPhase | undefined;
  readonly predicate?: ((record: QueryFilterRecord) => boolean) | undefined;
}

export interface MutationFilterRecord {
  readonly mutationKey: QueryKey | undefined;
  readonly mutationHash?: string | undefined;
  readonly state: MutationEntryState<unknown, unknown, unknown, unknown>;
}

export interface MutationFilter {
  readonly mutationKey?: QueryKey | undefined;
  readonly exact?: boolean | undefined;
  readonly status?: MutationStatus | undefined;
  readonly predicate?: ((record: MutationFilterRecord) => boolean) | undefined;
}

export type RefetchTrigger = boolean | "always" | ((state: QueryEntryState<unknown, unknown>) => boolean | "always");

export type RefetchIntervalValue<TData = unknown, TError = Error> =
  | number
  | false
  | ((state: QueryEntryState<TData, TError>) => number | false);

export interface QuerySpec<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> {
  readonly queryKey: TQueryKey;
  readonly queryFn?: QueryFn<TQueryFnData, TQueryKey> | SkipToken | undefined;
  readonly staleTime?: StaleWindow<TQueryFnData, TError> | undefined;
  readonly gcTime?: number | undefined;
  readonly retry?: RetryPolicy<TError> | undefined;
  readonly retryDelay?: RetryDelay<TError> | undefined;
  readonly retryOnMount?: boolean | undefined;
  readonly networkMode?: NetworkPolicy | undefined;
  readonly structuralSharing?: boolean | undefined;
  readonly meta?: QueryMeta | undefined;
  readonly initialData?: TQueryFnData | (() => TQueryFnData | undefined) | undefined;
  readonly initialDataUpdatedAt?: number | (() => number | undefined) | undefined;
  readonly select?: ((data: TQueryFnData) => TData) | undefined;
  readonly placeholderData?: TData | ((previousData: TData | undefined) => TData | undefined) | undefined;
  readonly enabled?: boolean | ((state: QueryEntryState<TQueryFnData, TError>) => boolean) | undefined;
  readonly refetchOnMount?: RefetchTrigger | undefined;
  readonly refetchOnFocus?: RefetchTrigger | undefined;
  readonly refetchOnReconnect?: RefetchTrigger | undefined;
  readonly refetchInterval?: RefetchIntervalValue<TQueryFnData, TError> | undefined;
  readonly refetchIntervalInBackground?: boolean | undefined;
  readonly throwOnError?: boolean | ((error: TError, state: QueryEntryState<TQueryFnData, TError>) => boolean) | undefined;
  readonly trackedProps?: readonly (keyof QuerySnapshot<TData, TError>)[] | "all" | undefined;
}

export interface InfiniteQuerySpec<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> extends Omit<QuerySpec<PageData<TQueryFnData, TPageParam>, TError, TData, TQueryKey>, "queryFn" | "initialData"> {
  readonly queryFn?: InfiniteQueryFn<TQueryFnData, TQueryKey, TPageParam> | SkipToken | undefined;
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
}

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

export interface DehydrateOptions {
  readonly shouldDehydrateQuery?: (record: {
    readonly queryKey: QueryKey;
    readonly queryHash: string;
    readonly state: QueryEntryState<unknown, unknown>;
  }) => boolean;
  readonly shouldDehydrateMutation?: (record: {
    readonly mutationKey: QueryKey | undefined;
    readonly state: MutationEntryState<unknown, unknown, unknown, unknown>;
  }) => boolean;
  readonly serializeData?: (data: unknown) => unknown;
}

export interface HydrateOptions {
  readonly deserializeData?: (data: unknown) => unknown;
}
