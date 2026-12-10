// Top-level QueryClient: the query core plus the mutation cache and infinite-query helpers.
import { hashQueryKeyByOptions, serializeKey } from "../pure/key";
import type {
  FetchInfiniteQueryOptions,
  InfiniteQuerySpec,
  MutationFilter,
  MutationSpec,
  PageData,
  PrefetchInfiniteQueryOptions,
  QueryKey,
  QuerySpec,
} from "../pure/types";
import { MutationCache } from "./cache";
import type { FetchBehavior } from "./cache";
import { createInfiniteBehavior } from "./observers";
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
  readonly #mc: MutationCache;
  readonly #mDefs = new Map<string, DefaultEntry<Partial<MutationSpec<unknown, unknown, unknown, unknown>>>>();

  constructor(config: QueryClientConfig = {}) {
    super(config);
    const env = this.getRuntimeEnv();
    this.#mc = config.mutationCache ?? new MutationCache({}, env);
    this.#mc.bindRuntime(env);
  }

  getMutationCache = () => this.#mc;

  setMutationDefaults(mutationKey: QueryKey, options: Partial<MutationSpec<unknown, unknown, unknown, unknown>>): void {
    this.#mDefs.set(serializeKey(mutationKey), { queryKey: mutationKey, defaultOptions: options });
  }

  getMutationDefaults(mutationKey: QueryKey): Partial<MutationSpec<unknown, unknown, unknown, unknown>> | undefined {
    return matchDefaults(this.#mDefs, mutationKey);
  }

  defaultMutationOptions<TData = unknown, TError = Error, TVariables = void, TContext = unknown>(
    options: MutationSpec<TData, TError, TVariables, TContext>,
  ): MutationSpec<TData, TError, TVariables, TContext> {
    const g = this.defs.mutations;
    const k = matchDefaults(this.#mDefs, options.mutationKey);
    return g === undefined && k === undefined
      ? options
      : ({ ...g, ...k, ...options } as MutationSpec<TData, TError, TVariables, TContext>);
  }

  override isMutating(filter?: MutationFilter): number {
    return filter === undefined ? this.#mc.mutatingCount : this.#mc.findAll({ ...filter, status: "pending" }).length;
  }

  resumePausedMutations = () => this.#mc.resumePausedMutations();

  protected override onOnlineExtra(): void {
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
    const behavior = createInfiniteBehavior(
      () => options as unknown as InfiniteQuerySpec<TQueryFnData, TError, unknown, TQueryKey, TPageParam>,
      options.pages,
    );
    return this.fetchQuery(
      options as unknown as QuerySpec<PageData<TQueryFnData, TPageParam>, TError, PageData<TQueryFnData, TPageParam>, TQueryKey>,
      { behavior: behavior as FetchBehavior<unknown> },
    );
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
    const defaulted = this.defaultQueryOptions(options as QuerySpec<PageData<TQueryFnData, TPageParam>, TError, TData, TQueryKey>);
    const hash = defaulted.queryHash ?? hashQueryKeyByOptions(options.queryKey, defaulted);
    const entry = this.getQueryCache().get<PageData<TQueryFnData, TPageParam>, TError>(hash);
    if (entry?.state.data !== undefined) {
      if (options.revalidateIfStale && entry.isStale(options.staleTime as never)) void this.prefetchInfiniteQuery(options);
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

  override clear(): void {
    super.clear();
    this.#mc.clear();
  }
}

/** Convenience factory creating a configured `QueryClient` instance. */
export function createQueryClient(config?: QueryClientConfig): QueryClient {
  return new QueryClient(config);
}
