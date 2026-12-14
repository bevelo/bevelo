// Query-only client: cache entries, defaults, dehydration, and platform drivers.
import { hashQueryKeyByOptions, keyStartsWith, serializeKey } from "../pure/key";
import { isEntryStale } from "../pure/policy";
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
import { QueryCache, type FetchCallOptions } from "./cache/query";
import type { CacheRuntimeEnv } from "./cache/shared";
import {
  createGlobalBatchScheduler,
  createGlobalFocusSignal,
  createGlobalOnlineSignal,
  createSystemClock,
} from "./drivers";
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
  readonly #qc: QueryCache;
  readonly #env: CacheRuntimeEnv;
  protected defs: QueryDefaultOptions;
  readonly #qDefs = new Map<string, DefaultEntry<Partial<QuerySpec<unknown, unknown, unknown, QueryKey>>>>();
  readonly #onAct: ((activity: QueryActivity) => void) | undefined;
  #act: QueryActivity = { fetching: 0, mutating: 0 };
  #mounts = 0;
  #unFocus: (() => void) | undefined;
  #unOnline: (() => void) | undefined;

  constructor(config: QueryCoreClientConfig = {}) {
    this.defs = config.defaultOptions ?? {};
    this.#onAct = config.onActivityChange;
    this.#env = {
      clock: config.clock ?? createSystemClock(),
      focus: config.focus ?? createGlobalFocusSignal(),
      online: config.online ?? createGlobalOnlineSignal(),
      scheduler: config.scheduler ?? createGlobalBatchScheduler(),
      onActivity: () => this.#notifyAct(),
    };
    this.#qc = config.queryCache ?? new QueryCache({}, this.#env);
    this.#qc.bindRuntime(this.#env, this);
  }

  #notifyAct(): void {
    if (!this.#onAct) return;
    const fetching = this.isFetching();
    const mutating = this.isMutating();
    if (fetching !== this.#act.fetching || mutating !== this.#act.mutating) {
      this.#act = { fetching, mutating };
      this.#onAct(this.#act);
    }
  }

  getRuntimeEnv = () => this.#env;
  getQueryCache = () => this.#qc;
  getDefaultOptions = () => this.defs;

  setDefaultOptions(options: QueryDefaultOptions): void {
    this.defs = options;
  }

  setQueryDefaults(
    queryKey: QueryKey,
    options: Partial<Omit<QuerySpec<unknown, unknown, unknown, QueryKey>, "queryKey">>,
  ): void {
    this.#qDefs.set(serializeKey(queryKey), { queryKey, defaultOptions: options });
  }

  getQueryDefaults(
    queryKey: QueryKey,
  ): Partial<Omit<QuerySpec<unknown, unknown, unknown, QueryKey>, "queryKey">> | undefined {
    return matchDefaults(this.#qDefs, queryKey);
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
    const k = matchDefaults(this.#qDefs, options.queryKey);
    const merged =
      g === undefined && k === undefined
        ? options
        : ({ ...g, ...k, ...options } as QueryKeyOptions);
    if (merged.queryHash === undefined && merged.queryKeyHashFn === undefined) return merged;
    return {
      ...merged,
      ...(merged.queryHash === undefined ? { queryHash: hashQueryKeyByOptions(merged.queryKey, merged) } : {}),
      _defaulted: true,
    };
  }

  mount(): void {
    this.#mounts += 1;
    if (this.#mounts !== 1) return;
    this.#unFocus = this.#env.focus.subscribe(() => {
      if (this.#env.focus.get()) this.#qc.onFocus();
    });
    this.#unOnline = this.#env.online.subscribe(() => {
      if (this.#env.online.get()) {
        this.#qc.onOnline();
        this.onOnlineExtra();
      }
    });
  }

  /** Called on a reconnect; a full client resumes paused mutations here. */
  protected onOnlineExtra(): void {}

  unmount(): void {
    this.#mounts = Math.max(0, this.#mounts - 1);
    if (this.#mounts === 0) {
      this.#unFocus?.();
      this.#unFocus = undefined;
      this.#unOnline?.();
      this.#unOnline = undefined;
    }
  }

  clear(): void {
    this.#qc.clear();
  }

  dispose(): void {
    this.clear();
    this.#mounts = 0;
    this.#unFocus?.();
    this.#unFocus = undefined;
    this.#unOnline?.();
    this.#unOnline = undefined;
  }

  getQueryData<TKey extends QueryKey, TData = DataOfKey<TKey>>(queryKey: TKey): TData | undefined {
    const options = this.defaultQueryOptions({ queryKey });
    const hash = options.queryHash ?? hashQueryKeyByOptions(queryKey, options);
    return this.#qc.get<TData, unknown>(hash)?.state.data;
  }

  getQueriesData<TData = unknown>(filter?: QueryFilter): readonly (readonly [QueryKey, TData | undefined])[] {
    return this.#qc.findAll(filter).map((e) => [e.queryKey, e.state.data as TData | undefined] as const);
  }

  setQueryData<TKey extends QueryKey, TData = DataOfKey<TKey>>(
    queryKey: TKey,
    updater: TData | undefined | ((oldData: TData | undefined) => TData | undefined),
    options?: SetDataOptions,
  ): TData | undefined {
    const entry = this.#qc.build(this.defaultQueryOptions<TData, unknown, TData, TKey>({ queryKey }));
    const next =
      typeof updater === "function" ? (updater as (p: TData | undefined) => TData | undefined)(entry.state.data) : updater;
    return next === undefined ? entry.state.data : entry.setData(next, options?.updatedAt);
  }

  setQueriesData<TData = unknown>(
    filter: QueryFilter,
    updater: TData | undefined | ((oldData: TData | undefined) => TData | undefined),
    options?: SetDataOptions,
  ): readonly (readonly [QueryKey, TData | undefined])[] {
    const matched = this.#qc.findAll(filter);
    return this.#env.scheduler.batch(() =>
      matched.map((e) => {
        const next =
          typeof updater === "function"
            ? (updater as (p: TData | undefined) => TData | undefined)(e.state.data as TData | undefined)
            : updater;
        if (next !== undefined) e.setData(next, options?.updatedAt);
        return [e.queryKey, e.state.data as TData | undefined] as const;
      }),
    );
  }

  getQueryState<TKey extends QueryKey, TData = DataOfKey<TKey>, TError = ErrorOfKey<TKey>>(
    queryKey: TKey,
  ): QueryEntryState<TData, TError> | undefined {
    const options = this.defaultQueryOptions({ queryKey });
    const hash = options.queryHash ?? hashQueryKeyByOptions(queryKey, options);
    return this.#qc.get<TData, TError>(hash)?.state;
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
    const entry = this.#qc.build(defaulted);
    if (
      !isEntryStale(
        entry.state,
        defaulted.staleTime,
        this.#env.clock.now(),
        entry,
      ) &&
      entry.state.data !== undefined
    ) {
      return entry.state.data;
    }
    return await entry.fetch(defaulted, fetchOptions);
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
    const entry = this.#qc.get<TQueryFnData, TError, TQueryKey>(hash);
    if (entry?.state.data !== undefined) {
      if (options.revalidateIfStale && entry.isStale(options.staleTime)) void this.prefetchQuery(options);
      return entry.state.data;
    }
    return await this.fetchQuery(options);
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
    const matched = this.#qc.findAll(filter);
    if (matched.length > 0) {
      this.#env.scheduler.batch(() => {
        for (const entry of matched) entry.invalidate();
      });
    }
    const refetchType = filter?.refetchType ?? "active";
    if (refetchType === "none") return Promise.resolve();
    if (filter?.type !== undefined && filter.type !== "all" && filter.type !== refetchType) {
      return this.refetchQueries({ ...filter, type: refetchType }, options);
    }
    const cancelRefetch = options?.cancelRefetch ?? true;
    const results: Promise<unknown>[] = [];
    for (const entry of matched) {
      if (
        refetchType === "all" ||
        (refetchType === "active" && entry.watcherCount > 0) ||
        (refetchType === "inactive" && entry.watcherCount === 0)
      ) {
        results.push(entry.fetch(undefined, { cancelRefetch }));
      }
    }
    return settleAll(results, options?.throwOnError);
  }

  refetchQueries(filter?: RefetchQueryFilters, options?: RefetchOptions): Promise<void> {
    const cancelRefetch = options?.cancelRefetch ?? true;
    return settleAll(
      this.#qc.findAll(filter).map((entry) => entry.fetch(undefined, { cancelRefetch })),
      options?.throwOnError,
    );
  }

  async cancelQueries(filter?: QueryFilter, options?: CancelOptions): Promise<void> {
    const matched = this.#qc.findAll(filter);
    if (matched.length > 0) {
      this.#env.scheduler.batch(() => {
        for (const entry of matched) entry.cancel(options);
      });
    }
  }

  removeQueries(filter?: QueryFilter): void {
    const matched = this.#qc.findAll(filter);
    if (matched.length > 0) {
      this.#env.scheduler.batch(() => {
        for (const entry of matched) this.#qc.remove(entry);
      });
    }
  }

  resetQueries(filter?: ResetQueryFilters, options?: ResetOptions): Promise<void> {
    const matched = this.#qc.findAll(filter);
    if (matched.length === 0) return Promise.resolve();
    const fetches: Promise<unknown>[] = [];
    const cancelRefetch = options?.cancelRefetch ?? true;
    this.#env.scheduler.batch(() => {
      for (const entry of matched) {
        entry.reset();
        if (entry.isActive()) fetches.push(entry.fetch(undefined, { cancelRefetch }));
      }
    });
    return settleAll(fetches, options?.throwOnError);
  }

  isFetching(filter?: QueryFilter): number {
    return filter === undefined ? this.#qc.fetchingCount : this.#qc.findAll({ ...filter, fetchPhase: "fetching" }).length;
  }

  /** A query-only client never has mutations; the full client overrides this. */
  isMutating(_filter?: MutationFilter): number {
    return 0;
  }
}

/** Convenience factory creating a configured `QueryCoreClient` instance. */
export function createQueryCoreClient(config?: QueryCoreClientConfig): QueryCoreClient {
  return new QueryCoreClient(config);
}
