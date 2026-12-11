// Pure entry reducers and watcher snapshot derivations.
import { isEntryStale } from "./policy";
import { keepEqual } from "./structural";
import type {
  InfiniteSnapshot,
  MutationCacheSnapshot,
  MutationEntryState,
  MutationSnapshot,
  PageData,
  QueryEntryState,
  QueryKey,
  QueryLike,
  QueryMeta,
  QueryRefetchOptions,
  QuerySnapshot,
  StaleWindow,
} from "./types";

/** Creates the initial state record for a cache entry. */
export function initialQueryState<TData = unknown, TError = Error>(
  seed?: {
    readonly data?: TData | undefined;
    readonly dataUpdatedAt?: number | undefined;
    readonly status?: "pending" | "success" | undefined;
  },
): QueryEntryState<TData, TError> {
  const hasSeedData = seed?.data !== undefined;
  return {
    data: hasSeedData ? seed!.data : undefined,
    dataUpdatedAt: hasSeedData ? (seed!.dataUpdatedAt ?? 0) : 0,
    dataUpdateCount: hasSeedData ? 1 : 0,
    error: null,
    errorUpdatedAt: 0,
    errorUpdateCount: 0,
    fetchFailureCount: 0,
    fetchFailureReason: null,
    fetchMeta: null,
    invalidated: false,
    isInvalidated: false,
    status: hasSeedData ? "success" : seed?.status ?? "pending",
    fetchPhase: "idle",
    fetchStatus: "idle",
  };
}

export type QueryAction<TData = unknown, TError = Error> =
  | { readonly type: "fetch"; readonly meta?: QueryMeta | null }
  | { readonly type: "pause" }
  | { readonly type: "continue" }
  | { readonly type: "fail"; readonly error: TError }
  | {
      readonly type: "success";
      readonly data: TData;
      readonly updatedAt: number;
      readonly structuralSharing: boolean | ((oldData: unknown, newData: unknown) => unknown);
    }
  | { readonly type: "error"; readonly error: TError; readonly updatedAt: number }
  | { readonly type: "cancel"; readonly revert?: QueryEntryState<TData, TError> }
  | { readonly type: "invalidate" }
  | { readonly type: "reset" }
  | {
      readonly type: "setData";
      readonly data: TData;
      readonly updatedAt: number;
      readonly structuralSharing: boolean | ((oldData: unknown, newData: unknown) => unknown);
    };

function applyStructuralSharing<TData>(
  prevData: TData | undefined,
  nextData: TData,
  sharing: boolean | ((oldData: unknown, newData: unknown) => unknown),
): TData {
  if (typeof sharing === "function") return sharing(prevData, nextData) as TData;
  return sharing ? keepEqual(prevData, nextData) : nextData;
}

/** Pure state transition function for a `QueryEntry`. */
export function reduceQueryState<TData, TError>(
  state: QueryEntryState<TData, TError>,
  action: QueryAction<TData, TError>,
): QueryEntryState<TData, TError> {
  switch (action.type) {
    case "fetch":
      return {
        ...state,
        fetchPhase: "fetching",
        fetchStatus: "fetching",
        fetchMeta: action.meta ?? null,
        fetchFailureCount: 0,
        fetchFailureReason: null,
      };
    case "pause":
      return state.fetchPhase === "fetching"
        ? { ...state, fetchPhase: "paused", fetchStatus: "paused" }
        : state;
    case "continue":
      return state.fetchPhase === "paused"
        ? { ...state, fetchPhase: "fetching", fetchStatus: "fetching" }
        : state;
    case "fail":
      return {
        ...state,
        fetchFailureCount: state.fetchFailureCount + 1,
        fetchFailureReason: action.error,
      };
    case "success": {
      const nextData = applyStructuralSharing(state.data, action.data, action.structuralSharing);
      return {
        ...state,
        data: nextData === undefined ? state.data : nextData,
        dataUpdatedAt: action.updatedAt,
        dataUpdateCount: state.dataUpdateCount + 1,
        error: null,
        fetchFailureCount: 0,
        fetchFailureReason: null,
        invalidated: false,
        isInvalidated: false,
        status: "success",
        fetchPhase: "idle",
        fetchStatus: "idle",
      };
    }
    case "error":
      return {
        ...state,
        error: action.error,
        errorUpdatedAt: action.updatedAt,
        errorUpdateCount: state.errorUpdateCount + 1,
        fetchFailureCount: state.fetchFailureCount + 1,
        fetchFailureReason: action.error,
        status: "error",
        fetchPhase: "idle",
        fetchStatus: "idle",
      };
    case "cancel":
      return action.revert ?? { ...state, fetchPhase: "idle", fetchStatus: "idle" };
    case "invalidate":
      return { ...state, invalidated: true, isInvalidated: true };
    case "reset":
      return initialQueryState<TData, TError>();
    case "setData": {
      const nextData = applyStructuralSharing(state.data, action.data, action.structuralSharing);
      return {
        ...state,
        data: nextData,
        dataUpdatedAt: action.updatedAt,
        dataUpdateCount: state.dataUpdateCount + 1,
        error: null,
        invalidated: false,
        isInvalidated: false,
        status: "success",
      };
    }
  }
}

export interface DeriveSnapshotInput<TQueryFnData, TData, TError, TQueryKey extends QueryKey = QueryKey> {
  readonly state: QueryEntryState<TQueryFnData, TError>;
  readonly selectedData: TData | undefined;
  readonly isPlaceholder: boolean;
  readonly isFetchedAfterMount: boolean;
  readonly isEnabled?: boolean | undefined;
  readonly selectError?: TError | null | undefined;
  readonly staleTime: StaleWindow<TQueryFnData, TError, TQueryKey> | undefined;
  readonly query?: QueryLike<TQueryFnData, TError, TQueryKey> | undefined;
  readonly now: number;
  readonly refetch: (options?: QueryRefetchOptions) => Promise<QuerySnapshot<TData, TError>>;
  readonly promise: Promise<TData>;
}

/** Builds a discriminated `QuerySnapshot` from raw entry state and selected data. */
export function deriveQuerySnapshot<TQueryFnData, TData, TError, TQueryKey extends QueryKey = QueryKey>(
  input: DeriveSnapshotInput<TQueryFnData, TData, TError, TQueryKey>,
): QuerySnapshot<TData, TError> {
  const {
    state,
    selectedData,
    isPlaceholder,
    isFetchedAfterMount,
    isEnabled = true,
    selectError = null,
    staleTime,
    query,
    now,
    refetch,
    promise,
  } = input;

  const isFetching = state.fetchPhase === "fetching";
  const isPaused = state.fetchPhase === "paused";
  const isStale = isPlaceholder || isEntryStale(state, staleTime, now, query);
  const isFetched = state.dataUpdateCount > 0 || state.errorUpdateCount > 0;
  const effectiveError = selectError ?? (state.status === "error" ? state.error : null);
  const effectiveData = selectError !== null ? undefined : selectedData;
  const hasData = effectiveData !== undefined;

  const isPlaceholderActive = isPlaceholder && hasData;
  const isError = !isPlaceholderActive && effectiveError !== null;
  const isSuccess = isPlaceholderActive || (!isError && state.status === "success" && hasData);
  const isPending = !isError && !isSuccess;
  const isLoading = isPending && isFetching;

  return {
    status: isSuccess ? "success" : isError ? "error" : "pending",
    data: effectiveData,
    error: isError ? effectiveError : null,
    dataUpdatedAt: state.dataUpdatedAt,
    errorUpdatedAt: state.errorUpdatedAt,
    failureCount: state.fetchFailureCount,
    failureReason: state.fetchFailureReason,
    errorUpdateCount: state.errorUpdateCount,
    fetchPhase: state.fetchPhase,
    fetchStatus: state.fetchPhase,
    isEnabled,
    isPending,
    isLoading,
    isInitialLoading: isLoading,
    isError,
    isLoadingError: isError && !hasData,
    isRefetchError: isError && hasData,
    isSuccess,
    isFetching,
    isPaused,
    isPlaceholderData: isPlaceholderActive,
    isRefetching: isFetching && !isPending,
    isStale,
    isFetched,
    isFetchedAfterMount,
    refetch,
    promise,
  } as QuerySnapshot<TData, TError>;
}

/** Derives an `InfiniteSnapshot` from a base snapshot plus pagination flags. */
export function deriveInfiniteSnapshot<
  TPage,
  TParam,
  TError,
  TData = PageData<TPage, TParam>,
>(
  base: QuerySnapshot<TData, TError>,
  pagination: {
    readonly hasNextPage: boolean;
    readonly hasPreviousPage: boolean;
    readonly isFetchingNextPage: boolean;
    readonly isFetchingPreviousPage: boolean;
    readonly isFetchNextPageError: boolean;
    readonly isFetchPreviousPageError: boolean;
    readonly fetchNextPage: (options?: QueryRefetchOptions) => Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
    readonly fetchPreviousPage: (options?: QueryRefetchOptions) => Promise<InfiniteSnapshot<TPage, TParam, TError, TData>>;
  },
): InfiniteSnapshot<TPage, TParam, TError, TData> {
  return { ...base, ...pagination };
}

/** Creates initial state for a `Mutation`. */
export function initialMutationState<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
>(): MutationEntryState<TData, TError, TVariables, TContext> {
  return {
    context: undefined,
    data: undefined,
    error: null,
    failureCount: 0,
    failureReason: null,
    isPaused: false,
    status: "idle",
    variables: undefined,
    submittedAt: 0,
  };
}

export type MutationAction<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> =
  | { readonly type: "pending"; readonly variables: TVariables; readonly context: TContext | undefined; readonly submittedAt: number }
  | { readonly type: "context"; readonly context: TContext | undefined }
  | { readonly type: "fail"; readonly error: TError }
  | { readonly type: "pause" }
  | { readonly type: "continue" }
  | { readonly type: "success"; readonly data: TData }
  | { readonly type: "error"; readonly error: TError };

/** Pure state transition function for a `MutationEntry`. */
export function reduceMutationState<TData, TError, TVariables, TContext>(
  state: MutationEntryState<TData, TError, TVariables, TContext>,
  action: MutationAction<TData, TError, TVariables, TContext>,
): MutationEntryState<TData, TError, TVariables, TContext> {
  switch (action.type) {
    case "pending":
      return {
        ...state,
        context: action.context,
        data: undefined,
        error: null,
        failureCount: 0,
        failureReason: null,
        isPaused: false,
        status: "pending",
        variables: action.variables,
        submittedAt: action.submittedAt,
      };
    case "context":
      return { ...state, context: action.context };
    case "fail":
      return state.status === "pending"
        ? { ...state, failureCount: state.failureCount + 1, failureReason: action.error }
        : state;
    case "pause":
      return state.status === "pending" ? { ...state, isPaused: true } : state;
    case "continue":
      return state.status === "pending" ? { ...state, isPaused: false } : state;
    case "success":
      return {
        ...state,
        data: action.data,
        error: null,
        failureCount: 0,
        failureReason: null,
        isPaused: false,
        status: "success",
      };
    case "error":
      return {
        ...state,
        data: undefined,
        error: action.error,
        failureCount: state.failureCount + 1,
        failureReason: action.error,
        isPaused: false,
        status: "error",
      };
  }
}

/** Derives the public cache-facing mutation snapshot, without observer commands. */
export function deriveMutationCacheSnapshot<TData, TError, TVariables, TContext>(
  state: MutationEntryState<TData, TError, TVariables, TContext>,
): MutationCacheSnapshot<TData, TError, TVariables, TContext> {
  const { status } = state;
  const isIdle = status === "idle";
  const isPending = status === "pending";
  const isError = status === "error";
  const isSuccess = status === "success";
  return {
    status,
    data: isSuccess ? state.data : undefined,
    error: isError ? state.error : null,
    variables: state.variables,
    context: state.context,
    failureCount: state.failureCount,
    failureReason: state.failureReason,
    isPaused: state.isPaused,
    submittedAt: state.submittedAt,
    isIdle,
    isPending,
    isError,
    isSuccess,
  } as MutationCacheSnapshot<TData, TError, TVariables, TContext>;
}

/** Derives a public discriminated `MutationSnapshot`. */
export function deriveMutationSnapshot<TData, TError, TVariables, TContext>(
  state: MutationEntryState<TData, TError, TVariables, TContext>,
  commands: Pick<MutationSnapshot<TData, TError, TVariables, TContext>, "reset" | "mutate" | "mutateAsync">,
): MutationSnapshot<TData, TError, TVariables, TContext> {
  return {
    ...deriveMutationCacheSnapshot(state),
    ...commands,
  } as MutationSnapshot<TData, TError, TVariables, TContext>;
}
