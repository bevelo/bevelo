// Top-level QueryClient managing cache entries, defaults, dehydration, and platform drivers.
import { keyStartsWith, serializeKey } from "../pure/key";
import { packCache, selectHydrateQueries } from "../pure/hydration";
import { isEntryStale } from "../pure/policy";
import type {
  DataOfKey,
  DehydratedCache,
  DehydrateOptions,
  ErrorOfKey,
  HydrateOptions,
  InfiniteQuerySpec,
  MutationEntryState,
  MutationFilter,
  MutationSpec,
  PageData,
  QueryEntryState,
  QueryFilter,
  QueryKey,
  QuerySpec,
} from "../pure/types";
import { MutationCache, QueryCache } from "./cache";
import type { CacheRuntimeEnv, FetchBehavior, FetchCallOptions } from "./cache";
import {
  createBatchScheduler,
  createBrowserFocusDriver,
  createBrowserOnlineDriver,
  createSystemClock,
} from "./drivers";
import type { BatchScheduler, ClockDriver, SignalSource } from "./drivers";
import {
  createInfiniteBehavior,
  createInfiniteWatcher,
  createMutationWatcher,
  createQueriesWatcher,
  createQueryWatcher,
} from "./observers";

export interface QueryDefaultOptions {
  readonly queries?: Partial<Omit<QuerySpec<unknown, unknown, unknown, QueryKey>, "queryKey">> | undefined;
  readonly mutations?: Partial<MutationSpec<unknown, unknown, unknown, unknown>> | undefined;
}

export interface QueryActivity {
  readonly fetching: number;
  readonly mutating: number;
}

export interface QueryClientConfig {
  readonly defaultOptions?: QueryDefaultOptions | undefined;
  readonly clock?: ClockDriver | undefined;
  readonly focus?: SignalSource<boolean> | undefined;
  readonly online?: SignalSource<boolean> | undefined;
  readonly scheduler?: BatchScheduler | undefined;
  readonly onActivityChange?: ((activity: QueryActivity) => void) | undefined;
}

interface DefaultEntry<TValue> {
  readonly queryKey: QueryKey;
  readonly defaultOptions: TValue;
}

/** Coordinates query and mutation caches, defaults, SSR hydration, and platform signals. */
export class QueryClient {
  private readonly queryCache: QueryCache;
  private readonly mutationCache: MutationCache;
  private readonly runtimeEnv: CacheRuntimeEnv;
  private defaultOptions: QueryDefaultOptions;
  private readonly queryDefaults = new Map<string, DefaultEntry<Partial<QuerySpec<unknown, unknown, unknown, QueryKey>>>>();
  private readonly mutationDefaults = new Map<string, DefaultEntry<Partial<MutationSpec<unknown, unknown, unknown, unknown>>>>();
  private readonly onActivityChange: ((activity: QueryActivity) => void) | undefined;
  private lastActivity: QueryActivity = { fetching: 0, mutating: 0 };
  private mountCount = 0;
  private unsubFocus: (() => void) | undefined;
  private unsubOnline: (() => void) | undefined;

  constructor(config: QueryClientConfig = {}) {
    const clock = config.clock ?? createSystemClock();
    const focus = config.focus ?? createBrowserFocusDriver();
    const online = config.online ?? createBrowserOnlineDriver();
    const scheduler = config.scheduler ?? createBatchScheduler();
    this.defaultOptions = config.defaultOptions ?? {};
    this.onActivityChange = config.onActivityChange;

    this.runtimeEnv = {
      clock,
      focus,
      online,
      scheduler,
      onActivity: () => this.notifyActivityIfChanged(),
    };

    this.queryCache = new QueryCache(this.runtimeEnv);
    this.mutationCache = new MutationCache(this.runtimeEnv);
  }

  private notifyActivityIfChanged(): void {
    if (!this.onActivityChange) return;
    const fetching = this.isFetching();
    const mutating = this.isMutating();
    if (fetching !== this.lastActivity.fetching || mutating !== this.lastActivity.mutating) {
      this.lastActivity = { fetching, mutating };
      this.onActivityChange(this.lastActivity);
    }
  }

  getRuntimeEnv(): CacheRuntimeEnv {
    return this.runtimeEnv;
  }

  getQueryCache(): QueryCache {
    return this.queryCache;
  }

  getMutationCache(): MutationCache {
    return this.mutationCache;
  }

  getDefaultOptions(): QueryDefaultOptions {
    return this.defaultOptions;
  }

  setDefaultOptions(options: QueryDefaultOptions): void {
    this.defaultOptions = options;
  }

  setQueryDefaults(
    queryKey: QueryKey,
    options: Partial<Omit<QuerySpec<unknown, unknown, unknown, QueryKey>, "queryKey">>,
  ): void {
    this.queryDefaults.set(serializeKey(queryKey), { queryKey, defaultOptions: options });
  }

  getQueryDefaults(
    queryKey: QueryKey,
  ): Partial<Omit<QuerySpec<unknown, unknown, unknown, QueryKey>, "queryKey">> | undefined {
    if (this.queryDefaults.size === 0) return undefined;
    let matched: Partial<Omit<QuerySpec<unknown, unknown, unknown, QueryKey>, "queryKey">> | undefined;
    for (const entry of this.queryDefaults.values()) {
      if (keyStartsWith(queryKey, entry.queryKey)) {
        matched = { ...matched, ...entry.defaultOptions };
      }
    }
    return matched;
  }

  setMutationDefaults(
    mutationKey: QueryKey,
    options: Partial<MutationSpec<unknown, unknown, unknown, unknown>>,
  ): void {
    this.mutationDefaults.set(serializeKey(mutationKey), { queryKey: mutationKey, defaultOptions: options });
  }

  getMutationDefaults(
    mutationKey: QueryKey,
  ): Partial<MutationSpec<unknown, unknown, unknown, unknown>> | undefined {
    if (this.mutationDefaults.size === 0) return undefined;
    let matched: Partial<MutationSpec<unknown, unknown, unknown, unknown>> | undefined;
    for (const entry of this.mutationDefaults.values()) {
      if (keyStartsWith(mutationKey, entry.queryKey)) {
        matched = { ...matched, ...entry.defaultOptions };
      }
    }
    return matched;
  }

  defaultQueryOptions<
    TQueryFnData = unknown,
    TError = Error,
    TData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
  >(
    options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  ): QuerySpec<TQueryFnData, TError, TData, TQueryKey> {
    const globalDefaults = this.defaultOptions.queries;
    const keyDefaults = this.queryDefaults.size > 0 ? this.getQueryDefaults(options.queryKey) : undefined;
    if (globalDefaults === undefined && keyDefaults === undefined) {
      return options;
    }
    return {
      ...globalDefaults,
      ...keyDefaults,
      ...options,
    } as QuerySpec<TQueryFnData, TError, TData, TQueryKey>;
  }

  defaultMutationOptions<
    TData = unknown,
    TError = Error,
    TVariables = void,
    TContext = unknown,
  >(
    options: MutationSpec<TData, TError, TVariables, TContext>,
  ): MutationSpec<TData, TError, TVariables, TContext> {
    const globalDefaults = this.defaultOptions.mutations;
    const keyDefaults =
      options.mutationKey && this.mutationDefaults.size > 0
        ? this.getMutationDefaults(options.mutationKey)
        : undefined;
    if (globalDefaults === undefined && keyDefaults === undefined) {
      return options;
    }
    return {
      ...globalDefaults,
      ...keyDefaults,
      ...options,
    } as MutationSpec<TData, TError, TVariables, TContext>;
  }

  mount(): void {
    this.mountCount += 1;
    if (this.mountCount !== 1) return;
    this.unsubFocus = this.runtimeEnv.focus.subscribe(() => {
      if (this.runtimeEnv.focus.get()) {
        this.queryCache.onFocus();
      }
    });
    this.unsubOnline = this.runtimeEnv.online.subscribe(() => {
      if (this.runtimeEnv.online.get()) {
        this.queryCache.onOnline();
        void this.resumePausedMutations();
      }
    });
  }

  unmount(): void {
    this.mountCount = Math.max(0, this.mountCount - 1);
    if (this.mountCount === 0) {
      this.unsubFocus?.();
      this.unsubFocus = undefined;
      this.unsubOnline?.();
      this.unsubOnline = undefined;
    }
  }

  clear(): void {
    this.queryCache.clear();
    this.mutationCache.clear();
  }

  dispose(): void {
    this.clear();
    this.mountCount = 0;
    this.unsubFocus?.();
    this.unsubFocus = undefined;
    this.unsubOnline?.();
    this.unsubOnline = undefined;
  }

  getQueryData<TKey extends QueryKey, TData = DataOfKey<TKey>>(queryKey: TKey): TData | undefined {
    const entry = this.queryCache.get<TData, unknown>(serializeKey(queryKey));
    return entry?.state.data;
  }

  getQueriesData<TData = unknown>(filter?: QueryFilter): readonly (readonly [QueryKey, TData | undefined])[] {
    return this.queryCache
      .findAll(filter)
      .map((entry) => [entry.queryKey, entry.state.data as TData | undefined] as const);
  }

  setQueryData<TKey extends QueryKey, TData = DataOfKey<TKey>>(
    queryKey: TKey,
    updater: TData | undefined | ((oldData: TData | undefined) => TData | undefined),
    options?: { readonly updatedAt?: number | undefined },
  ): TData | undefined {
    const defaulted = this.defaultQueryOptions({ queryKey });
    const entry = this.queryCache.build<TData, unknown>(defaulted as unknown as QuerySpec<TData, unknown, unknown, QueryKey>);
    const nextData =
      typeof updater === "function"
        ? (updater as (prev: TData | undefined) => TData | undefined)(entry.state.data)
        : updater;
    if (nextData === undefined) return entry.state.data;
    return entry.setData(nextData, options?.updatedAt);
  }

  setQueriesData<TData = unknown>(
    filter: QueryFilter,
    updater: TData | undefined | ((oldData: TData | undefined) => TData | undefined),
    options?: { readonly updatedAt?: number | undefined },
  ): readonly (readonly [QueryKey, TData | undefined])[] {
    const matched = this.queryCache.findAll(filter);
    return this.runtimeEnv.scheduler.batch(() =>
      matched.map((entry) => {
        const next =
          typeof updater === "function"
            ? (updater as (prev: TData | undefined) => TData | undefined)(entry.state.data as TData | undefined)
            : updater;
        if (next !== undefined) {
          entry.setData(next, options?.updatedAt);
        }
        return [entry.queryKey, entry.state.data as TData | undefined] as const;
      }),
    );
  }

  getQueryState<TKey extends QueryKey, TData = DataOfKey<TKey>, TError = ErrorOfKey<TKey>>(
    queryKey: TKey,
  ): QueryEntryState<TData, TError> | undefined {
    return this.queryCache.get<TData, TError>(serializeKey(queryKey))?.state;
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
    const entry = this.queryCache.build<TQueryFnData, TError>(
      defaulted as unknown as QuerySpec<TQueryFnData, TError, unknown, QueryKey>,
    );
    const now = this.runtimeEnv.clock.now();
    if (!isEntryStale(entry.state, defaulted.staleTime, now) && entry.state.data !== undefined) {
      return entry.state.data;
    }
    return await entry.fetch(
      defaulted as unknown as QuerySpec<TQueryFnData, TError, unknown, QueryKey>,
      fetchOptions,
    );
  }

  async ensureQueryData<
    TQueryFnData = unknown,
    TError = Error,
    TData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
  >(
    options: QuerySpec<TQueryFnData, TError, TData, TQueryKey> & { readonly revalidateIfStale?: boolean | undefined },
  ): Promise<TQueryFnData> {
    const hash = serializeKey(options.queryKey);
    const entry = this.queryCache.get<TQueryFnData, TError>(hash);
    if (entry?.state.data !== undefined) {
      if (options.revalidateIfStale && entry.isStale(options.staleTime)) {
        void this.prefetchQuery(options);
      }
      return entry.state.data;
    }
    return await this.fetchQuery(options);
  }

  async prefetchQuery<
    TQueryFnData = unknown,
    TError = Error,
    TData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
  >(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): Promise<void> {
    await this.fetchQuery(options).catch(() => undefined);
  }

  async fetchInfiniteQuery<
    TQueryFnData = unknown,
    TError = Error,
    TData = PageData<TQueryFnData, unknown>,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = unknown,
  >(
    options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
  ): Promise<PageData<TQueryFnData, TPageParam>> {
    const behavior = createInfiniteBehavior(() => options as unknown as InfiniteQuerySpec<TQueryFnData, TError, unknown, TQueryKey, TPageParam>);
    return await this.fetchQuery(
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
    options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam> & { readonly revalidateIfStale?: boolean | undefined },
  ): Promise<PageData<TQueryFnData, TPageParam>> {
    const hash = serializeKey(options.queryKey);
    const entry = this.queryCache.get<PageData<TQueryFnData, TPageParam>, TError>(hash);
    if (entry?.state.data !== undefined) {
      if (options.revalidateIfStale && entry.isStale(options.staleTime as never)) {
        void this.prefetchInfiniteQuery(options);
      }
      return entry.state.data;
    }
    return await this.fetchInfiniteQuery(options);
  }

  async prefetchInfiniteQuery<
    TQueryFnData = unknown,
    TError = Error,
    TData = PageData<TQueryFnData, unknown>,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = unknown,
  >(options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>): Promise<void> {
    await this.fetchInfiniteQuery(options).catch(() => undefined);
  }

  async invalidateQueries(
    filter?: QueryFilter & { readonly refetchType?: "active" | "inactive" | "all" | "none" | undefined },
    options?: { readonly cancelRefetch?: boolean | undefined; readonly throwOnError?: boolean | undefined },
  ): Promise<void> {
    const matched = this.queryCache.findAll(filter);
    if (matched.length > 0) {
      this.runtimeEnv.scheduler.batch(() => {
        for (let i = 0; i < matched.length; i += 1) {
          matched[i]!.invalidate();
        }
      });
    }
    const refetchType = filter?.refetchType ?? "active";
    if (refetchType === "none") return;
    if (filter?.type !== undefined && filter.type !== "all" && filter.type !== refetchType) {
      await this.refetchQueries({ ...filter, type: refetchType }, options);
      return;
    }
    if (matched.length === 0) return;
    const cancelRefetch = options?.cancelRefetch ?? true;
    const results: Promise<unknown>[] = [];
    for (let i = 0; i < matched.length; i += 1) {
      const entry = matched[i]!;
      if (
        refetchType === "all" ||
        (refetchType === "active" && entry.watcherCount > 0) ||
        (refetchType === "inactive" && entry.watcherCount === 0)
      ) {
        results.push(entry.fetch(undefined, { cancelRefetch }));
      }
    }
    if (results.length === 0) return;
    if (options?.throwOnError) {
      await Promise.all(results);
    } else {
      await Promise.allSettled(results);
    }
  }

  async refetchQueries(
    filter?: QueryFilter,
    options?: { readonly cancelRefetch?: boolean | undefined; readonly throwOnError?: boolean | undefined },
  ): Promise<void> {
    const matched = this.queryCache.findAll(filter);
    const results = matched.map((entry) =>
      entry.fetch(undefined, { cancelRefetch: options?.cancelRefetch ?? true }),
    );
    if (options?.throwOnError) {
      await Promise.all(results);
    } else {
      await Promise.allSettled(results);
    }
  }

  async cancelQueries(filter?: QueryFilter, options?: { readonly silent?: boolean | undefined; readonly revert?: boolean | undefined }): Promise<void> {
    const matched = this.queryCache.findAll(filter);
    if (matched.length === 0) return;
    this.runtimeEnv.scheduler.batch(() => {
      for (let i = 0; i < matched.length; i += 1) {
        matched[i]!.cancel(options);
      }
    });
  }

  removeQueries(filter?: QueryFilter): void {
    const matched = this.queryCache.findAll(filter);
    if (matched.length === 0) return;
    this.runtimeEnv.scheduler.batch(() => {
      for (let i = 0; i < matched.length; i += 1) {
        this.queryCache.remove(matched[i]!);
      }
    });
  }

  async resetQueries(filter?: QueryFilter): Promise<void> {
    const matched = this.queryCache.findAll(filter);
    if (matched.length === 0) return;
    const fetches: Promise<unknown>[] = [];
    this.runtimeEnv.scheduler.batch(() => {
      for (let i = 0; i < matched.length; i += 1) {
        const entry = matched[i]!;
        const hadWatchers = entry.watcherCount > 0;
        const key = entry.queryKey;
        const opts = entry.options;
        this.queryCache.remove(entry);
        if (hadWatchers) {
          const rebuilt = this.queryCache.build({ ...opts, queryKey: key });
          fetches.push(rebuilt.fetch().catch(() => undefined));
        }
      }
    });
    if (fetches.length > 0) {
      await Promise.all(fetches);
    }
  }

  isFetching(filter?: QueryFilter): number {
    if (filter === undefined) return this.queryCache.fetchingCount;
    return this.queryCache.findAll({ ...filter, fetchPhase: "fetching" }).length;
  }

  isMutating(filter?: MutationFilter): number {
    if (filter === undefined) return this.mutationCache.mutatingCount;
    return this.mutationCache.findAll({ ...filter, status: "pending" }).length;
  }

  resumePausedMutations(): Promise<void> {
    return this.mutationCache.resumePausedMutations();
  }

  dehydrate(options?: DehydrateOptions): DehydratedCache {
    const queries = this.queryCache.getAll().map((entry) => ({
      queryHash: entry.queryHash,
      queryKey: entry.queryKey,
      state: entry.state as QueryEntryState<unknown, unknown>,
      promise: entry.promise,
      meta: entry.options.meta,
    }));
    const mutations = this.mutationCache.getAll().map((m) => ({
      mutationKey: m.options.mutationKey,
      state: m.state,
      meta: m.options.meta,
      scope: m.options.scope,
    }));
    return packCache(queries, mutations, options);
  }

  hydrate(dehydrated: DehydratedCache, options?: HydrateOptions): void {
    const selected = selectHydrateQueries(
      dehydrated,
      (hash) => this.queryCache.get(hash)?.state.dataUpdatedAt,
      options,
    );
    this.runtimeEnv.scheduler.batch(() => {
      for (const q of selected) {
        const defaults = this.defaultQueryOptions({ queryKey: q.queryKey, meta: q.meta });
        const existing = this.queryCache.get(q.queryHash);
        if (existing) {
          if (q.state.data !== undefined) {
            existing.setData(q.state.data, q.state.dataUpdatedAt);
          }
        } else {
          const entry = this.queryCache.build(defaults, q.state as QueryEntryState<unknown, Error>);
          if (q.promise !== undefined && q.state.status === "pending") {
            void q.promise.then(
              (resolved) => entry.setData(resolved, this.runtimeEnv.clock.now()),
              () => undefined,
            );
          }
        }
      }
      for (const m of dehydrated.mutations) {
        const defaults = this.defaultMutationOptions({
          mutationKey: m.mutationKey,
          meta: m.meta,
          scope: m.scope,
        });
        this.mutationCache.build(defaults, m.state as MutationEntryState<unknown, Error, void, unknown>);
      }
    });
  }

  watchQuery<
    TQueryFnData = unknown,
    TError = Error,
    TData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
  >(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>) {
    return createQueryWatcher(this, options);
  }

  watchInfiniteQuery<
    TQueryFnData = unknown,
    TError = Error,
    TData = PageData<TQueryFnData, unknown>,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = unknown,
  >(options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>) {
    return createInfiniteWatcher(this, options);
  }

  watchQueries<TCombined = readonly QuerySnapshotFallback[]>(
    queries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[],
    combine?: (results: readonly QuerySnapshotFallback[]) => TCombined,
  ) {
    return createQueriesWatcher(this, queries, combine as never);
  }

  watchMutation<
    TData = unknown,
    TError = Error,
    TVariables = void,
    TContext = unknown,
  >(options: MutationSpec<TData, TError, TVariables, TContext>) {
    return createMutationWatcher(this, options);
  }
}

type QuerySnapshotFallback = import("../pure/types").QuerySnapshot<unknown, unknown>;

/** Convenience factory matching Bevelo engine naming alongside `new QueryClient()`. */
export function createQueryClient(config?: QueryClientConfig): QueryClient {
  return new QueryClient(config);
}
