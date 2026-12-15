// Top-level QueryClient: the query core plus the mutation cache and infinite-query helpers.
import { hashQueryKeyByOptions, serializeKey } from "../pure/key";
import type {
  FetchInfiniteQueryOptions,
  MutationFilter,
  MutationSpec,
  PageData,
  PrefetchInfiniteQueryOptions,
  QueryKey,
} from "../pure/types";
import { MutationCache } from "./cache/mutation";
import { createInfiniteBehavior } from "./observers/infinite";
import { infiniteBaseQuerySpec } from "./observers/infinite-base";
import {
  QueryCoreClient,
  matchDefaults,
  type DefaultEntry,
  type QueryCoreClientConfig,
} from "./client-core";

export interface QueryClientConfig extends QueryCoreClientConfig {
  readonly mutationCache?: MutationCache | undefined;
}

/** Coordinates query and mutation caches, defaults, SSR hydration, and platform signals. */
export class QueryClient extends QueryCoreClient {
  readonly #mutationCache: MutationCache;
  readonly #mutationDefaults = new Map<string, DefaultEntry<Partial<MutationSpec<unknown, unknown, unknown, unknown>>>>();

  constructor(config: QueryClientConfig = {}) {
    super(config);
    const env = this.getRuntimeEnv();
    this.#mutationCache = config.mutationCache ?? new MutationCache({}, env);
    this.#mutationCache.bindRuntime(env);
  }

  getMutationCache = () => this.#mutationCache;

  setMutationDefaults(mutationKey: QueryKey, options: Partial<MutationSpec<unknown, unknown, unknown, unknown>>) {
    this.#mutationDefaults.set(serializeKey(mutationKey), { queryKey: mutationKey, defaultOptions: options });
  }

  getMutationDefaults(mutationKey: QueryKey): Partial<MutationSpec<unknown, unknown, unknown, unknown>> | undefined {
    return matchDefaults(this.#mutationDefaults, mutationKey);
  }

  defaultMutationOptions<TData = unknown, TError = Error, TVariables = void, TContext = unknown>(
    options: MutationSpec<TData, TError, TVariables, TContext>,
  ): MutationSpec<TData, TError, TVariables, TContext> {
    const g = this.defs.mutations;
    const k = matchDefaults(this.#mutationDefaults, options.mutationKey);
    return g === undefined && k === undefined
      ? options
      : ({ ...g, ...k, ...options } as MutationSpec<TData, TError, TVariables, TContext>);
  }

  override isMutating(filter?: MutationFilter): number {
    return filter === undefined ? this.#mutationCache.mutatingCount : this.#mutationCache.findAll({ ...filter, status: "pending" }).length;
  }

  resumePausedMutations = () => this.#mutationCache.resumePausedMutations();

  protected override onOnlineExtra() {
    void this.resumePausedMutations();
  }

  fetchInfiniteQuery<
    TQueryFnData = unknown,
    TError = Error,
    TData = PageData<TQueryFnData, unknown>,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = unknown,
  >(
    options: FetchInfiniteQueryOptions<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
  ): Promise<PageData<TQueryFnData, TPageParam>> {
    const behavior = createInfiniteBehavior(() => options, options.pages);
    return this.fetchQuery(infiniteBaseQuerySpec(options, behavior));
  }

  async ensureInfiniteQueryData<
    TQueryFnData = unknown,
    TError = Error,
    TData = PageData<TQueryFnData, unknown>,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = unknown,
  >(
    options: FetchInfiniteQueryOptions<TQueryFnData, TError, TData, TQueryKey, TPageParam> & {
      readonly revalidateIfStale?: boolean | undefined;
    },
  ): Promise<PageData<TQueryFnData, TPageParam>> {
    const defaulted = this.defaultQueryOptions(options);
    const hash = defaulted.queryHash ?? hashQueryKeyByOptions(options.queryKey, defaulted);
    const entry = this.getQueryCache().get<PageData<TQueryFnData, TPageParam>, TError, TQueryKey>(hash);
    if (entry?.state.data !== undefined) {
      if (options.revalidateIfStale && entry.isStale(options.staleTime)) void this.prefetchInfiniteQuery(options);
      return entry.state.data;
    }
    return await this.fetchInfiniteQuery(options);
  }

  prefetchInfiniteQuery<
    TQueryFnData = unknown,
    TError = Error,
    TData = PageData<TQueryFnData, unknown>,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = unknown,
  >(options: PrefetchInfiniteQueryOptions<TQueryFnData, TError, TData, TQueryKey, TPageParam>): Promise<void> {
    return this.fetchInfiniteQuery(options).then(() => undefined, () => undefined);
  }

  override clear() {
    super.clear();
    this.#mutationCache.clear();
  }
}

/** Convenience factory creating a configured `QueryClient` instance. */
export function createQueryClient(config?: QueryClientConfig): QueryClient {
  return new QueryClient(config);
}
