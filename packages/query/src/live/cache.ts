// QueryCache, QueryEntry, MutationCache, and MutationEntry with deduplication, GC, and serial scopes.
import { matchesMutationFilter, matchesQueryFilter, serializeKey } from "../pure/key";
import { isEntryStale } from "../pure/policy";
import {
  initialMutationState,
  initialQueryState,
  reduceMutationState,
  reduceQueryState,
} from "../pure/state";
import type { MutationAction, QueryAction } from "../pure/state";
import {
  skipToken,
  type FetchDirection,
  type MutationEntryState,
  type MutationFilter,
  type MutationSpec,
  type QueryEntryState,
  type QueryFilter,
  type InfiniteQueryFnContext,
  type QueryKey,
  type QueryMeta,
  type QuerySpec,
  type RefetchTrigger,
  type StaleWindow,
} from "../pure/types";
import type { BatchScheduler, ClockDriver, ClockTimerHandle, SignalSource } from "./drivers";
import { createDemandAbortHandle, createTaskRunner, isTaskCancelled } from "./runner";
import type { TaskRunner } from "./runner";

export const DEFAULT_GC_TIME_MS = 5 * 60_000;

export interface QueryWatcherRef {
  readonly staleTime: StaleWindow<unknown, unknown> | undefined;
  readonly gcTime: number | undefined;
  readonly refetchOnFocus: RefetchTrigger | undefined;
  readonly refetchOnReconnect: RefetchTrigger | undefined;
  onEntryUpdate(action: QueryAction<unknown, unknown>): void;
  onEntryDestroy(): void;
  triggerRefetchFromSignal(trigger: RefetchTrigger | undefined, forceType: "focus" | "reconnect"): void;
}

export interface CacheRuntimeEnv {
  readonly clock: ClockDriver;
  readonly online: SignalSource<boolean>;
  readonly focus: SignalSource<boolean>;
  readonly scheduler: BatchScheduler;
  readonly onActivity?: () => void;
}

export interface FetchBehavior<TData = unknown> {
  readonly onFetch?: (context: {
    readonly state: QueryEntryState<TData, unknown>;
    readonly fetchFn: () => TData | Promise<TData>;
    readonly setData: (data: TData) => void;
    readonly signal: AbortSignal;
    readonly pageParam?: unknown;
    readonly direction?: FetchDirection | undefined;
  }) => Promise<TData> | TData;
}

export interface FetchCallOptions {
  readonly cancelRefetch?: boolean | undefined;
  readonly meta?: QueryMeta | undefined;
  readonly direction?: FetchDirection | undefined;
  readonly pageParam?: unknown;
  readonly behavior?: FetchBehavior<unknown> | undefined;
}

/** Single cached query instance managed by `QueryCache`. */
export class QueryEntry<TData = unknown, TError = Error> {
  readonly queryKey: QueryKey;
  readonly queryHash: string;
  private readonly cache: QueryCache;
  private readonly env: CacheRuntimeEnv;
  private stateValue: QueryEntryState<TData, TError>;
  private optionsValue: QuerySpec<TData, TError, unknown, QueryKey>;
  private readonly watchers = new Set<QueryWatcherRef>();
  private runner: TaskRunner<TData> | undefined;
  private abortHandle: ReturnType<typeof createDemandAbortHandle> | undefined;
  private activePromise: Promise<TData> | undefined;
  private preFetchState: QueryEntryState<TData, TError> | undefined;
  private gcTimer: ClockTimerHandle | undefined;
  private gcMs = DEFAULT_GC_TIME_MS;
  private hasExplicitGc = false;
  private countedFetching = false;
  private inActiveSet = false;

  constructor(
    cache: QueryCache,
    env: CacheRuntimeEnv,
    options: QuerySpec<TData, TError, unknown, QueryKey>,
    queryHash: string,
    seededState?: QueryEntryState<TData, TError>,
  ) {
    this.cache = cache;
    this.env = env;
    this.queryKey = options.queryKey;
    this.queryHash = queryHash;
    this.optionsValue = options;

    if (seededState !== undefined) {
      this.stateValue = seededState;
    } else {
      const seedData =
        typeof options.initialData === "function"
          ? (options.initialData as () => TData | undefined)()
          : options.initialData;
      const seedUpdatedAt =
        seedData === undefined
          ? undefined
          : typeof options.initialDataUpdatedAt === "function"
            ? options.initialDataUpdatedAt()
            : options.initialDataUpdatedAt ?? this.env.clock.now();
      this.stateValue = initialQueryState<TData, TError>(
        seedData === undefined
          ? undefined
          : { data: seedData, dataUpdatedAt: seedUpdatedAt, status: "success" },
      );
    }

    if (typeof options.gcTime === "number") {
      this.gcMs = options.gcTime;
      this.hasExplicitGc = true;
    }
    this.syncFetchingCount();
    this.scheduleGc();
  }

  get state(): QueryEntryState<TData, TError> {
    return this.stateValue;
  }

  get options(): QuerySpec<TData, TError, unknown, QueryKey> {
    return this.optionsValue;
  }

  get staleTime(): StaleWindow<unknown, unknown> | undefined {
    return this.optionsValue.staleTime as StaleWindow<unknown, unknown> | undefined;
  }

  get watcherCount(): number {
    return this.watchers.size;
  }

  get observerCount(): number {
    return this.watchers.size;
  }

  private syncFetchingCount(forceFalse = false): void {
    const isFetching = !forceFalse && this.stateValue.fetchPhase === "fetching";
    if (isFetching === this.countedFetching) return;
    this.countedFetching = isFetching;
    this.cache.adjustFetchingCount(isFetching ? 1 : -1);
  }

  private syncActiveMembership(destroyed = false): void {
    const active = !destroyed && (this.watchers.size > 0 || this.stateValue.fetchPhase !== "idle");
    if (active === this.inActiveSet) return;
    this.inActiveSet = active;
    if (active) {
      this.cache.markActive(this as unknown as QueryEntry<unknown, unknown>);
    } else {
      this.cache.markInactive(this as unknown as QueryEntry<unknown, unknown>);
    }
  }

  get promise(): Promise<TData> | undefined {
    return this.activePromise;
  }

  setOptions(options: QuerySpec<TData, TError, unknown, QueryKey>): void {
    const prev = this.optionsValue;
    if (
      options === prev ||
      (prev.queryFn === options.queryFn &&
        prev.staleTime === options.staleTime &&
        prev.gcTime === options.gcTime &&
        prev.retry === options.retry &&
        prev.retryDelay === options.retryDelay &&
        prev.networkMode === options.networkMode &&
        prev.structuralSharing === options.structuralSharing &&
        prev.meta === options.meta)
    ) {
      return;
    }
    this.optionsValue = { ...prev, ...options };
    this.updateGcTime(options.gcTime);
  }

  updateGcTime(newGcTime: number | undefined): void {
    if (newGcTime === undefined) return;
    if (!this.hasExplicitGc) {
      this.gcMs = newGcTime;
      this.hasExplicitGc = true;
    } else {
      this.gcMs = Math.max(this.gcMs, newGcTime);
    }
  }

  private clearGcTimer(): void {
    if (this.gcTimer !== undefined) {
      this.gcTimer.cancel();
      this.gcTimer = undefined;
    }
  }

  scheduleGc(): void {
    this.clearGcTimer();
    if (this.watchers.size > 0) return;
    if (!Number.isFinite(this.gcMs) || this.gcMs === Infinity) return;
    if (this.env.clock.isServer) return;
    this.gcTimer = this.env.clock.setTimeout(() => {
      this.gcTimer = undefined;
      if (this.watchers.size === 0 && this.stateValue.fetchPhase === "idle") {
        this.cache.remove(this as unknown as QueryEntry<unknown, unknown>);
      }
    }, this.gcMs);
  }

  addWatcher(watcher: QueryWatcherRef): void {
    if (this.watchers.has(watcher)) return;
    this.watchers.add(watcher);
    this.syncActiveMembership();
    this.clearGcTimer();
    this.updateGcTime(watcher.gcTime);
    this.cache.emit({ type: "watcherAdded", query: this as unknown as QueryEntry<unknown, unknown> });
  }

  removeWatcher(watcher: QueryWatcherRef): void {
    if (!this.watchers.delete(watcher)) return;
    this.syncActiveMembership();
    this.cache.emit({ type: "watcherRemoved", query: this as unknown as QueryEntry<unknown, unknown> });
    if (this.watchers.size === 0) {
      if (this.runner && this.abortHandle?.wasConsumed()) {
        this.cancel({ silent: true, revert: true });
      }
      this.scheduleGc();
    }
  }

  isStale(staleTime: StaleWindow<TData, TError> | undefined): boolean {
    return isEntryStale(this.stateValue, staleTime ?? this.optionsValue.staleTime, this.env.clock.now());
  }

  private dispatch(action: QueryAction<TData, TError>): void {
    this.stateValue = reduceQueryState(this.stateValue, action);
    this.syncFetchingCount();
    this.syncActiveMembership();
    if (this.watchers.size > 0 || this.cache.hasListeners) {
      this.env.scheduler.batch(() => {
        if (this.watchers.size === 1) {
          const watcher = this.watchers.values().next().value;
          watcher?.onEntryUpdate(action as QueryAction<unknown, unknown>);
        } else if (this.watchers.size > 1) {
          for (const watcher of Array.from(this.watchers)) {
            watcher.onEntryUpdate(action as QueryAction<unknown, unknown>);
          }
        }
        this.cache.emit({
          type: "updated",
          query: this as unknown as QueryEntry<unknown, unknown>,
          action: action as QueryAction<unknown, unknown>,
        });
      });
    }
    if (action.type === "fetch" || action.type === "success" || action.type === "error" || action.type === "cancel" || action.type === "pause" || action.type === "continue") {
      this.env.onActivity?.();
    }
  }

  setData(newData: TData, updatedAt?: number): TData {
    const structuralSharing = this.optionsValue.structuralSharing !== false;
    this.dispatch({
      type: "setData",
      data: newData,
      updatedAt: updatedAt ?? this.env.clock.now(),
      structuralSharing,
    });
    return this.stateValue.data as TData;
  }

  invalidate(): void {
    if (!this.stateValue.invalidated) {
      this.dispatch({ type: "invalidate" });
    }
  }

  cancel(options?: { readonly silent?: boolean | undefined; readonly revert?: boolean | undefined }): void {
    const runner = this.runner;
    if (!runner) return;
    const prev = this.preFetchState;
    this.abortHandle?.abort();
    this.runner = undefined;
    this.abortHandle = undefined;
    this.activePromise = undefined;
    this.preFetchState = undefined;
    runner.cancel({
      ...(options?.silent !== undefined ? { silent: options.silent } : {}),
      ...(options?.revert !== undefined ? { revert: options.revert } : {}),
    });
    if (!options?.silent) {
      this.dispatch(options?.revert && prev ? { type: "cancel", revert: prev } : { type: "cancel" });
    } else if (options?.revert && prev) {
      this.stateValue = prev;
      this.syncFetchingCount();
      this.syncActiveMembership();
      this.env.onActivity?.();
    } else {
      this.stateValue = reduceQueryState(this.stateValue, { type: "cancel" });
      this.syncFetchingCount();
      this.syncActiveMembership();
      this.env.onActivity?.();
    }
    this.scheduleGc();
  }

  continueFetch(): void {
    if (this.runner && this.stateValue.fetchPhase === "paused") {
      void this.runner.continue();
    }
  }

  onFocus(): void {
    for (const watcher of Array.from(this.watchers)) {
      watcher.triggerRefetchFromSignal(watcher.refetchOnFocus, "focus");
    }
  }

  onReconnect(): void {
    this.continueFetch();
    for (const watcher of Array.from(this.watchers)) {
      watcher.triggerRefetchFromSignal(watcher.refetchOnReconnect, "reconnect");
    }
  }

  destroy(): void {
    this.clearGcTimer();
    this.cancel({ silent: true });
    this.syncFetchingCount(true);
    this.syncActiveMembership(true);
    if (this.watchers.size === 1) {
      this.watchers.values().next().value?.onEntryDestroy();
    } else if (this.watchers.size > 1) {
      for (const watcher of Array.from(this.watchers)) {
        watcher.onEntryDestroy();
      }
    }
    this.watchers.clear();
  }

  fetch(
    options?: QuerySpec<TData, TError, unknown, QueryKey>,
    fetchOptions?: FetchCallOptions,
  ): Promise<TData> {
    if (options) {
      this.setOptions(options);
    }

    if (this.stateValue.fetchPhase !== "idle" && this.activePromise !== undefined) {
      const canRevert = this.stateValue.data !== undefined && (fetchOptions?.cancelRefetch ?? true);
      if (!canRevert || !(fetchOptions?.cancelRefetch ?? true)) {
        if (this.stateValue.fetchPhase === "paused" && this.runner?.canStart()) {
          void this.runner.continue();
        }
        return this.activePromise;
      }
      this.cancel({ silent: true, revert: true });
    }

    const queryFn = this.optionsValue.queryFn;
    if (queryFn === undefined || queryFn === skipToken) {
      if (fetchOptions?.behavior?.onFetch === undefined) {
        return Promise.reject(new Error(`Missing queryFn for ${this.queryHash}`));
      }
    }

    const abortHandle = createDemandAbortHandle();
    this.abortHandle = abortHandle;
    this.preFetchState = this.stateValue;

    const context: InfiniteQueryFnContext<QueryKey, unknown> = {
      queryKey: this.queryKey,
      meta: fetchOptions?.meta ?? this.optionsValue.meta,
      pageParam: fetchOptions?.pageParam,
      direction: fetchOptions?.direction,
      get signal(): AbortSignal {
        return abortHandle.consumeAwareTarget.signal;
      },
      commitChunk: (chunkData: unknown): void => {
        if (this.abortHandle !== abortHandle) return;
        const structuralSharing = this.optionsValue.structuralSharing !== false;
        const action: QueryAction<TData, TError> = {
          type: "setData",
          data: chunkData as TData,
          updatedAt: this.env.clock.now(),
          structuralSharing,
        };
        this.stateValue = reduceQueryState(this.stateValue, action);
        if (this.watchers.size > 0 || this.cache.hasListeners) {
          const erasedAction = action as QueryAction<unknown, unknown>;
          this.env.scheduler.batch(() => {
            if (this.watchers.size === 1) {
              this.watchers.values().next().value?.onEntryUpdate(erasedAction);
            } else if (this.watchers.size > 1) {
              for (const watcher of Array.from(this.watchers)) {
                watcher.onEntryUpdate(erasedAction);
              }
            }
            this.cache.emit({
              type: "updated",
              query: this as unknown as QueryEntry<unknown, unknown>,
              action: erasedAction,
            });
          });
        }
      },
    };

    const runQueryFn = (): TData | Promise<TData> => {
      if (queryFn === undefined || queryFn === skipToken) {
        throw new Error(`Missing queryFn for ${this.queryHash}`);
      }
      return queryFn(context);
    };

    const runCore = (): TData | Promise<TData> => {
      if (fetchOptions?.behavior?.onFetch) {
        return fetchOptions.behavior.onFetch({
          state: this.stateValue as QueryEntryState<unknown, unknown>,
          fetchFn: runQueryFn,
          setData: (d) => {
            this.setData(d as TData);
          },
          signal: abortHandle.consumeAwareTarget.signal,
          pageParam: fetchOptions.pageParam,
          direction: fetchOptions.direction,
        }) as TData | Promise<TData>;
      }
      return runQueryFn();
    };

    this.dispatch({ type: "fetch", meta: fetchOptions?.meta ?? this.optionsValue.meta ?? null });

    const runner = createTaskRunner<TData, TError>({
      fn: runCore,
      clock: this.env.clock,
      online: this.env.online,
      focus: this.env.focus,
      ...(this.optionsValue.networkMode !== undefined ? { networkMode: this.optionsValue.networkMode } : {}),
      ...(this.optionsValue.retry !== undefined ? { retry: this.optionsValue.retry } : {}),
      ...(this.optionsValue.retryDelay !== undefined ? { retryDelay: this.optionsValue.retryDelay } : {}),
      onFail: (_count, error) => {
        if (this.runner !== runner) return;
        this.dispatch({ type: "fail", error });
      },
      onPause: () => {
        if (this.runner !== runner) return;
        this.dispatch({ type: "pause" });
      },
      onContinue: () => {
        if (this.runner !== runner) return;
        this.dispatch({ type: "continue" });
      },
      onCancel: () => {
        // Handled by `cancel()`.
      },
    });

    this.runner = runner;
    const structuralSharing = this.optionsValue.structuralSharing !== false;
    const promise = runner
      .start()
      .then((data) => {
        if (this.runner === runner) {
          this.runner = undefined;
          this.abortHandle = undefined;
          this.activePromise = undefined;
          this.preFetchState = undefined;
          this.dispatch({
            type: "success",
            data,
            updatedAt: this.env.clock.now(),
            structuralSharing,
          });
          this.scheduleGc();
        }
        return data;
      })
      .catch((error) => {
        if (this.runner === runner) {
          this.runner = undefined;
          this.abortHandle = undefined;
          this.activePromise = undefined;
          if (isTaskCancelled(error)) {
            if (!error.silent) {
              this.dispatch(error.revert && this.preFetchState ? { type: "cancel", revert: this.preFetchState } : { type: "cancel" });
            }
          } else {
            this.dispatch({
              type: "error",
              error: error as TError,
              updatedAt: this.env.clock.now(),
            });
          }
          this.preFetchState = undefined;
          this.scheduleGc();
        }
        throw error;
      });

    this.activePromise = promise;
    // Prevent unhandled rejection noise when caller only awaits via snapshot/status.
    void promise.catch(() => undefined);
    return promise;
  }
}

export type QueryCacheEvent =
  | { readonly type: "added"; readonly query: QueryEntry<unknown, unknown> }
  | { readonly type: "removed"; readonly query: QueryEntry<unknown, unknown> }
  | { readonly type: "updated"; readonly query: QueryEntry<unknown, unknown>; readonly action: QueryAction<unknown, unknown> }
  | { readonly type: "watcherAdded"; readonly query: QueryEntry<unknown, unknown> }
  | { readonly type: "watcherRemoved"; readonly query: QueryEntry<unknown, unknown> }
  | { readonly type: "watcherUpdated"; readonly query: QueryEntry<unknown, unknown> };

/** Central repository of deduplicated `QueryEntry` objects. */
export class QueryCache {
  private readonly entries = new Map<string, QueryEntry<unknown, unknown>>();
  private readonly entriesByRoot = new Map<string, Set<QueryEntry<unknown, unknown>>>();
  private readonly activeEntries = new Set<QueryEntry<unknown, unknown>>();
  private readonly listeners = new Set<(event: QueryCacheEvent) => void>();
  private readonly env: CacheRuntimeEnv;
  private fetchingCountValue = 0;

  constructor(env: CacheRuntimeEnv) {
    this.env = env;
  }

  get fetchingCount(): number {
    return this.fetchingCountValue;
  }

  get hasListeners(): boolean {
    return this.listeners.size > 0;
  }

  adjustFetchingCount(delta: number): void {
    this.fetchingCountValue += delta;
  }

  markActive(entry: QueryEntry<unknown, unknown>): void {
    this.activeEntries.add(entry);
  }

  markInactive(entry: QueryEntry<unknown, unknown>): void {
    this.activeEntries.delete(entry);
  }

  private indexEntry(entry: QueryEntry<unknown, unknown>): void {
    const root = entry.queryKey[0];
    if (typeof root !== "string") return;
    let bucket = this.entriesByRoot.get(root);
    if (!bucket) {
      bucket = new Set();
      this.entriesByRoot.set(root, bucket);
    }
    bucket.add(entry);
  }

  private unindexEntry(entry: QueryEntry<unknown, unknown>): void {
    const root = entry.queryKey[0];
    if (typeof root !== "string") return;
    const bucket = this.entriesByRoot.get(root);
    if (!bucket) return;
    bucket.delete(entry);
    if (bucket.size === 0) {
      this.entriesByRoot.delete(root);
    }
  }

  emit(event: QueryCacheEvent): void {
    if (this.listeners.size === 0) return;
    this.env.scheduler.batch(() => {
      if (this.listeners.size === 1) {
        this.listeners.values().next().value?.(event);
      } else {
        for (const listener of Array.from(this.listeners)) {
          listener(event);
        }
      }
    });
  }

  subscribe(listener: (event: QueryCacheEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  get<TData = unknown, TError = Error>(queryHash: string): QueryEntry<TData, TError> | undefined {
    return this.entries.get(queryHash) as QueryEntry<TData, TError> | undefined;
  }

  getAll(): readonly QueryEntry<unknown, unknown>[] {
    return [...this.entries.values()];
  }

  build<TData = unknown, TError = Error>(
    options: QuerySpec<TData, TError, unknown, QueryKey>,
    seededState?: QueryEntryState<TData, TError>,
  ): QueryEntry<TData, TError> {
    const queryHash = serializeKey(options.queryKey);
    const existing = this.entries.get(queryHash) as QueryEntry<TData, TError> | undefined;
    if (existing) {
      if (seededState !== undefined && existing.state.dataUpdatedAt < seededState.dataUpdatedAt) {
        existing.setData(seededState.data as TData, seededState.dataUpdatedAt);
      }
      return existing;
    }
    const created = new QueryEntry<TData, TError>(this, this.env, options, queryHash, seededState);
    const erased = created as unknown as QueryEntry<unknown, unknown>;
    this.entries.set(queryHash, erased);
    this.indexEntry(erased);
    this.emit({ type: "added", query: erased });
    return created;
  }

  add(entry: QueryEntry<unknown, unknown>): void {
    if (this.entries.has(entry.queryHash)) return;
    this.entries.set(entry.queryHash, entry);
    this.indexEntry(entry);
    this.emit({ type: "added", query: entry });
  }

  remove(entry: QueryEntry<unknown, unknown>): void {
    const current = this.entries.get(entry.queryHash);
    if (current !== entry) return;
    entry.destroy();
    this.entries.delete(entry.queryHash);
    this.activeEntries.delete(entry);
    this.unindexEntry(entry);
    this.emit({ type: "removed", query: entry });
    this.env.onActivity?.();
  }

  clear(): void {
    for (const entry of Array.from(this.entries.values())) {
      this.remove(entry);
    }
    this.entriesByRoot.clear();
    this.activeEntries.clear();
    this.fetchingCountValue = 0;
  }

  find(filter?: QueryFilter): QueryEntry<unknown, unknown> | undefined {
    const now = this.env.clock.now();
    if (filter?.queryKey !== undefined && filter.exact === true) {
      const exactHash = serializeKey(filter.queryKey);
      const entry = this.entries.get(exactHash);
      if (!entry) return undefined;
      return matchesQueryFilter(entry, filter, now, exactHash) ? entry : undefined;
    }

    const rootKey =
      filter?.queryKey !== undefined && typeof filter.queryKey[0] === "string"
        ? filter.queryKey[0]
        : undefined;
    const candidates =
      rootKey !== undefined
        ? this.entriesByRoot.get(rootKey)
        : filter?.type === "active"
          ? this.activeEntries
          : this.entries.values();
    if (!candidates) return undefined;

    for (const entry of candidates) {
      if (matchesQueryFilter(entry, filter, now)) {
        return entry;
      }
    }
    return undefined;
  }

  findAll(filter?: QueryFilter): readonly QueryEntry<unknown, unknown>[] {
    if (!filter) return [...this.entries.values()];
    const now = this.env.clock.now();
    if (filter.queryKey !== undefined && filter.exact === true) {
      const exactHash = serializeKey(filter.queryKey);
      const entry = this.entries.get(exactHash);
      if (!entry) return [];
      return matchesQueryFilter(entry, filter, now, exactHash) ? [entry] : [];
    }

    const rootKey = typeof filter.queryKey?.[0] === "string" ? filter.queryKey[0] : undefined;
    const candidates =
      rootKey !== undefined
        ? this.entriesByRoot.get(rootKey)
        : filter.type === "active"
          ? this.activeEntries
          : this.entries.values();
    if (!candidates) return [];

    const out: QueryEntry<unknown, unknown>[] = [];
    for (const entry of candidates) {
      if (matchesQueryFilter(entry, filter, now)) {
        out.push(entry);
      }
    }
    return out;
  }

  onFocus(): void {
    if (this.activeEntries.size === 0) return;
    this.env.scheduler.batch(() => {
      if (this.activeEntries.size === 1) {
        this.activeEntries.values().next().value?.onFocus();
        return;
      }
      for (const entry of Array.from(this.activeEntries)) {
        entry.onFocus();
      }
    });
  }

  onOnline(): void {
    if (this.activeEntries.size === 0) return;
    this.env.scheduler.batch(() => {
      if (this.activeEntries.size === 1) {
        this.activeEntries.values().next().value?.onReconnect();
        return;
      }
      for (const entry of Array.from(this.activeEntries)) {
        entry.onReconnect();
      }
    });
  }
}

export interface MutationObserverListener<TData = unknown, TError = Error, TVariables = void, TContext = unknown> {
  onMutationUpdate(action: MutationAction<TData, TError, TVariables, TContext>): void;
}

/** Single mutation invocation tracked in `MutationCache`. */
export class MutationEntry<TData = unknown, TError = Error, TVariables = void, TContext = unknown> {
  readonly mutationId: number;
  readonly mutationHash: string | undefined;
  readonly options: MutationSpec<TData, TError, TVariables, TContext>;
  private readonly cache: MutationCache;
  private readonly env: CacheRuntimeEnv;
  private stateValue: MutationEntryState<TData, TError, TVariables, TContext>;
  private readonly watchers = new Set<MutationObserverListener<TData, TError, TVariables, TContext>>();
  private runner: TaskRunner<TData> | undefined;
  private gcTimer: ClockTimerHandle | undefined;
  private countedPending = false;

  constructor(
    cache: MutationCache,
    env: CacheRuntimeEnv,
    mutationId: number,
    options: MutationSpec<TData, TError, TVariables, TContext>,
    seededState?: MutationEntryState<TData, TError, TVariables, TContext>,
  ) {
    this.cache = cache;
    this.env = env;
    this.mutationId = mutationId;
    this.mutationHash = options.mutationKey !== undefined ? serializeKey(options.mutationKey) : undefined;
    this.options = options;
    this.stateValue = seededState ?? initialMutationState<TData, TError, TVariables, TContext>();
    this.syncMutatingCount();
  }

  syncMutatingCount(forceFalse = false): void {
    const isPending = !forceFalse && this.stateValue.status === "pending";
    if (isPending === this.countedPending) return;
    this.countedPending = isPending;
    this.cache.adjustMutatingCount(isPending ? 1 : -1);
  }

  get state(): MutationEntryState<TData, TError, TVariables, TContext> {
    return this.stateValue;
  }

  addWatcher(listener: MutationObserverListener<TData, TError, TVariables, TContext>): void {
    this.watchers.add(listener);
    if (this.gcTimer !== undefined) {
      this.gcTimer.cancel();
      this.gcTimer = undefined;
    }
  }

  removeWatcher(listener: MutationObserverListener<TData, TError, TVariables, TContext>): void {
    this.watchers.delete(listener);
    this.scheduleGc();
  }

  scheduleGc(): void {
    if (this.gcTimer !== undefined) {
      this.gcTimer.cancel();
      this.gcTimer = undefined;
    }
    if (this.watchers.size > 0 || this.env.clock.isServer) return;
    const gcMs = this.options.gcTime ?? DEFAULT_GC_TIME_MS;
    if (!Number.isFinite(gcMs) || gcMs === Infinity) return;
    this.gcTimer = this.env.clock.setTimeout(() => {
      this.gcTimer = undefined;
      if (this.watchers.size === 0 && this.stateValue.status !== "pending") {
        this.cache.remove(this as unknown as MutationEntry<unknown, unknown, unknown, unknown>);
      }
    }, gcMs);
  }

  private dispatch(action: MutationAction<TData, TError, TVariables, TContext>): void {
    this.stateValue = reduceMutationState(this.stateValue, action);
    this.syncMutatingCount();
    if (this.watchers.size > 0 || this.cache.hasListeners) {
      this.env.scheduler.batch(() => {
        if (this.watchers.size === 1) {
          this.watchers.values().next().value?.onMutationUpdate(action);
        } else if (this.watchers.size > 1) {
          for (const listener of Array.from(this.watchers)) {
            listener.onMutationUpdate(action);
          }
        }
        this.cache.emit({
          type: "updated",
          mutation: this as unknown as MutationEntry<unknown, unknown, unknown, unknown>,
          action: action as MutationAction<unknown, unknown, unknown, unknown>,
        });
      });
    }
    this.env.onActivity?.();
  }

  continue(): Promise<unknown> {
    return this.runner ? this.runner.continue() : Promise.resolve();
  }

  async execute(variables: TVariables): Promise<TData> {
    const fn = this.options.mutationFn;
    if (!fn) {
      throw new Error("Missing mutationFn");
    }

    const runExecution = async (): Promise<TData> => {
      let context: TContext | undefined;
      const shouldNotifyPending = this.stateValue.status !== "pending";
      if (shouldNotifyPending) {
        this.dispatch({
          type: "pending",
          variables,
          context: undefined,
          submittedAt: this.env.clock.now(),
        });
      }
      try {
        if (this.options.onMutate) {
          context = await this.options.onMutate(variables);
          if (context !== this.stateValue.context) {
            this.dispatch({ type: "context", context });
          }
        }
        const runner = createTaskRunner<TData, TError>({
          fn: () => fn(variables),
          clock: this.env.clock,
          online: this.env.online,
          ...(this.options.networkMode !== undefined ? { networkMode: this.options.networkMode } : {}),
          retry: this.options.retry ?? 0,
          ...(this.options.retryDelay !== undefined ? { retryDelay: this.options.retryDelay } : {}),
          onFail: (_count, error) => {
            this.dispatch({ type: "fail", error });
          },
          onPause: () => {
            this.dispatch({ type: "pause" });
          },
          onContinue: () => {
            this.dispatch({ type: "continue" });
          },
        });
        this.runner = runner;
        const data = await runner.start();
        await this.options.onSuccess?.(data, variables, context as TContext);
        await this.options.onSettled?.(data, null, variables, context);
        this.dispatch({ type: "success", data });
        return data;
      } catch (error) {
        const typedError = error as TError;
        await this.options.onError?.(typedError, variables, context);
        await this.options.onSettled?.(undefined, typedError, variables, context);
        this.dispatch({ type: "error", error: typedError });
        throw error;
      } finally {
        this.runner = undefined;
        this.scheduleGc();
      }
    };

    const scopeId = this.options.scope?.id;
    if (!scopeId) {
      return runExecution();
    }
    return this.cache.runInScope(scopeId, runExecution);
  }
}

export type MutationCacheEvent =
  | { readonly type: "added"; readonly mutation: MutationEntry<unknown, unknown, unknown, unknown> }
  | { readonly type: "removed"; readonly mutation: MutationEntry<unknown, unknown, unknown, unknown> }
  | { readonly type: "updated"; readonly mutation: MutationEntry<unknown, unknown, unknown, unknown>; readonly action: MutationAction<unknown, unknown, unknown, unknown> };

/** Central repository for mutations with per-scope serial queueing. */
export class MutationCache {
  private readonly entries = new Set<MutationEntry<unknown, unknown, unknown, unknown>>();
  private readonly listeners = new Set<(event: MutationCacheEvent) => void>();
  private readonly scopeQueues = new Map<string, Promise<unknown>>();
  private readonly env: CacheRuntimeEnv;
  private nextId = 1;
  private mutatingCountValue = 0;

  constructor(env: CacheRuntimeEnv) {
    this.env = env;
  }

  get mutatingCount(): number {
    return this.mutatingCountValue;
  }

  get hasListeners(): boolean {
    return this.listeners.size > 0;
  }

  adjustMutatingCount(delta: number): void {
    this.mutatingCountValue += delta;
  }

  emit(event: MutationCacheEvent): void {
    if (this.listeners.size === 0) return;
    this.env.scheduler.batch(() => {
      if (this.listeners.size === 1) {
        this.listeners.values().next().value?.(event);
      } else {
        for (const listener of Array.from(this.listeners)) {
          listener(event);
        }
      }
    });
  }

  subscribe(listener: (event: MutationCacheEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  build<TData, TError, TVariables, TContext>(
    options: MutationSpec<TData, TError, TVariables, TContext>,
    seededState?: MutationEntryState<TData, TError, TVariables, TContext>,
  ): MutationEntry<TData, TError, TVariables, TContext> {
    const mutation = new MutationEntry<TData, TError, TVariables, TContext>(
      this,
      this.env,
      this.nextId++,
      options,
      seededState,
    );
    const erased = mutation as unknown as MutationEntry<unknown, unknown, unknown, unknown>;
    this.entries.add(erased);
    this.emit({ type: "added", mutation: erased });
    this.env.onActivity?.();
    return mutation;
  }

  remove(mutation: MutationEntry<unknown, unknown, unknown, unknown>): void {
    if (!this.entries.delete(mutation)) return;
    mutation.syncMutatingCount(true);
    this.emit({ type: "removed", mutation });
    this.env.onActivity?.();
  }

  clear(): void {
    for (const m of Array.from(this.entries)) {
      this.remove(m);
    }
  }

  getAll(): readonly MutationEntry<unknown, unknown, unknown, unknown>[] {
    return [...this.entries];
  }

  findAll(filter?: MutationFilter): readonly MutationEntry<unknown, unknown, unknown, unknown>[] {
    if (!filter) return [...this.entries];
    const exactHash =
      filter.mutationKey !== undefined && filter.exact === true
        ? serializeKey(filter.mutationKey)
        : undefined;
    const out: MutationEntry<unknown, unknown, unknown, unknown>[] = [];
    for (const m of this.entries) {
      if (
        matchesMutationFilter(
          {
            mutationKey: m.options.mutationKey,
            mutationHash: m.mutationHash,
            state: m.state,
          },
          filter,
          exactHash,
        )
      ) {
        out.push(m);
      }
    }
    return out;
  }

  async resumePausedMutations(): Promise<void> {
    const paused = [...this.entries].filter((m) => m.state.isPaused);
    await Promise.all(paused.map((m) => m.continue()));
  }

  runInScope<T>(scopeId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.scopeQueues.get(scopeId);
    const next = prev ? prev.catch(() => undefined).then(fn) : fn();
    const cleanup = next.catch(() => undefined).finally(() => {
      if (this.scopeQueues.get(scopeId) === cleanup) {
        this.scopeQueues.delete(scopeId);
      }
    });
    this.scopeQueues.set(scopeId, cleanup);
    return next;
  }
}
