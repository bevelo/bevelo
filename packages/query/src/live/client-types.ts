// Structural client contracts used by the watchers and observers.
import type { CacheRuntimeEnv, MutationCache, QueryCache } from "./cache";
import type { MutationSpec, QueryKey, QuerySpec } from "../pure/types";

/** What a query watcher or observer needs from its client. */
export interface QueryClientCore {
  getQueryCache(): QueryCache;
  getRuntimeEnv(): CacheRuntimeEnv;
  defaultQueryOptions<
    TQueryFnData = unknown,
    TError = Error,
    TData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
  >(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): QuerySpec<TQueryFnData, TError, TData, TQueryKey>;
  mount(): void;
  unmount(): void;
}

/** What a mutation watcher or observer needs from its client. */
export interface QueryClientMutations {
  getMutationCache(): MutationCache;
  defaultMutationOptions<TData = unknown, TError = Error, TVariables = void, TContext = unknown>(
    options: MutationSpec<TData, TError, TVariables, TContext>,
  ): MutationSpec<TData, TError, TVariables, TContext>;
}
