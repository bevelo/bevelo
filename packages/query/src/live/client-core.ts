// Query-only client: cache entries, defaults, dehydration, and platform drivers.
import { hashQueryKeyByOptions, keyStartsWith, serializeKey } from "../pure/key";
import type {
  BivariantFn,
  CancelOptions,
  DataOfKey,
  ErrorOfKey,
  InvalidateOptions,
  InvalidateQueryFilters,
  MutationFilter,
  MutationSpec,
  QueryClientLike,
  QueryEntryState,
  QueryFilter,
  QueryKey,
  QuerySpec,
  RefetchOptions,
  RefetchQueryFilters,
  ResetOptions,
  ResetQueryFilters,
  SetDataOptions,
} from "../pure/types";
import { QueryCache, type QueryEntry, type FetchCallOptions } from "./cache/query";
import { defaultEnv, type CacheRuntimeEnv } from "./cache/shared";
import type { BatchScheduler, ClockDriver, SignalSource } from "./drivers";

export interface QueryDefaultOptions {
  readonly queries?: Partial<Omit<QuerySpec<unknown, unknown, unknown, QueryKey>, "queryKey">> | undefined;
  readonly mutations?: Partial<MutationSpec<unknown, unknown, unknown, unknown>> | undefined;
}

export interface QueryActivity {
  readonly fetching: number;
  readonly mutating: number;
}

export interface QueryCoreClientConfig {
  readonly queryCache?: QueryCache | undefined;
  readonly defaultOptions?: QueryDefaultOptions | undefined;
  readonly clock?: ClockDriver | undefined;
  readonly focus?: SignalSource<boolean> | undefined;
  readonly online?: SignalSource<boolean> | undefined;
  readonly scheduler?: BatchScheduler | undefined;
  readonly onActivityChange?: ((activity: QueryActivity) => void) | undefined;
}

export interface DefaultEntry<TValue> {
  readonly queryKey: QueryKey;
  readonly defaultOptions: TValue;
}

export function matchDefaults<TValue>(
  map: Map<string, DefaultEntry<TValue>>,
  key: QueryKey | undefined,
): TValue | undefined {
  if (!key || map.size === 0) return undefined;
  let matched: TValue | undefined;
  for (const entry of map.values()) {
    if (keyStartsWith(key, entry.queryKey)) {
      matched = { ...matched, ...entry.defaultOptions };
    }
  }
  return matched;
}

async function settleAll(results: readonly Promise<unknown>[], throwOnError?: boolean): Promise<void> {
  if (results.length === 0) return Promise.resolve();
  await (throwOnError ? Promise.all(results) : Promise.allSettled(results));
  return undefined;
}

type QueryKeyOptions<TQueryKey extends QueryKey = QueryKey> = {
  readonly queryKey: TQueryKey;
  readonly queryHash?: string | undefined;
  readonly queryKeyHashFn?: BivariantFn<[queryKey: TQueryKey], string> | undefined;
  readonly _defaulted?: boolean | undefined;
};

/** Coordinates a query cache, query defaults, SSR hydration, and platform signals. */
export class QueryCoreClient implements QueryClientLike {
  readonly #queryCache: QueryCache;
  readonly #env: CacheRuntimeEnv;
  protected defs: QueryDefaultOptions;
  readonly #queryDefaults = new Map<string, DefaultEntry<Partial<QuerySpec<unknown, unknown, unknown, QueryKey>>>>();
  #mounts = 0;
  #unsubscribe: (() => void) | undefined;

  constructor(config: QueryCoreClientConfig = {}) {
    this.defs = config.defaultOptions ?? {};
    const onAct = config.onActivityChange;
    let act: QueryActivity | undefined;
    const base = defaultEnv();
    this.#env = {
      clock: config.clock ?? base.clock,
      focus: config.focus ?? base.focus,
      online: config.online ?? base.online,
      scheduler: config.scheduler ?? base.scheduler,
      ...(onAct
        ? {
            onActivity: () => {
              const fetching = this.isFetching();
              const mutating = this.isMutating();
              if (!act || fetching !== act.fetching || mutating !== act.mutating) {
                onAct((act = { fetching, mutating }));
              }
            },
          }
        : {}),
    };
    this.#queryCache = config.queryCache ?? new QueryCache({}, this.#env);
    this.#queryCache.bindRuntime(this.#env, this);
  }

  getRuntimeEnv(): CacheRuntimeEnv {
    return this.#env;
  }

  getQueryCache(): QueryCache {
    return this.#queryCache;
  }

  getDefaultOptions(): QueryDefaultOptions {
    return this.defs;
  }

  setDefaultOptions(options: QueryDefaultOptions) {
    this.defs = options;
  }

  setQueryDefaults(
    queryKey: QueryKey,
    options: Partial<Omit<QuerySpec<unknown, unknown, unknown, QueryKey>, "queryKey">>,
  ) {
    this.#queryDefaults.set(serializeKey(queryKey), { queryKey, defaultOptions: options });
  }

  getQueryDefaults(
    queryKey: QueryKey,
  ): Partial<Omit<QuerySpec<unknown, unknown, unknown, QueryKey>, "queryKey">> | undefined {
    return matchDefaults(this.#queryDefaults, queryKey);
  }

  defaultQueryOptions<
    TQueryFnData = unknown,
    TError = Error,
    TData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
  >(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): QuerySpec<TQueryFnData, TError, TData, TQueryKey>;
  defaultQueryOptions<TQueryKey extends QueryKey, TOptions extends QueryKeyOptions<TQueryKey>>(options: TOptions): TOptions;
  defaultQueryOptions(options: QueryKeyOptions): QueryKeyOptions {
    if (options._defaulted === true) return options;
    const g = this.defs.queries;
    const k = matchDefaults(this.#queryDefaults, options.queryKey);
    const merged =
      g === undefined && k === undefined
        ? options
        : ({ ...g, ...k, ...options } as QueryKeyOptions);
    if (merged.queryHash === undefined && merged.queryKeyHashFn === undefined) return merged;
    return {
      ...merged,
      queryHash: merged.queryHash ?? hashQueryKeyByOptions(merged.queryKey, merged),
      _defaulted: true,
    };
  }

  mount() {
    this.#mounts += 1;
    if (this.#mounts !== 1) return;
    const uF = this.#env.focus.subscribe(() => {
      if (this.#env.focus.get()) this.#queryCache.onFocus();
    });
    const uO = this.#env.online.subscribe(() => {
      if (this.#env.online.get()) {
        this.#queryCache.onOnline();
        this.onOnlineExtra();
      }
    });
    this.#unsubscribe = () => {
      uF();
      uO();
    };
  }

  /** Called on a reconnect; a full client resumes paused mutations here. */
  protected onOnlineExtra() {}

  unmount() {
    this.#mounts = Math.max(0, this.#mounts - 1);
    if (this.#mounts === 0) {
      this.#unsubscribe?.();
      this.#unsubscribe = undefined;
    }
  }

  clear() {
    this.#queryCache.clear();
  }

  dispose() {
    this.clear();
    this.#mounts = 0;
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
  }

  #entryOf<TData, TError, TKey extends QueryKey>(queryKey: TKey): QueryEntry<TData, TError, TKey> | undefined {
    const options = this.defaultQueryOptions({ queryKey });
    return this.#queryCache.get<TData, TError, TKey>(options.queryHash ?? hashQueryKeyByOptions(queryKey, options));
  }

  #forEachMatched(filter: QueryFilter | undefined, visit: (entry: QueryEntry<unknown, unknown>) => void): readonly QueryEntry<unknown, unknown>[] {
    const matched = this.#queryCache.findAll(filter);
    if (matched.length > 0) {
      this.#env.scheduler.batch(() => {
        for (const entry of matched) visit(entry);
      });
    }
    return matched;
  }

  getQueryData<TKey extends QueryKey, TData = DataOfKey<TKey>>(queryKey: TKey): TData | undefined {
    return this.#entryOf<TData, unknown, TKey>(queryKey)?.state.data;
  }

  getQueriesData<TData = unknown>(filter?: QueryFilter): readonly (readonly [QueryKey, TData | undefined])[] {
    return this.#queryCache.findAll(filter).map((e) => [e.queryKey, e.state.data as TData | undefined] as const);
  }

  setQueryData<TKey extends QueryKey, TData = DataOfKey<TKey>>(
    queryKey: TKey,
    updater: TData | undefined | ((oldData: TData | undefined) => TData | undefined),
    options?: SetDataOptions,
  ): TData | undefined {
    const entry = this.#queryCache.build(this.defaultQueryOptions<TData, unknown, TData, TKey>({ queryKey }));
    const next = applyUpdater(updater, entry.state.data);
    return next === undefined ? entry.state.data : entry.setData(next, options?.updatedAt);
  }

  setQueriesData<TData = unknown>(
    filter: QueryFilter,
    updater: TData | undefined | ((oldData: TData | undefined) => TData | undefined),
    options?: SetDataOptions,
  ): readonly (readonly [QueryKey, TData | undefined])[] {
    const out: (readonly [QueryKey, TData | undefined])[] = [];
    this.#forEachMatched(filter, (e) => {
      const next = applyUpdater(updater, e.state.data as TData | undefined);
      if (next !== undefined) e.setData(next, options?.updatedAt);
      out.push([e.queryKey, e.state.data as TData | undefined]);
    });
    return out;
  }

  getQueryState<TKey extends QueryKey, TData = DataOfKey<TKey>, TError = ErrorOfKey<TKey>>(
    queryKey: TKey,
  ): QueryEntryState<TData, TError> | undefined {
    return this.#entryOf<TData, TError, TKey>(queryKey)?.state;
  }

  async fetchQuery<
    TQueryFnData = unknown,
    TError = Error,
    TData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
  >(
    options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
    fetchOptions?: FetchCallOptions,
  ): Promise<TQueryFnData> {
    const defaulted = this.defaultQueryOptions(options);
    const entry = this.#queryCache.build(defaulted);
    return !entry.isStale(defaulted.staleTime) && entry.state.data !== undefined
      ? entry.state.data
      : await entry.fetch(defaulted, fetchOptions);
  }

  async ensureQueryData<
    TQueryFnData = unknown,
    TError = Error,
    TData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
  >(
    options: QuerySpec<TQueryFnData, TError, TData, TQueryKey> & { readonly revalidateIfStale?: boolean | undefined },
  ): Promise<TQueryFnData> {
    const defaulted = this.defaultQueryOptions(options);
    const hash = defaulted.queryHash ?? hashQueryKeyByOptions(options.queryKey, defaulted);
    const entry = this.#queryCache.get<TQueryFnData, TError, TQueryKey>(hash);
    if (entry?.state.data !== undefined) {
      if (options.revalidateIfStale && entry.isStale(options.staleTime)) void this.prefetchQuery(options);
      return entry.state.data;
    }
    return this.fetchQuery(options);
  }

  prefetchQuery<
    TQueryFnData = unknown,
    TError = Error,
    TData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
  >(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): Promise<void> {
    return this.fetchQuery(options).then(() => undefined, () => undefined);
  }

  invalidateQueries(filter?: InvalidateQueryFilters, options?: InvalidateOptions): Promise<void> {
    const matched = this.#forEachMatched(filter, (entry) => entry.invalidate());
    const refetchType = filter?.refetchType ?? "active";
    if (refetchType === "none") return Promise.resolve();
    const list =
      filter?.type !== undefined && filter.type !== "all" && filter.type !== refetchType
        ? this.#queryCache.findAll({ ...filter, type: refetchType })
        : matched.filter((e) => refetchType === "all" || (refetchType === "active") === (e.observerCount > 0));
    const cancelRefetch = options?.cancelRefetch ?? true;
    return settleAll(list.map((e) => e.fetch(undefined, { cancelRefetch })), options?.throwOnError);
  }

  refetchQueries(filter?: RefetchQueryFilters, options?: RefetchOptions): Promise<void> {
    const cancelRefetch = options?.cancelRefetch ?? true;
    return settleAll(
      this.#queryCache.findAll(filter).map((entry) => entry.fetch(undefined, { cancelRefetch })),
      options?.throwOnError,
    );
  }

  async cancelQueries(filter?: QueryFilter, options?: CancelOptions) {
    this.#forEachMatched(filter, (entry) => entry.cancel(options));
  }

  removeQueries(filter?: QueryFilter) {
    this.#forEachMatched(filter, (entry) => this.#queryCache.remove(entry));
  }

  resetQueries(filter?: ResetQueryFilters, options?: ResetOptions) {
    const fetches: Promise<unknown>[] = [];
    const cancelRefetch = options?.cancelRefetch ?? true;
    this.#forEachMatched(filter, (entry) => {
      entry.reset();
      if (entry.isActive()) fetches.push(entry.fetch(undefined, { cancelRefetch }));
    });
    return settleAll(fetches, options?.throwOnError);
  }

  isFetching(filter?: QueryFilter) {
    return filter === undefined ? this.#queryCache.fetchingCount : this.#queryCache.findAll({ ...filter, fetchPhase: "fetching" }).length;
  }

  /** A query-only client never has mutations; the full client overrides this. */
  isMutating(_filter?: MutationFilter) {
    return 0;
  }
}

/** Convenience factory creating a configured `QueryCoreClient` instance. */
export function createQueryCoreClient(config?: QueryCoreClientConfig): QueryCoreClient {
  return new QueryCoreClient(config);
}

function applyUpdater<TData>(
  updater: TData | undefined | ((oldData: TData | undefined) => TData | undefined),
  current: TData | undefined,
): TData | undefined {
  return typeof updater === "function" ? (updater as (p: TData | undefined) => TData | undefined)(current) : updater;
}
