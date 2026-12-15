// Single cached query entries and the query cache.
import { shallowEqualRecord } from "@bevelo/runtime/equal";
import { hashQueryKeyByOptions, matchesQueryFilter, serializeKey } from "../../pure/key";
import { isEntryStale } from "../../pure/policy";
import { initialQueryState, reduceQueryState } from "../../pure/state";
import type { QueryAction } from "../../pure/state";
import {
  skipToken,
  type CancelOptions,
  type FetchDirection,
  type QueryCacheConfig,
  type QueryClientLike,
  type QueryEntryState,
  type QueryFilter,
  type QueryFnContext,
  type QueryKey,
  type QueryLike,
  type QueryMeta,
  type QuerySpec,
  type StaleWindow,
} from "../../pure/types";
import type { ClockTimerHandle } from "../drivers";
import { notifyManager } from "../manager/notify";
import { createDemandAbortHandle, createTaskRunner, isTaskCancelled } from "../runner";
import type { TaskRunner } from "../runner";
import { DEFAULT_GC_TIME_MS, defaultEnv, isEnv, notifyEach, type CacheRuntimeEnv } from "./shared";

export interface QueryWatcherRef {
  readonly gcTime: number | undefined;
  isEnabled?(): boolean;
  onEntryUpdate(action: QueryAction<unknown, unknown>): void;
  onSignal(type: "focus" | "reconnect"): void;
}

interface CacheHub {
  env: CacheRuntimeEnv;
  client: QueryClientLike;
  readonly active: Set<QueryEntry<unknown, unknown>>;
  fetching: number;
  readonly gcDeadlines: Map<QueryEntry<unknown, unknown>, number>;
  clearTimer(): void;
  sweep(): void;
  scheduleGc(entry: QueryEntry<unknown, unknown>, delayMs: number): void;
  cancelGc(entry: QueryEntry<unknown, unknown>): void;
}

const cacheHubs = /* @__PURE__ */ new WeakMap<QueryCache, CacheHub>();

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
  readonly #hub: CacheHub;
  #state: QueryEntryState<TData, TError>;
  #options: QueryEntryOptions<TData, TError, TQueryKey>;
  readonly #watchers = new Set<QueryWatcherRef>();
  #run:
    | {
        readonly runner: TaskRunner<TData>;
        readonly abort: ReturnType<typeof createDemandAbortHandle>;
        promise: Promise<TData> | undefined;
        readonly prevState: QueryEntryState<TData, TError>;
      }
    | undefined;
  #gcTimeMs: number | undefined;
  #counted = false;
  #active = false;

  constructor(
    cacheOrConfig:
      | QueryCache
      | {
          readonly client: QueryClientLike & {
            getQueryCache(): QueryCache;
            defaultQueryOptions?<TFn, TErr, TD, TK extends QueryKey>(
              options: QuerySpec<TFn, TErr, TD, TK>,
            ): QuerySpec<TFn, TErr, TD, TK>;
          };
          readonly queryKey: TQueryKey;
          readonly queryHash: string;
          readonly options?: QueryEntryOptions<TData, TError, TQueryKey> | undefined;
          readonly state?: QueryEntryState<TData, TError> | undefined;
        },
    _env?: CacheRuntimeEnv,
    options?: QueryEntryOptions<TData, TError, TQueryKey>,
    queryHash?: string,
    seededState?: QueryEntryState<TData, TError>,
  ) {
    let nextOptions: QueryEntryOptions<TData, TError, TQueryKey>;
    let seeded: QueryEntryState<TData, TError> | undefined;
    if (cacheOrConfig instanceof QueryCache) {
      this.#cache = cacheOrConfig;
      this.queryHash = queryHash!;
      nextOptions = options!;
      seeded = seededState;
    } else {
      const c = cacheOrConfig.client;
      this.#cache = c.getQueryCache();
      this.queryHash = cacheOrConfig.queryHash;
      const base = (cacheOrConfig.options ?? { queryKey: cacheOrConfig.queryKey }) as QueryEntryOptions<TData, TError, TQueryKey>;
      nextOptions = c.defaultQueryOptions
        ? (c.defaultQueryOptions(base as QuerySpec<unknown, unknown, unknown, QueryKey>) as QueryEntryOptions<TData, TError, TQueryKey>)
        : base;
      seeded = cacheOrConfig.state;
    }
    this.#hub = cacheHubs.get(this.#cache)!;
    this.queryKey = nextOptions.queryKey;
    this.#options = nextOptions;
    this.#gcTimeMs = nextOptions.gcTime;
    this.#state = seeded ?? this.#buildInitialState();
    this.#sync();
    this.scheduleGc();
  }

  #now() {
    return this.#hub.env.clock.now();
  }

  #buildInitialState(): QueryEntryState<TData, TError> {
    const opts = this.#options;
    const seed =
      typeof opts.initialData === "function"
        ? (opts.initialData as () => TData | undefined)()
        : opts.initialData;
    const at =
      seed === undefined
        ? undefined
        : typeof opts.initialDataUpdatedAt === "function"
          ? opts.initialDataUpdatedAt()
          : opts.initialDataUpdatedAt ?? this.#now();
    return initialQueryState<TData, TError>(
      seed === undefined ? undefined : { data: seed, dataUpdatedAt: at, status: "success" },
    );
  }

  get state(): QueryEntryState<TData, TError> {
    return this.#state;
  }

  get options(): QuerySpec<TData, TError, unknown, QueryKey> {
    return this.#options;
  }

  get meta(): QueryMeta | undefined {
    return this.#options.meta;
  }

  get staleTime(): StaleWindow<unknown, unknown> | undefined {
    return this.#options.staleTime as StaleWindow<unknown, unknown> | undefined;
  }

  get observerCount() {
    return this.#watchers.size;
  }

  getObserversCount() {
    return this.#watchers.size;
  }

  isActive() {
    for (const w of this.#watchers) {
      if (!w.isEnabled || w.isEnabled()) return true;
    }
    return false;
  }

  isDisabled() {
    return this.#watchers.size > 0 && !this.isActive();
  }

  #sync(off = false) {
    const fetching = !off && this.#state.fetchPhase === "fetching";
    if (fetching !== this.#counted) {
      this.#counted = fetching;
      this.#hub.fetching += fetching ? 1 : -1;
    }
    const active = !off && (this.#watchers.size > 0 || this.#state.fetchPhase !== "idle");
    if (active !== this.#active) {
      this.#active = active;
      const erased = this as unknown as QueryEntry<unknown, unknown>;
      if (active) this.#hub.active.add(erased);
      else this.#hub.active.delete(erased);
    }
  }

  get promise(): Promise<TData> | undefined {
    return this.#run?.promise;
  }

  setOptions(options: QueryEntryOptions<TData, TError, TQueryKey>) {
    if (shallowEqualRecord(this.#options, options)) return;
    this.#options = { ...this.#options, ...options };
    this.updateGcTime(options.gcTime);
  }

  updateGcTime(newGcTime: number | undefined) {
    if (newGcTime !== undefined) {
      this.#gcTimeMs = this.#gcTimeMs === undefined ? newGcTime : Math.max(this.#gcTimeMs, newGcTime);
    }
  }

  scheduleGc() {
    const erased = this as unknown as QueryEntry<unknown, unknown>;
    if (this.#watchers.size > 0) this.#hub.cancelGc(erased);
    else this.#hub.scheduleGc(erased, this.#gcTimeMs ?? DEFAULT_GC_TIME_MS);
  }

  addObserver(observer: QueryWatcherRef) {
    if (this.#watchers.has(observer)) return;
    this.#watchers.add(observer);
    this.#sync();
    this.#hub.cancelGc(this as unknown as QueryEntry<unknown, unknown>);
    this.updateGcTime(observer.gcTime);
    this.#cache.emit({ type: "observerAdded", query: this as unknown as QueryEntry<unknown, unknown> });
  }

  removeObserver(observer: QueryWatcherRef) {
    if (!this.#watchers.delete(observer)) return;
    this.#sync();
    this.#cache.emit({ type: "observerRemoved", query: this as unknown as QueryEntry<unknown, unknown> });
    if (this.#watchers.size === 0) {
      if (this.#run?.abort.wasConsumed()) this.cancel({ silent: true, revert: true });
      this.scheduleGc();
    }
  }

  isStale(staleTime?: StaleWindow<TData, TError>): boolean {
    return isEntryStale(this.#state, staleTime ?? this.#options.staleTime, this.#now(), this);
  }

  isStaleByTime(staleTime = 0): boolean {
    return this.isStale(staleTime);
  }

  #commitSync(action?: QueryAction<TData, TError>) {
    this.#sync();
    if (action !== undefined && (this.#watchers.size > 0 || this.#cache.hasListeners())) {
      const erased = action as QueryAction<unknown, unknown>;
      this.#hub.env.scheduler.batch(() => {
        notifyEach(this.#watchers, (w) => w.onEntryUpdate(erased));
        this.#cache.emit({
          type: "updated",
          query: this as unknown as QueryEntry<unknown, unknown>,
          action: erased,
        });
      });
    }
    if (action === undefined || (action.type !== "fail" && action.type !== "invalidate" && action.type !== "setData")) {
      this.#hub.env.onActivity?.();
    }
  }

  #dispatch(action: QueryAction<TData, TError>) {
    this.#state = reduceQueryState(this.#state, action);
    this.#commitSync(action);
  }

  setState(next: Partial<QueryEntryState<TData, TError>>) {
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
    this.#commitSync({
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
      updatedAt: updatedAt ?? this.#now(),
      structuralSharing: this.#options.structuralSharing ?? true,
    });
    return this.#state.data as TData;
  }

  invalidate() {
    if (!this.#state.invalidated) this.#dispatch({ type: "invalidate" });
  }

  reset() {
    this.cancel({ silent: true });
    this.#state = this.#buildInitialState();
    this.#commitSync({ type: "reset" });
    this.scheduleGc();
  }

  cancel(options?: CancelOptions) {
    const run = this.#run;
    if (!run) return;
    run.abort.abort();
    this.#run = undefined;
    run.runner.cancel(options);
    const action: QueryAction<TData, TError> = options?.revert ? { type: "cancel", revert: run.prevState } : { type: "cancel" };
    this.#state = reduceQueryState(this.#state, action);
    this.#commitSync(options?.silent ? undefined : action);
    this.scheduleGc();
  }

  onFocus() {
    notifyEach(this.#watchers, (w) => w.onSignal("focus"));
  }

  onOnline() {
    if (this.#run && this.#state.fetchPhase === "paused") {
      void this.#run.runner.continue();
    }
    notifyEach(this.#watchers, (w) => w.onSignal("reconnect"));
  }

  destroy() {
    this.#hub.cancelGc(this as unknown as QueryEntry<unknown, unknown>);
    this.cancel({ silent: true });
    this.#sync(true);
    this.#watchers.clear();
  }

  fetch(options?: QueryEntryOptions<TData, TError, TQueryKey>, fetchOptions?: FetchCallOptions): Promise<TData> {
    if (options) this.setOptions(options);

    if (this.#state.fetchPhase !== "idle" && this.#run?.promise !== undefined) {
      if (this.#state.data === undefined || !(fetchOptions?.cancelRefetch ?? true)) {
        if (this.#state.fetchPhase === "paused" && this.#run.runner.canStart()) void this.#run.runner.continue();
        return this.#run.promise;
      }
      this.cancel({ silent: true, revert: true });
    }

    const opts = this.#options;
    const hub = this.#hub;
    const queryFn = opts.queryFn;
    const behavior = opts.fetchStrategy?.onFetch !== undefined ? opts.fetchStrategy : opts.behavior;
    const missingFn = () => new Error(`Missing queryFn: ${this.queryHash}`);
    if ((queryFn === undefined || queryFn === skipToken) && behavior?.onFetch === undefined) {
      return Promise.reject(missingFn());
    }

    const abortHandle = createDemandAbortHandle();
    const prevState = this.#state;
    const meta = fetchOptions?.meta ?? opts.meta;
    const signalOf = () => abortHandle.consumeAwareTarget.signal;
    const context = {
      queryKey: this.queryKey,
      meta,
      client: hub.client,
      get signal() {
        return signalOf();
      },
      commitChunk: (data: unknown) => {
        if (this.#run?.abort === abortHandle) {
          this.#dispatch({ type: "setData", data: data as TData, updatedAt: this.#now(), structuralSharing: false });
        }
      },
    } as QueryFnContext<TQueryKey>;

    const executeQueryFn = (): TData | Promise<TData> => {
      if (queryFn === undefined || queryFn === skipToken) throw missingFn();
      return opts.persister ? opts.persister(queryFn, context, this) : queryFn(context);
    };

    const runCore = (): TData | Promise<TData> => {
      if (behavior?.onFetch === undefined) return executeQueryFn();
      const behaviorContext = Object.assign(Object.create(context) as QueryFnContext<TQueryKey>, {
        state: this.#state,
        query: this as unknown as QueryLike<unknown, Error, QueryKey>,
        fetchFn: executeQueryFn,
        setData: (d: unknown) => {
          this.setData(d as TData);
        },
        isAborted: abortHandle.isAborted,
        direction: fetchOptions?.direction,
        options: opts as QuerySpec<unknown, Error, unknown, QueryKey>,
      });
      return (behavior.onFetch as (ctx: typeof behaviorContext) => TData | Promise<TData>)(behaviorContext);
    };

    const ifCur = (action: QueryAction<TData, TError>) => {
      if (this.#run?.runner === runner) this.#dispatch(action);
    };
    const runner = createTaskRunner<TData, TError>({
      fn: runCore,
      clock: hub.env.clock,
      online: hub.env.online,
      networkMode: opts.networkMode,
      retry: opts.retry,
      retryDelay: opts.retryDelay,
      onFail: (_count, error) => ifCur({ type: "fail", error }),
      onPause: () => ifCur({ type: "pause" }),
      onContinue: () => ifCur({ type: "continue" }),
    });

    const run = { runner, abort: abortHandle, promise: undefined as Promise<TData> | undefined, prevState };
    this.#run = run;
    const cfg = this.#cache.config;
    const promise = runner.promise
      .then((data) => {
        if (this.#run === run) {
          this.#run = undefined;
          this.#dispatch({
            type: "success",
            data,
            updatedAt: this.#now(),
            structuralSharing: opts.structuralSharing ?? true,
          });
          cfg.onSuccess?.(data, this as unknown as QueryEntry<unknown, Error>);
          cfg.onSettled?.(data, null, this as unknown as QueryEntry<unknown, Error>);
          this.scheduleGc();
        }
        return data;
      })
      .catch((error) => {
        if (this.#run === run) {
          this.#run = undefined;
          if (isTaskCancelled(error)) {
            if (!error.silent) {
              this.#dispatch(error.revert ? { type: "cancel", revert: run.prevState } : { type: "cancel" });
            }
          } else {
            this.#dispatch({ type: "error", error: error as TError, updatedAt: this.#now() });
            cfg.onError?.(error as Error, this as unknown as QueryEntry<unknown, Error>);
            cfg.onSettled?.(undefined, error as Error, this as unknown as QueryEntry<unknown, Error>);
          }
          this.scheduleGc();
        }
        throw error;
      });

    run.promise = promise;
    void promise.catch(() => undefined);
    // Watchers read the in-flight promise while applying the fetch state update.
    this.#dispatch({ type: "fetch", meta: meta ?? null });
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
  readonly #listeners = new Set<(event: QueryCacheEvent) => void>();
  readonly #hub: CacheHub;

  constructor(configOrEnv: QueryCacheConfig | CacheRuntimeEnv = {}, envOverride?: CacheRuntimeEnv) {
    let initEnv: CacheRuntimeEnv;
    if (isEnv(configOrEnv)) {
      this.config = {};
      initEnv = configOrEnv;
    } else {
      this.config = configOrEnv;
      initEnv = envOverride ?? defaultEnv();
    }
    let gcTimer: ClockTimerHandle | undefined;
    let nextGcAt = Infinity;
    const clearTimer = () => {
      gcTimer?.cancel();
      gcTimer = undefined;
      nextGcAt = Infinity;
    };
    const arm = (now: number, at: number) => {
      gcTimer?.cancel();
      nextGcAt = at;
      gcTimer = hub.env.clock.setTimeout(sweep, Math.max(0, at - now));
    };
    const sweep = () => {
      clearTimer();
      if (hub.gcDeadlines.size === 0 || hub.env.clock.isServer) return;
      const now = hub.env.clock.now();
      let earliest = Infinity;
      for (const [entry, deadline] of hub.gcDeadlines) {
        if (deadline <= now) {
          hub.gcDeadlines.delete(entry);
          if (entry.observerCount === 0 && entry.state.fetchPhase === "idle") {
            this.remove(entry);
          }
        } else if (deadline < earliest) {
          earliest = deadline;
        }
      }
      if (earliest < Infinity) arm(now, earliest);
    };
    const hub: CacheHub = {
      env: initEnv,
      client: undefined as unknown as QueryClientLike,
      active: new Set(),
      fetching: 0,
      gcDeadlines: new Map(),
      clearTimer,
      sweep,
      scheduleGc: (entry, delayMs) => {
        if (!Number.isFinite(delayMs) || hub.env.clock.isServer) {
          hub.cancelGc(entry);
          return;
        }
        const now = hub.env.clock.now();
        const at = now + Math.max(0, delayMs);
        hub.gcDeadlines.set(entry, at);
        if (at < nextGcAt) arm(now, at);
      },
      cancelGc: (entry) => {
        if (hub.gcDeadlines.delete(entry) && hub.gcDeadlines.size === 0) clearTimer();
      },
    };
    this.#hub = hub;
    cacheHubs.set(this, hub);
  }

  /** Attaches the owning `QueryClient` runtime environment and client handle. */
  bindRuntime(env: CacheRuntimeEnv, client: QueryClientLike) {
    this.#hub.env = env;
    this.#hub.client = client;
    this.#hub.sweep();
  }

  get fetchingCount() {
    return this.#hub.fetching;
  }

  hasListeners() {
    return this.#listeners.size > 0;
  }

  /** Alias of `emit` matching TanStack's `QueryCache.notify` surface. */
  notify(event: QueryCacheEvent) {
    this.emit(event);
  }

  /** Subscribable hook invoked when a listener subscribes. */
  protected onSubscribe() {}

  /** Subscribable hook invoked when a listener unsubscribes. */
  protected onUnsubscribe() {}

  #index(entry: QueryEntry<unknown, unknown>, add: boolean) {
    const root = entry.queryKey[0];
    if (typeof root !== "string") return;
    let bucket = this.#byRoot.get(root);
    if (add) {
      if (!bucket) this.#byRoot.set(root, (bucket = new Set()));
      bucket.add(entry);
    } else if (bucket) {
      bucket.delete(entry);
      if (bucket.size === 0) this.#byRoot.delete(root);
    }
  }

  emit(event: QueryCacheEvent) {
    if (this.#listeners.size === 0) return;
    this.#hub.env.scheduler.batch(() => notifyEach(this.#listeners, (l) => notifyManager.wrapNotify(() => l(event))));
  }

  subscribe(listener: (event: QueryCacheEvent) => void) {
    this.#listeners.add(listener);
    this.onSubscribe();
    return () => {
      this.#listeners.delete(listener);
      this.onUnsubscribe();
    };
  }

  get<TData = unknown, TError = Error, TQueryKey extends QueryKey = QueryKey>(
    queryHash: string,
  ): QueryEntry<TData, TError, TQueryKey> | undefined {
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
    const created = new QueryEntry<TData, TError, TQueryKey>(this, undefined, options, queryHash, seededState);
    this.add(created as unknown as QueryEntry<unknown, unknown>);
    return created;
  }

  add(entry: QueryEntry<unknown, unknown>) {
    if (this.#entries.has(entry.queryHash)) return;
    this.#entries.set(entry.queryHash, entry);
    this.#index(entry, true);
    this.emit({ type: "added", query: entry });
  }

  remove(entry: QueryEntry<unknown, unknown>) {
    if (this.#entries.get(entry.queryHash) !== entry) return;
    entry.destroy();
    this.#entries.delete(entry.queryHash);
    this.#hub.active.delete(entry);
    this.#index(entry, false);
    this.emit({ type: "removed", query: entry });
    this.#hub.env.onActivity?.();
  }

  clear() {
    this.#hub.clearTimer();
    this.#hub.gcDeadlines.clear();
    for (const entry of this.#entries.values()) this.remove(entry);
  }

  find(filter?: QueryFilter) {
    return this.#search(filter, true)[0];
  }

  findAll(filter?: QueryFilter): readonly QueryEntry<unknown, unknown>[] {
    return filter ? this.#search(filter, false) : this.getAll();
  }

  #search(filter: QueryFilter | undefined, firstOnly: boolean) {
    const now = this.#hub.env.clock.now();
    if (filter?.queryKey && filter.exact) {
      const fast = this.#entries.get(serializeKey(filter.queryKey));
      if (fast !== undefined) return matchesQueryFilter(fast, filter, now) ? [fast] : [];
    }
    const rootKey = typeof filter?.queryKey?.[0] === "string" ? filter.queryKey[0] : undefined;
    const candidates =
      rootKey !== undefined
        ? this.#byRoot.get(rootKey)
        : filter?.type === "active"
          ? this.#hub.active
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

  #forActive(fn: (entry: QueryEntry<unknown, unknown>) => void) {
    if (this.#hub.active.size > 0) this.#hub.env.scheduler.batch(() => notifyEach(this.#hub.active, fn));
  }

  onFocus() {
    this.#forActive((e) => e.onFocus());
  }

  onOnline() {
    this.#forActive((e) => e.onOnline());
  }
}
