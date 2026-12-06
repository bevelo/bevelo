// Pure entry reducers and watcher snapshot derivations.
import { isEntryStale } from "./policy";
import { keepEqual } from "./structural";
import type {
  InfiniteSnapshot,
  MutationEntryState,
  MutationSnapshot,
  PageData,
  QueryEntryState,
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
  const hasSeedData = seed !== undefined && seed.data !== undefined;
  return {
    data: hasSeedData ? seed.data : undefined,
    dataUpdatedAt: hasSeedData ? (seed.dataUpdatedAt ?? 0) : 0,
    dataUpdateCount: hasSeedData ? 1 : 0,
    error: null,
    errorUpdatedAt: 0,
    errorUpdateCount: 0,
    fetchFailureCount: 0,
    fetchFailureReason: null,
    fetchMeta: null,
    invalidated: false,
    status: hasSeedData ? "success" : (seed?.status ?? "pending"),
    fetchPhase: "idle",
  };
}

export type QueryAction<TData = unknown, TError = Error> =
  | { readonly type: "fetch"; readonly meta?: QueryMeta | null }
  | { readonly type: "pause" }
  | { readonly type: "continue" }
  | { readonly type: "fail"; readonly error: TError }
  | { readonly type: "success"; readonly data: TData; readonly updatedAt: number; readonly structuralSharing: boolean }
  | { readonly type: "error"; readonly error: TError; readonly updatedAt: number }
  | { readonly type: "cancel"; readonly revert?: QueryEntryState<TData, TError> }
  | { readonly type: "invalidate" }
  | { readonly type: "setData"; readonly data: TData; readonly updatedAt: number; readonly structuralSharing: boolean };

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
        fetchMeta: action.meta ?? null,
        fetchFailureCount: 0,
        fetchFailureReason: null,
      };
    case "pause":
      return state.fetchPhase === "fetching"
        ? { ...state, fetchPhase: "paused" }
        : state;
    case "continue":
      return state.fetchPhase === "paused"
        ? { ...state, fetchPhase: "fetching" }
        : state;
    case "fail":
      return {
        ...state,
        fetchFailureCount: state.fetchFailureCount + 1,
        fetchFailureReason: action.error,
      };
    case "success": {
      const nextData = action.structuralSharing
        ? keepEqual(state.data, action.data)
        : action.data;
      const keepPrevData = nextData === undefined;
      return {
        ...state,
        data: keepPrevData ? state.data : nextData,
        dataUpdatedAt: action.updatedAt,
        dataUpdateCount: state.dataUpdateCount + 1,
        error: null,
        errorUpdatedAt: state.errorUpdatedAt,
        fetchFailureCount: 0,
        fetchFailureReason: null,
        invalidated: false,
        status: "success",
        fetchPhase: "idle",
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
      };
    case "cancel":
      return action.revert ?? {
        ...state,
        fetchPhase: "idle",
      };
    case "invalidate":
      return {
        ...state,
        invalidated: true,
      };
    case "setData": {
      const nextData = action.structuralSharing
        ? keepEqual(state.data, action.data)
        : action.data;
      return {
        ...state,
        data: nextData,
        dataUpdatedAt: action.updatedAt,
        dataUpdateCount: state.dataUpdateCount + 1,
        error: null,
        invalidated: false,
        status: "success",
      };
    }
  }
}

export interface DeriveSnapshotInput<TQueryFnData, TData, TError> {
  readonly state: QueryEntryState<TQueryFnData, TError>;
  readonly selectedData: TData | undefined;
  readonly isPlaceholder: boolean;
  readonly isFetchedAfterMount: boolean;
  readonly staleTime: StaleWindow<TQueryFnData, TError> | undefined;
  readonly now: number;
  readonly refetch: (options?: QueryRefetchOptions) => Promise<QuerySnapshot<TData, TError>>;
  readonly promise: Promise<TData>;
}

/** Builds a discriminated `QuerySnapshot` from raw entry state and selected data. */
export function deriveQuerySnapshot<TQueryFnData, TData, TError>(
  input: DeriveSnapshotInput<TQueryFnData, TData, TError>,
): QuerySnapshot<TData, TError> {
  const {
    state,
    selectedData,
    isPlaceholder,
    isFetchedAfterMount,
    staleTime,
    now,
    refetch,
    promise,
  } = input;

  const isFetching = state.fetchPhase === "fetching";
  const isPaused = state.fetchPhase === "paused";
  const isStale = isPlaceholder || isEntryStale(state, staleTime, now);
  const isFetched = state.dataUpdateCount > 0 || state.errorUpdateCount > 0;
  const hasError = state.status === "error" && state.error !== null;
  const effectiveData = selectedData;
  const hasData = effectiveData !== undefined;

  if (isPlaceholder && hasData) {
    return {
      status: "success",
      data: effectiveData,
      error: null,
      dataUpdatedAt: state.dataUpdatedAt,
      errorUpdatedAt: state.errorUpdatedAt,
      failureCount: state.fetchFailureCount,
      failureReason: state.fetchFailureReason,
      errorUpdateCount: state.errorUpdateCount,
      fetchPhase: state.fetchPhase,
      isPending: false,
      isLoading: false,
      isInitialLoading: false,
      isError: false,
      isLoadingError: false,
      isRefetchError: false,
      isSuccess: true,
      isFetching,
      isPaused,
      isPlaceholderData: true,
      isRefetching: isFetching,
      isStale,
      isFetched,
      isFetchedAfterMount,
      refetch,
      promise,
    };
  }

  if (hasError && !hasData) {
    return {
      status: "error",
      data: undefined,
      error: state.error as TError,
      dataUpdatedAt: state.dataUpdatedAt,
      errorUpdatedAt: state.errorUpdatedAt,
      failureCount: state.fetchFailureCount,
      failureReason: state.fetchFailureReason,
      errorUpdateCount: state.errorUpdateCount,
      fetchPhase: state.fetchPhase,
      isPending: false,
      isLoading: false,
      isInitialLoading: false,
      isError: true,
      isLoadingError: true,
      isRefetchError: false,
      isSuccess: false,
      isFetching,
      isPaused,
      isPlaceholderData: false,
      isRefetching: isFetching,
      isStale,
      isFetched,
      isFetchedAfterMount,
      refetch,
      promise,
    };
  }

  if (hasError && hasData) {
    return {
      status: "error",
      data: effectiveData,
      error: state.error as TError,
      dataUpdatedAt: state.dataUpdatedAt,
      errorUpdatedAt: state.errorUpdatedAt,
      failureCount: state.fetchFailureCount,
      failureReason: state.fetchFailureReason,
      errorUpdateCount: state.errorUpdateCount,
      fetchPhase: state.fetchPhase,
      isPending: false,
      isLoading: false,
      isInitialLoading: false,
      isError: true,
      isLoadingError: false,
      isRefetchError: true,
      isSuccess: false,
      isFetching,
      isPaused,
      isPlaceholderData: false,
      isRefetching: isFetching,
      isStale,
      isFetched,
      isFetchedAfterMount,
      refetch,
      promise,
    };
  }

  if (state.status === "success" && hasData) {
    return {
      status: "success",
      data: effectiveData,
      error: null,
      dataUpdatedAt: state.dataUpdatedAt,
      errorUpdatedAt: state.errorUpdatedAt,
      failureCount: state.fetchFailureCount,
      failureReason: state.fetchFailureReason,
      errorUpdateCount: state.errorUpdateCount,
      fetchPhase: state.fetchPhase,
      isPending: false,
      isLoading: false,
      isInitialLoading: false,
      isError: false,
      isLoadingError: false,
      isRefetchError: false,
      isSuccess: true,
      isFetching,
      isPaused,
      isPlaceholderData: false,
      isRefetching: isFetching,
      isStale,
      isFetched,
      isFetchedAfterMount,
      refetch,
      promise,
    };
  }

  const isLoading = isFetching;
  return {
    status: "pending",
    data: undefined,
    error: null,
    dataUpdatedAt: state.dataUpdatedAt,
    errorUpdatedAt: state.errorUpdatedAt,
    failureCount: state.fetchFailureCount,
    failureReason: state.fetchFailureReason,
    errorUpdateCount: state.errorUpdateCount,
    fetchPhase: state.fetchPhase,
    isPending: true,
    isLoading,
    isInitialLoading: isLoading,
    isError: false,
    isLoadingError: false,
    isRefetchError: false,
    isSuccess: false,
    isFetching,
    isPaused,
    isPlaceholderData: false,
    isRefetching: false,
    isStale,
    isFetched,
    isFetchedAfterMount,
    refetch,
    promise,
  };
}

/** Derives an `InfiniteSnapshot` from a base snapshot plus pagination flags. */
export function deriveInfiniteSnapshot<TPage, TParam, TError>(
  base: QuerySnapshot<PageData<TPage, TParam>, TError>,
  pagination: {
    readonly hasNextPage: boolean;
    readonly hasPreviousPage: boolean;
    readonly isFetchingNextPage: boolean;
    readonly isFetchingPreviousPage: boolean;
    readonly isFetchNextPageError: boolean;
    readonly isFetchPreviousPageError: boolean;
    readonly fetchNextPage: (options?: QueryRefetchOptions) => Promise<InfiniteSnapshot<TPage, TParam, TError>>;
    readonly fetchPreviousPage: (options?: QueryRefetchOptions) => Promise<InfiniteSnapshot<TPage, TParam, TError>>;
  },
): InfiniteSnapshot<TPage, TParam, TError> {
  return {
    ...base,
    ...pagination,
  };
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
        ? {
            ...state,
            failureCount: state.failureCount + 1,
            failureReason: action.error,
          }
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

/** Derives a public discriminated `MutationSnapshot`. */
export function deriveMutationSnapshot<TData, TError, TVariables, TContext>(
  state: MutationEntryState<TData, TError, TVariables, TContext>,
  commands: Pick<MutationSnapshot<TData, TError, TVariables, TContext>, "reset" | "mutate" | "mutateAsync">,
): MutationSnapshot<TData, TError, TVariables, TContext> {
  const shared = {
    variables: state.variables,
    context: state.context,
    failureCount: state.failureCount,
    failureReason: state.failureReason,
    isPaused: state.isPaused,
    submittedAt: state.submittedAt,
    ...commands,
  };

  if (state.status === "pending") {
    return {
      ...shared,
      status: "pending",
      data: undefined,
      error: null,
      isIdle: false,
      isPending: true,
      isError: false,
      isSuccess: false,
      variables: state.variables as TVariables,
    };
  }

  if (state.status === "error") {
    return {
      ...shared,
      status: "error",
      data: undefined,
      error: state.error as TError,
      isIdle: false,
      isPending: false,
      isError: true,
      isSuccess: false,
      variables: state.variables as TVariables,
    };
  }

  if (state.status === "success") {
    return {
      ...shared,
      status: "success",
      data: state.data as TData,
      error: null,
      isIdle: false,
      isPending: false,
      isError: false,
      isSuccess: true,
      variables: state.variables as TVariables,
    };
  }

  return {
    ...shared,
    status: "idle",
    data: undefined,
    error: null,
    isIdle: true,
    isPending: false,
    isError: false,
    isSuccess: false,
  };
}
