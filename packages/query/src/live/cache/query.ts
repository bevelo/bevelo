// Single cached query entries and the query cache.
import { hashQueryKeyByOptions, matchesQueryFilter, serializeKey } from "../../pure/key";
import { isEntryStale } from "../../pure/policy";
import { initialQueryState, reduceQueryState } from "../../pure/state";
import type { QueryAction } from "../../pure/state";
import {
  skipToken,
  type CancelOptions,
  type FetchDirection,
  type QueryBehaviorContext,
  type QueryCacheConfig,
  type QueryClientLike,
  type QueryEntryState,
  type QueryFilter,
  type QueryFnContext,
  type QueryKey,
  type QueryLike,
  type QueryMeta,
  type QuerySpec,
  type RefetchTrigger,
  type StaleWindow,
} from "../../pure/types";
import type { ClockTimerHandle } from "../drivers";
import { notifyManager } from "../manager/notify";
import { createDemandAbortHandle, createTaskRunner, isTaskCancelled } from "../runner";
import type { TaskRunner } from "../runner";
import { DEFAULT_GC_TIME_MS, defaultEnv, isEnv, notifyEach, type CacheRuntimeEnv } from "./shared";

export interface QueryWatcherRef {
  readonly staleTime: StaleWindow<unknown, unknown> | undefined;
  readonly gcTime: number | undefined;
  readonly refetchOnFocus: RefetchTrigger | undefined;
  readonly refetchOnReconnect: RefetchTrigger | undefined;
  isEnabled?(): boolean;
  onEntryUpdate(action: QueryAction<unknown, unknown>): void;
  onEntryDestroy(): void;
  triggerRefetchFromSignal(trigger: RefetchTrigger | undefined, forceType: "focus" | "reconnect"): void;
}

const FALLBACK_CLIENT: QueryClientLike = {
  getQueryData: () => undefined,
  setQueryData: (_k, u) => (typeof u === "function" ? undefined : u),
  getQueryState: () => undefined,
  invalidateQueries: async () => undefined,
  refetchQueries: async () => undefined,
  cancelQueries: async () => undefined,
  removeQueries: () => undefined,
  resetQueries: async () => undefined,
  isFetching: () => 0,
  isMutating: () => 0,
  clear: () => undefined,
};

export interface FetchStrategy<
  TData = unknown,
  TError = Error,
  TQueryKey extends QueryKey = QueryKey,
> {
  readonly onFetch?: (context: {
    readonly state: QueryEntryState<TData, TError>;
    readonly query: QueryLike<TData, TError, TQueryKey>;
    readonly client: QueryClientLike;
    readonly fetchFn: () => TData | Promise<TData>;
    readonly setData: (data: TData) => void;
    readonly signal: AbortSignal;
    readonly isAborted?: (() => boolean) | undefined;
    readonly direction?: FetchDirection | undefined;
  }) => Promise<TData> | TData;
}

export interface FetchCallOptions {
  readonly cancelRefetch?: boolean | undefined;
  readonly meta?: QueryMeta | undefined;
  readonly direction?: FetchDirection | undefined;
}

/** Options stored on a cache entry, including its internal fetch strategy. */
export type QueryEntryOptions<
  TData = unknown,
  TError = Error,
  TQueryKey extends QueryKey = QueryKey,
> = QuerySpec<TData, TError, unknown, TQueryKey> & {
  readonly fetchStrategy?: FetchStrategy<TData, TError, TQueryKey> | undefined;
};

/** Single cached query instance managed by `QueryCache`. */
export class QueryEntry<TData = unknown, TError = Error, TQueryKey extends QueryKey = QueryKey>
  implements QueryLike<TData, TError, TQueryKey>
{
  readonly queryKey: TQueryKey;
  readonly queryHash: string;
  readonly #cache: QueryCache;
  #env: CacheRuntimeEnv;
  #state: QueryEntryState<TData, TError>;
  #opts: QueryEntryOptions<TData, TError, TQueryKey>;
  readonly #watchers = new Set<QueryWatcherRef>();
  #runner: TaskRunner<TData> | undefined;
  #abort: ReturnType<typeof createDemandAbortHandle> | undefined;
  #promise: Promise<TData> | undefined;
  #preFetch: QueryEntryState<TData, TError> | undefined;
  #gcMs = DEFAULT_GC_TIME_MS;
  #hasGc = false;
  #counted = false;
  #active = false;

  constructor(
    cacheOrConfig:
      | QueryCache
      | {
          readonly client: QueryClientLike & {
            getQueryCache(): QueryCache;
            getRuntimeEnv(): CacheRuntimeEnv;
            defaultQueryOptions?<TFn, TErr, TD, TK extends QueryKey>(options: QuerySpec<TFn, TErr, TD, TK>): QuerySpec<TFn, TErr, TD, TK>;
          };
          readonly queryKey: TQueryKey;
          readonly queryHash: string;
          readonly options?: QueryEntryOptions<TData, TError, TQueryKey> | undefined;
          readonly state?: QueryEntryState<TData, TError> | undefined;
        },
    env?: CacheRuntimeEnv,
    options?: QueryEntryOptions<TData, TError, TQueryKey>,
    queryHash?: string,
    seededState?: QueryEntryState<TData, TError>,
  ) {
    let nextOptions: QueryEntryOptions<TData, TError, TQueryKey>;
    let seeded: QueryEntryState<TData, TError> | undefined;
    if (cacheOrConfig instanceof QueryCache) {
      this.#cache = cacheOrConfig;
      if (env === undefined || options === undefined || queryHash === undefined) {
        throw new TypeError("QueryEntry requires cache, environment, options, and queryHash");
      }
      this.#env = env;
      this.queryHash = queryHash;
      nextOptions = options;
      seeded = seededState;
    } else {
      const client = cacheOrConfig.client;
      this.#cache = client.getQueryCache();
      this.#env = client.getRuntimeEnv();
      this.queryHash = cacheOrConfig.queryHash;
      const explicit = cacheOrConfig.options as
        | (QuerySpec<unknown, unknown, unknown, QueryKey> & { readonly queryKey: QueryKey })
        | undefined;
      nextOptions = (explicit ?? { queryKey: cacheOrConfig.queryKey }) as QueryEntryOptions<TData, TError, TQueryKey>;
      if (client.defaultQueryOptions !== undefined) {
        nextOptions = client.defaultQueryOptions(nextOptions as QuerySpec<unknown, unknown, unknown, QueryKey>) as QueryEntryOptions<
          TData,
          TError,
          TQueryKey
        >;
      }
      seeded = cacheOrConfig.state;
    }
    this.queryKey = nextOptions.queryKey;
    this.#opts = nextOptions;
    this.#state = seeded ?? this.#buildInitialState();
    if (typeof nextOptions.gcTime === "number") {
      this.#gcMs = nextOptions.gcTime;
      this.#hasGc = true;
    }
    this.#syncFetchCount();
    this.scheduleGc();
  }

  #buildInitialState(): QueryEntryState<TData, TError> {
    const seed =
      typeof this.#opts.initialData === "function"
        ? (this.#opts.initialData as () => TData | undefined)()
        : this.#opts.initialData;
    const at =
      seed === undefined
        ? undefined
        : typeof this.#opts.initialDataUpdatedAt === "function"
          ? this.#opts.initialDataUpdatedAt()
          : this.#opts.initialDataUpdatedAt ?? this.#env.clock.now();
    return initialQueryState<TData, TError>(
      seed === undefined ? undefined : { data: seed, dataUpdatedAt: at, status: "success" },
    );
  }

  /** Updates runtime environment reference when a standalone cache attaches to a client. */
  setRuntimeEnv(env: CacheRuntimeEnv): void {
    this.#env = env;
  }

  get state(): QueryEntryState<TData, TError> {
    return this.#state;
  }

  get options(): QuerySpec<TData, TError, unknown, QueryKey> {
    return this.#opts;
  }

  get meta(): QueryMeta | undefined {
    return this.#opts.meta;
  }

  get staleTime(): StaleWindow<unknown, unknown> | undefined {
    return this.#opts.staleTime as StaleWindow<unknown, unknown> | undefined;
  }

  get watcherCount(): number {
    return this.#watchers.size;
  }

  get observerCount(): number {
    return this.#watchers.size;
  }

  getObserversCount(): number {
    return this.#watchers.size;
  }

  /** Alias of `addWatcher` matching TanStack's `Query.addObserver` surface. */
  addObserver(observer: QueryWatcherRef): void {
    this.addWatcher(observer);
  }

  /** Alias of `removeWatcher` matching TanStack's `Query.removeObserver` surface. */
  removeObserver(observer: QueryWatcherRef): void {
    this.removeWatcher(observer);
  }

  isActive(): boolean {
    for (const w of this.#watchers) {
      if (w.isEnabled === undefined || w.isEnabled()) return true;
    }
    return false;
  }

  isDisabled(): boolean {
    return this.#watchers.size > 0 && !this.isActive();
  }

  #syncFetchCount(forceFalse = false): void {
    const fetching = !forceFalse && this.#state.fetchPhase === "fetching";
    if (fetching === this.#counted) return;
    this.#counted = fetching;
    this.#cache.adjustFetchingCount(fetching ? 1 : -1);
  }

  #syncActive(destroyed = false): void {
    const active = !destroyed && (this.#watchers.size > 0 || this.#state.fetchPhase !== "idle");
    if (active === this.#active) return;
    this.#active = active;
    const erased = this as unknown as QueryEntry<unknown, unknown>;
    if (active) this.#cache.markActive(erased);
    else this.#cache.markInactive(erased);
  }

  get promise(): Promise<TData> | undefined {
    return this.#promise;
  }

  setOptions(options: QueryEntryOptions<TData, TError, TQueryKey>): void {
    const prev = this.#opts;
    if (options === prev) return;
    const prevRecord = prev as unknown as Record<string, unknown>;
    const nextRecord = options as unknown as Record<string, unknown>;
    let prevCount = 0;
    for (const k in prevRecord) {
      if (Object.hasOwn(prevRecord, k)) prevCount += 1;
    }
    let nextCount = 0;
    let same = true;
    for (const k in nextRecord) {
      if (!Object.hasOwn(nextRecord, k)) continue;
      nextCount += 1;
      if (same && (!Object.hasOwn(prevRecord, k) || !Object.is(prevRecord[k], nextRecord[k]))) {
        same = false;
      }
    }
    if (same && prevCount === nextCount) return;
    this.#opts = { ...prev, ...options };
    this.updateGcTime(options.gcTime);
  }

  updateGcTime(newGcTime: number | undefined): void {
    if (newGcTime === undefined) return;
    this.#gcMs = this.#hasGc ? Math.max(this.#gcMs, newGcTime) : newGcTime;
    this.#hasGc = true;
  }

  #clearGc(): void {
    this.#cache.cancelEntryGc(this as unknown as QueryEntry<unknown, unknown>);
  }

  scheduleGc(): void {
    if (this.#watchers.size > 0 || !Number.isFinite(this.#gcMs) || this.#env.clock.isServer) {
      this.#clearGc();
      return;
    }
    this.#cache.scheduleEntryGc(this as unknown as QueryEntry<unknown, unknown>, this.#gcMs);
  }

  addWatcher(watcher: QueryWatcherRef): void {
    if (this.#watchers.has(watcher)) return;
    this.#watchers.add(watcher);
    this.#syncActive();
    this.#clearGc();
    this.updateGcTime(watcher.gcTime);
    this.#cache.emit({ type: "observerAdded", query: this as unknown as QueryEntry<unknown, unknown> });
  }

  removeWatcher(watcher: QueryWatcherRef): void {
    if (!this.#watchers.delete(watcher)) return;
    this.#syncActive();
    this.#cache.emit({ type: "observerRemoved", query: this as unknown as QueryEntry<unknown, unknown> });
    if (this.#watchers.size === 0) {
      if (this.#runner && this.#abort?.wasConsumed()) {
        this.cancel({ silent: true, revert: true });
      }
      this.scheduleGc();
    }
  }

  isStale(staleTime?: StaleWindow<TData, TError>): boolean {
    return isEntryStale(
      this.#state,
      staleTime ?? this.#opts.staleTime,
      this.#env.clock.now(),
      this,
    );
  }

  isStaleByTime(staleTime = 0): boolean {
    return isEntryStale(this.#state, staleTime, this.#env.clock.now(), this);
  }

  #notifyUpdated(action: QueryAction<TData, TError>): void {
    if (this.#watchers.size === 0 && !this.#cache.hasListeners()) return;
    const erased = action as QueryAction<unknown, unknown>;
    this.#env.scheduler.batch(() => {
      notifyEach(this.#watchers, (w) => w.onEntryUpdate(erased));
      this.#cache.emit({
        type: "updated",
        query: this as unknown as QueryEntry<unknown, unknown>,
        action: erased,
      });
    });
  }

  #dispatch(action: QueryAction<TData, TError>): void {
    this.#state = reduceQueryState(this.#state, action);
    this.#syncFetchCount();
    this.#syncActive();
    this.#notifyUpdated(action);
    if (action.type !== "fail" && action.type !== "invalidate" && action.type !== "setData") {
      this.#env.onActivity?.();
    }
  }

  setState(next: Partial<QueryEntryState<TData, TError>>): void {
    const fetchPhase = next.fetchStatus ?? next.fetchPhase ?? this.#state.fetchPhase;
    const invalidated = next.isInvalidated ?? next.invalidated ?? this.#state.invalidated;
    this.#state = {
      ...this.#state,
      ...next,
      fetchPhase,
      fetchStatus: fetchPhase,
      invalidated,
      isInvalidated: invalidated,
    };
    this.#syncFetchCount();
    this.#syncActive();
    this.#notifyUpdated({
      type: "setData",
      data: this.#state.data as TData,
      updatedAt: this.#state.dataUpdatedAt,
      structuralSharing: false,
    });
  }

  setData(newData: TData, updatedAt?: number): TData {
    this.#dispatch({
      type: "setData",
      data: newData,
      updatedAt: updatedAt ?? this.#env.clock.now(),
      structuralSharing: this.#opts.structuralSharing ?? true,
    });
    return this.#state.data as TData;
  }

  invalidate(): void {
    if (!this.#state.invalidated) {
      this.#dispatch({ type: "invalidate" });
    }
  }

  reset(): void {
    this.cancel({ silent: true });
    this.#preFetch = undefined;
    const seeded = this.#buildInitialState();
    if (seeded.data !== undefined) {
      this.#state = seeded;
      this.#syncFetchCount();
      this.#syncActive();
      this.#notifyUpdated({ type: "reset" });
      this.#env.onActivity?.();
    } else {
      this.#dispatch({ type: "reset" });
    }
    this.scheduleGc();
  }

  cancel(options?: CancelOptions): void {
    const runner = this.#runner;
    if (!runner) return;
    const prev = this.#preFetch;
    this.#abort?.abort();
    this.#runner = undefined;
    this.#abort = undefined;
    this.#promise = undefined;
    this.#preFetch = undefined;
    runner.cancel(options);
    if (!options?.silent) {
      this.#dispatch(options?.revert && prev ? { type: "cancel", revert: prev } : { type: "cancel" });
    } else {
      this.#state = options?.revert && prev ? prev : reduceQueryState(this.#state, { type: "cancel" });
      this.#syncFetchCount();
      this.#syncActive();
      this.#env.onActivity?.();
    }
    this.scheduleGc();
  }

  continueFetch(): void {
    if (this.#runner && this.#state.fetchPhase === "paused") {
      void this.#runner.continue();
    }
  }

  onFocus(): void {
    notifyEach(this.#watchers, (w) => w.triggerRefetchFromSignal(w.refetchOnFocus, "focus"));
  }

  onReconnect(): void {
    this.continueFetch();
    notifyEach(this.#watchers, (w) => w.triggerRefetchFromSignal(w.refetchOnReconnect, "reconnect"));
  }

  /** Alias of `onReconnect` matching TanStack's `Query.onOnline` name. */
  onOnline(): void {
    this.onReconnect();
  }

  destroy(): void {
    this.#clearGc();
    this.cancel({ silent: true });
    this.#syncFetchCount(true);
    this.#syncActive(true);
    notifyEach(this.#watchers, (w) => w.onEntryDestroy());
    this.#watchers.clear();
  }

  fetch(
    options?: QueryEntryOptions<TData, TError, TQueryKey>,
    fetchOptions?: FetchCallOptions,
  ): Promise<TData> {
    if (options) this.setOptions(options);

    if (this.#state.fetchPhase !== "idle" && this.#promise !== undefined) {
      const cancelRefetch = fetchOptions?.cancelRefetch ?? true;
      if (this.#state.data === undefined || !cancelRefetch) {
        if (this.#state.fetchPhase === "paused" && this.#runner?.canStart()) {
          void this.#runner.continue();
        }
        return this.#promise;
      }
      this.cancel({ silent: true, revert: true });
    }

    const queryFn = this.#opts.queryFn;
    if (
      (queryFn === undefined || queryFn === skipToken) &&
      this.#opts.fetchStrategy?.onFetch === undefined
    ) {
      return Promise.reject(new Error(`Missing queryFn for ${this.queryHash}`));
    }

    const abortHandle = createDemandAbortHandle();
    this.#abort = abortHandle;
    this.#preFetch = this.#state;
    const clientRef = this.#cache.getClient();

    const context: QueryFnContext<TQueryKey> = {
      queryKey: this.queryKey,
      meta: fetchOptions?.meta ?? this.#opts.meta,
      client: clientRef,
      get signal(): AbortSignal {
        return abortHandle.consumeAwareTarget.signal;
      },
      commitChunk: (chunkData: unknown): void => {
        if (this.#abort !== abortHandle) return;
        const action: QueryAction<TData, TError> = {
          type: "setData",
          data: chunkData as TData,
          updatedAt: this.#env.clock.now(),
          structuralSharing: false,
        };
        this.#state = reduceQueryState(this.#state, action);
        this.#notifyUpdated(action);
      },
    };

    const executeQueryFn = (): TData | Promise<TData> => {
      if (queryFn === undefined || queryFn === skipToken) {
        throw new Error(`Missing queryFn for ${this.queryHash}`);
      }
      if (this.#opts.persister !== undefined) {
        return this.#opts.persister(queryFn, context, this);
      }
      return queryFn(context);
    };

    const internalBehavior = this.#opts.fetchStrategy;
    const optionBehavior = this.#opts.behavior;
    const direction = fetchOptions?.direction;
    const runCore = (): TData | Promise<TData> => {
      if (internalBehavior?.onFetch !== undefined) {
        return internalBehavior.onFetch({
          state: this.#state,
          query: this,
          client: clientRef,
          fetchFn: executeQueryFn,
          setData: (d) => {
            this.setData(d);
          },
          get signal() {
            return abortHandle.consumeAwareTarget.signal;
          },
          isAborted: abortHandle.isAborted,
          direction,
        });
      }
      if (optionBehavior?.onFetch !== undefined) {
        const behaviorContext: QueryBehaviorContext = {
          fetchFn: executeQueryFn,
          queryKey: this.queryKey,
          state: this.#state as QueryEntryState<unknown, Error>,
          query: this as unknown as QueryLike<unknown, Error, QueryKey>,
          client: clientRef,
          get signal() {
            return abortHandle.consumeAwareTarget.signal;
          },
          meta: context.meta,
          options: this.#opts as QuerySpec<unknown, Error, unknown, QueryKey>,
          direction,
          setData: (d) => {
            this.setData(d as TData);
          },
        };
        return optionBehavior.onFetch(behaviorContext) as TData | Promise<TData>;
      }
      return executeQueryFn();
    };

    const runner = createTaskRunner<TData, TError>({
      fn: runCore,
      clock: this.#env.clock,
      online: this.#env.online,
      focus: this.#env.focus,
      ...(this.#opts.networkMode !== undefined ? { networkMode: this.#opts.networkMode } : {}),
      ...(this.#opts.retry !== undefined ? { retry: this.#opts.retry } : {}),
      ...(this.#opts.retryDelay !== undefined ? { retryDelay: this.#opts.retryDelay } : {}),
      onFail: (_count, error) => {
        if (this.#runner === runner) this.#dispatch({ type: "fail", error });
      },
      onPause: () => {
        if (this.#runner === runner) this.#dispatch({ type: "pause" });
      },
      onContinue: () => {
        if (this.#runner === runner) this.#dispatch({ type: "continue" });
      },
    });

    this.#runner = runner;
    const structuralSharing = this.#opts.structuralSharing ?? true;
    const promise = runner
      .promise
      .then((data) => {
        if (this.#runner === runner) {
          this.#runner = undefined;
          this.#abort = undefined;
          this.#promise = undefined;
          this.#preFetch = undefined;
          this.#dispatch({ type: "success", data, updatedAt: this.#env.clock.now(), structuralSharing });
          this.#cache.notifySuccess(data, this as unknown as QueryEntry<unknown, Error>);
          this.scheduleGc();
        }
        return data;
      })
      .catch((error) => {
        if (this.#runner === runner) {
          this.#runner = undefined;
          this.#abort = undefined;
          this.#promise = undefined;
          if (isTaskCancelled(error)) {
            if (!error.silent) {
              this.#dispatch(error.revert && this.#preFetch ? { type: "cancel", revert: this.#preFetch } : { type: "cancel" });
            }
          } else {
            this.#dispatch({ type: "error", error: error as TError, updatedAt: this.#env.clock.now() });
            this.#cache.notifyError(error as Error, this as unknown as QueryEntry<unknown, Error>);
          }
          this.#preFetch = undefined;
          this.scheduleGc();
        }
        throw error;
      });

    this.#promise = promise;
    void promise.catch(() => undefined);
    // Watchers read the in-flight promise while applying the fetch state update.
    this.#dispatch({ type: "fetch", meta: fetchOptions?.meta ?? this.#opts.meta ?? null });
    runner.start();
    return promise;
  }
}

export type QueryCacheEvent =
  | { readonly type: "added"; readonly query: QueryEntry<unknown, unknown> }
  | { readonly type: "removed"; readonly query: QueryEntry<unknown, unknown> }
  | { readonly type: "updated"; readonly query: QueryEntry<unknown, unknown>; readonly action: QueryAction<unknown, unknown> }
  | { readonly type: "observerAdded"; readonly query: QueryEntry<unknown, unknown> }
  | { readonly type: "observerRemoved"; readonly query: QueryEntry<unknown, unknown> }
  | { readonly type: "observerOptionsUpdated"; readonly query: QueryEntry<unknown, unknown>; readonly options: unknown }
  | { readonly type: "observerResultsUpdated"; readonly query: QueryEntry<unknown, unknown>; readonly result: unknown };

/** Central repository of deduplicated `QueryEntry` objects. */
export class QueryCache {
  readonly config: QueryCacheConfig;
  readonly #entries = new Map<string, QueryEntry<unknown, unknown>>();
  readonly #byRoot = new Map<string, Set<QueryEntry<unknown, unknown>>>();
  readonly #active = new Set<QueryEntry<unknown, unknown>>();
  readonly #listeners = new Set<(event: QueryCacheEvent) => void>();
  readonly #gcDeadlines = new Map<QueryEntry<unknown, unknown>, number>();
  #gcTimer: ClockTimerHandle | undefined;
  #nextGcAt = Infinity;
  #env: CacheRuntimeEnv;
  #client: QueryClientLike = FALLBACK_CLIENT;
  #fetchingCount = 0;

  constructor(configOrEnv: QueryCacheConfig | CacheRuntimeEnv = {}, envOverride?: CacheRuntimeEnv) {
    if (isEnv(configOrEnv)) {
      this.config = {};
      this.#env = configOrEnv;
    } else {
      this.config = configOrEnv;
      this.#env = envOverride ?? defaultEnv();
    }
  }

  #armGc(now: number, at: number): void {
    this.#gcTimer?.cancel();
    this.#nextGcAt = at;
    this.#gcTimer = this.#env.clock.setTimeout(() => this.#sweepGc(), Math.max(0, at - now));
  }

  #sweepGc(): void {
    this.#gcTimer = undefined;
    this.#nextGcAt = Infinity;
    const now = this.#env.clock.now();
    const due: QueryEntry<unknown, unknown>[] = [];
    let earliest = Infinity;
    for (const [entry, deadline] of this.#gcDeadlines) {
      if (deadline <= now) due.push(entry);
      else if (deadline < earliest) earliest = deadline;
    }
    for (let i = 0; i < due.length; i += 1) {
      const entry = due[i]!;
      this.#gcDeadlines.delete(entry);
      if (entry.watcherCount === 0 && entry.state.fetchPhase === "idle") {
        this.remove(entry);
      }
    }
    if (this.#gcDeadlines.size > 0 && earliest < Infinity && !this.#env.clock.isServer) {
      this.#armGc(this.#env.clock.now(), earliest);
    }
  }

  scheduleEntryGc(entry: QueryEntry<unknown, unknown>, delayMs: number): void {
    if (!Number.isFinite(delayMs) || this.#env.clock.isServer) {
      this.cancelEntryGc(entry);
      return;
    }
    const now = this.#env.clock.now();
    const at = now + Math.max(0, delayMs);
    this.#gcDeadlines.set(entry, at);
    if (this.#gcTimer === undefined || at < this.#nextGcAt) {
      this.#armGc(now, at);
    }
  }

  cancelEntryGc(entry: QueryEntry<unknown, unknown>): void {
    if (!this.#gcDeadlines.delete(entry)) return;
    if (this.#gcDeadlines.size === 0 && this.#gcTimer !== undefined) {
      this.#gcTimer.cancel();
      this.#gcTimer = undefined;
      this.#nextGcAt = Infinity;
    }
  }

  /** Attaches the owning `QueryClient` runtime environment and client handle. */
  bindRuntime(env: CacheRuntimeEnv, client: QueryClientLike): void {
    this.#gcTimer?.cancel();
    this.#gcTimer = undefined;
    this.#nextGcAt = Infinity;
    this.#env = env;
    this.#client = client;
    for (const entry of this.#entries.values()) entry.setRuntimeEnv(env);
    if (this.#gcDeadlines.size > 0 && !env.clock.isServer) {
      let earliest = Infinity;
      for (const deadline of this.#gcDeadlines.values()) {
        if (deadline < earliest) earliest = deadline;
      }
      if (earliest < Infinity) this.#armGc(env.clock.now(), earliest);
    }
  }

  getClient(): QueryClientLike {
    return this.#client;
  }

  get fetchingCount(): number {
    return this.#fetchingCount;
  }

  hasListeners(): boolean {
    return this.#listeners.size > 0;
  }

  /** Alias of `emit` matching TanStack's `QueryCache.notify` surface. */
  notify(event: QueryCacheEvent): void {
    this.emit(event);
  }

  /** Subscribable hook invoked when a listener subscribes. */
  protected onSubscribe(): void {}

  /** Subscribable hook invoked when a listener unsubscribes. */
  protected onUnsubscribe(): void {}

  adjustFetchingCount(delta: number): void {
    this.#fetchingCount += delta;
  }

  markActive(entry: QueryEntry<unknown, unknown>): void {
    this.#active.add(entry);
  }

  markInactive(entry: QueryEntry<unknown, unknown>): void {
    this.#active.delete(entry);
  }

  notifySuccess(data: unknown, entry: QueryEntry<unknown, Error>): void {
    this.config.onSuccess?.(data, entry);
    this.config.onSettled?.(data, null, entry);
  }

  notifyError(error: Error, entry: QueryEntry<unknown, Error>): void {
    this.config.onError?.(error, entry);
    this.config.onSettled?.(undefined, error, entry);
  }

  #index(entry: QueryEntry<unknown, unknown>): void {
    const root = entry.queryKey[0];
    if (typeof root !== "string") return;
    let bucket = this.#byRoot.get(root);
    if (!bucket) {
      bucket = new Set();
      this.#byRoot.set(root, bucket);
    }
    bucket.add(entry);
  }

  #unindex(entry: QueryEntry<unknown, unknown>): void {
    const root = entry.queryKey[0];
    if (typeof root !== "string") return;
    const bucket = this.#byRoot.get(root);
    if (!bucket) return;
    bucket.delete(entry);
    if (bucket.size === 0) this.#byRoot.delete(root);
  }

  emit(event: QueryCacheEvent): void {
    if (this.#listeners.size === 0) return;
    this.#env.scheduler.batch(() => notifyEach(this.#listeners, (l) => notifyManager.wrapNotify(() => l(event))));
  }

  subscribe(listener: (event: QueryCacheEvent) => void): () => void {
    this.#listeners.add(listener);
    this.onSubscribe();
    return () => {
      this.#listeners.delete(listener);
      this.onUnsubscribe();
    };
  }

  get<TData = unknown, TError = Error, TQueryKey extends QueryKey = QueryKey>(queryHash: string): QueryEntry<TData, TError, TQueryKey> | undefined {
    return this.#entries.get(queryHash) as QueryEntry<TData, TError, TQueryKey> | undefined;
  }

  getAll(): readonly QueryEntry<unknown, unknown>[] {
    return [...this.#entries.values()];
  }

  build<TData = unknown, TError = Error, TQueryKey extends QueryKey = QueryKey>(
    options: QuerySpec<TData, TError, unknown, TQueryKey>,
    seededState?: QueryEntryState<TData, TError>,
  ): QueryEntry<TData, TError, TQueryKey> {
    const queryHash = options.queryHash ?? hashQueryKeyByOptions(options.queryKey, options);
    const existing = this.#entries.get(queryHash) as QueryEntry<TData, TError, TQueryKey> | undefined;
    if (existing) {
      if (seededState !== undefined && existing.state.dataUpdatedAt < seededState.dataUpdatedAt) {
        existing.setData(seededState.data as TData, seededState.dataUpdatedAt);
      }
      return existing;
    }
    const created = new QueryEntry<TData, TError, TQueryKey>(this, this.#env, options, queryHash, seededState);
    this.add(created as unknown as QueryEntry<unknown, unknown>);
    return created;
  }

  add(entry: QueryEntry<unknown, unknown>): void {
    if (this.#entries.has(entry.queryHash)) return;
    this.#entries.set(entry.queryHash, entry);
    this.#index(entry);
    this.emit({ type: "added", query: entry });
  }

  remove(entry: QueryEntry<unknown, unknown>): void {
    if (this.#entries.get(entry.queryHash) !== entry) return;
    this.cancelEntryGc(entry);
    entry.destroy();
    this.#entries.delete(entry.queryHash);
    this.#active.delete(entry);
    this.#unindex(entry);
    this.emit({ type: "removed", query: entry });
    this.#env.onActivity?.();
  }

  clear(): void {
    this.#gcTimer?.cancel();
    this.#gcTimer = undefined;
    this.#nextGcAt = Infinity;
    this.#gcDeadlines.clear();
    for (const entry of Array.from(this.#entries.values())) this.remove(entry);
    this.#byRoot.clear();
    this.#active.clear();
    this.#fetchingCount = 0;
  }

  find(filter?: QueryFilter): QueryEntry<unknown, unknown> | undefined {
    return this.#search(filter, true)[0];
  }

  findAll(filter?: QueryFilter): readonly QueryEntry<unknown, unknown>[] {
    if (!filter) return this.getAll();
    return this.#search(filter, false);
  }

  #search(filter: QueryFilter | undefined, firstOnly: boolean): QueryEntry<unknown, unknown>[] {
    const now = this.#env.clock.now();
    if (filter?.queryKey !== undefined && filter.exact === true) {
      const fast = this.#entries.get(serializeKey(filter.queryKey));
      if (fast !== undefined) return matchesQueryFilter(fast, filter, now) ? [fast] : [];
    }
    const rootKey = typeof filter?.queryKey?.[0] === "string" ? filter.queryKey[0] : undefined;
    const candidates =
      rootKey !== undefined
        ? this.#byRoot.get(rootKey)
        : filter?.type === "active"
          ? this.#active
          : this.#entries.values();
    if (!candidates) return [];
    const out: QueryEntry<unknown, unknown>[] = [];
    for (const entry of candidates) {
      if (matchesQueryFilter(entry, filter, now)) {
        out.push(entry);
        if (firstOnly) break;
      }
    }
    return out;
  }

  onFocus(): void {
    if (this.#active.size > 0) this.#env.scheduler.batch(() => notifyEach(this.#active, (e) => e.onFocus()));
  }

  onOnline(): void {
    if (this.#active.size > 0) this.#env.scheduler.batch(() => notifyEach(this.#active, (e) => e.onReconnect()));
  }
}
