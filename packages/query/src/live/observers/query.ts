// Single-query store, watcher, and observer.
import { serializeKey } from "../../pure/key";
import { isEntryStale } from "../../pure/policy";
import { deriveQuerySnapshot } from "../../pure/state";
import {
  skipToken,
  type NonFunctionGuard,
  type PlaceholderDataFn,
  type QueryEntryState,
  type QueryKey,
  type QueryRefetchOptions,
  type QuerySnapshot,
  type QuerySpec,
  type RefetchTrigger,
} from "../../pure/types";
import type { ReadableStore } from "@bevelo/runtime/store";
import type { QueryEntry, QueryWatcherRef } from "../cache";
import type { QueryClientCore } from "../client-types";
import type { ClockTimerHandle } from "../drivers";
import {
  PENDING_PROMISE,
  hashOfSpec,
  notifyListeners,
  samePrimitiveKey,
  shareValue,
  shallowSnapshotEqual,
} from "./shared";

export interface QueryStoreHandle<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> extends ReadableStore<QuerySnapshot<TData, TError>> {
  update(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): void;
  getOptimistic(
    options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
    target?: QueryEntry<TQueryFnData, TError, TQueryKey>,
  ): QuerySnapshot<TData, TError>;
  getCurrentQuery(): QueryEntry<TQueryFnData, TError, TQueryKey>;
  track<TSnapshot extends QuerySnapshot<unknown, unknown>>(snapshot: TSnapshot, onPropTracked?: (key: string) => void): TSnapshot;
  dispose(): void;
}

export interface QueryWatcherHandle<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> extends QueryStoreHandle<TQueryFnData, TError, TData, TQueryKey> {
  /** Computes a result for an explicit entry/options pair without mutating current state. */
  createResult(
    entry: QueryEntry<TQueryFnData, TError, TQueryKey>,
    options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  ): QuerySnapshot<TData, TError>;
  /** Fetches the entry for `options` and returns its computed result. */
  fetchOptimistic(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): Promise<QuerySnapshot<TData, TError>>;
  trackProp(key: string): void;
  hasListeners(): boolean;
  onQueryUpdate(): void;
  updateResult(): void;
  shouldFetchOnWindowFocus(): boolean;
  shouldFetchOnReconnect(): boolean;
  refetch(options?: QueryRefetchOptions): Promise<QuerySnapshot<TData, TError>>;
}

const DEFAULT_DIFF_KEYS = ["status", "fetchPhase", "data", "error", "isPlaceholderData", "isEnabled"] as const;

function normalizeSpec<TQueryFnData, TError, TData, TQueryKey extends QueryKey>(
  spec: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
): QuerySpec<TQueryFnData, TError, TData, TQueryKey> {
  return spec.suspense === true && spec.throwOnError === undefined ? { ...spec, throwOnError: true } : spec;
}

function evalEnabled<TData, TError, TQueryKey extends QueryKey>(
  spec: QuerySpec<TData, TError, unknown, TQueryKey>,
  entry: QueryEntry<TData, TError, TQueryKey>,
) {
  return spec.queryFn !== skipToken && (typeof spec.enabled === "function" ? spec.enabled(entry) : spec.enabled !== false);
}

function evalTrigger<TData, TError, TQueryKey extends QueryKey>(
  trigger: RefetchTrigger<TData, TError, TQueryKey> | undefined,
  entry: QueryEntry<TData, TError, TQueryKey>,
): boolean | "always" {
  return typeof trigger === "function" ? trigger(entry) : (trigger ?? true);
}

/** Creates a minimal reactive store for a single query (used directly by React hooks). */
export function createQueryStore<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  client: QueryClientCore,
  initialOptions: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
): QueryStoreHandle<TQueryFnData, TError, TData, TQueryKey> {
  const resolveOpts = (spec: QuerySpec<TQueryFnData, TError, TData, TQueryKey>) =>
    normalizeSpec(client.defaultQueryOptions(spec));
  const resolveEntry = (spec: typeof options) => client.getQueryCache().build(spec);

  let options = resolveOpts(initialOptions);
  let entry = resolveEntry(options);
  let currentResult!: QuerySnapshot<TData, TError>;
  let fetchedAfterMount = false;
  let lastRawData: TQueryFnData | undefined;
  let lastSelectFn: ((data: TQueryFnData) => TData) | undefined;
  let lastSelectedData: TData | undefined;
  let prevRawData: TQueryFnData | undefined;
  let prevEntry: QueryEntry<TQueryFnData, TError, TQueryKey> | undefined;
  let intervalTimer: ClockTimerHandle | undefined;
  const listeners = new Set<() => void>();
  const trackedKeys = new Set<string>();
  let mounted = false;
  let lastStateRef: QueryEntryState<TQueryFnData, TError> | undefined;
  let lastPromiseRef: Promise<TQueryFnData> | undefined;
  let lastOpts: typeof options | undefined;
  let lastEnabledFlag: boolean | undefined;
  let lastPromiseKey: unknown;
  let lastPromiseSelect: typeof options.select;
  let lastPromiseOut: Promise<TData> | undefined;
  let lastTrackedSnap: QuerySnapshot<unknown, unknown> | undefined;
  let lastTrackedCb: ((key: string) => void) | undefined;
  let lastTrackedProxy: QuerySnapshot<unknown, unknown> | undefined;

  const env = () => client.getRuntimeEnv();
  const isStaleOf = (target = entry, spec = options) =>
    isEntryStale(target.state, spec.staleTime, env().clock.now(), target);
  const changePropsOf = (spec = options) => {
    const p = spec.notifyOnChangeProps ?? spec.trackedProps;
    return (typeof p === "function" ? p() : p) as readonly string[] | "all" | undefined;
  };

  const clearTimer = () => {
    intervalTimer?.cancel();
    intervalTimer = undefined;
  };

  const unmount = () => {
    if (mounted) {
      mounted = false;
      clearTimer();
      entry.removeObserver(watcherRef);
      client.unmount();
    }
  };

  function scheduleInterval(target: typeof entry, spec: typeof options) {
    if (spec.refetchInterval === undefined && intervalTimer === undefined) return;
    clearTimer();
    if (!mounted) return;
    const raw = spec.refetchInterval;
    const ms = typeof raw === "function" ? (raw(target) ?? false) : (raw ?? false);
    if (typeof ms !== "number" || ms <= 0 || !Number.isFinite(ms)) return;
    const runtime = env();
    intervalTimer = runtime.clock.setTimeout(() => {
      intervalTimer = undefined;
      if (!mounted) return;
      if ((runtime.focus.get() || spec.refetchIntervalInBackground) && evalEnabled(spec, target)) {
        void runFetch(false);
      }
      scheduleInterval(entry, options);
    }, ms);
  }

  function applySelect(raw: TQueryFnData, spec: typeof options, memoize: boolean): TData {
    if (memoize && Object.is(raw, lastRawData) && spec.select === lastSelectFn) {
      return lastSelectedData as TData;
    }
    const val = spec.select
      ? shareValue(spec.structuralSharing, memoize ? lastSelectedData : undefined, spec.select(raw))
      : (raw as unknown as TData);
    if (memoize) {
      lastRawData = raw;
      lastSelectFn = spec.select;
      lastSelectedData = val;
    }
    return val;
  }

  function computeResult(target: typeof entry, spec: typeof options, optimistic = false): QuerySnapshot<TData, TError> {
    const state = target.state;
    const isEnabled = evalEnabled(spec, target);
    let selected: TData | undefined;
    let selectError: TError | null = null;
    let isPlaceholder = false;

    try {
      if (state.data !== undefined) {
        selected = applySelect(state.data, spec, !optimistic);
        if (!optimistic) {
          prevRawData = state.data;
          prevEntry = target;
        }
      } else if (state.status === "pending" && spec.placeholderData !== undefined) {
        const rawPh =
          typeof spec.placeholderData === "function"
            ? (spec.placeholderData as PlaceholderDataFn<TQueryFnData, TError, TQueryKey>)(
                prevRawData as NonFunctionGuard<TQueryFnData> | undefined,
                prevEntry,
              )
            : (spec.placeholderData as TQueryFnData);
        if (rawPh !== undefined) {
          selected = applySelect(rawPh, spec, false);
          if (selected !== undefined) isPlaceholder = true;
        }
      }
    } catch (err) {
      selectError = err as TError;
    }

    let promise: Promise<TData> = PENDING_PROMISE;
    if (target.promise !== undefined) {
      if (!spec.select) {
        promise = target.promise as unknown as Promise<TData>;
      } else if (target.promise === lastPromiseKey && spec.select === lastPromiseSelect && lastPromiseOut !== undefined) {
        promise = lastPromiseOut;
      } else {
        promise = target.promise.then((raw) => applySelect(raw, spec, false));
        void promise.catch(() => undefined);
        lastPromiseKey = target.promise;
        lastPromiseSelect = spec.select;
        lastPromiseOut = promise;
      }
    } else if (state.status === "success" && selected !== undefined) {
      if (!Object.is(selected, lastPromiseKey) || lastPromiseSelect !== undefined || lastPromiseOut === undefined) {
        lastPromiseKey = selected;
        lastPromiseSelect = undefined;
        lastPromiseOut = Promise.resolve(selected);
      }
      promise = lastPromiseOut;
    }

    if (!optimistic) {
      lastStateRef = state;
      lastPromiseRef = target.promise;
      lastOpts = spec;
      lastEnabledFlag = isEnabled;
    }

    return deriveQuerySnapshot<TQueryFnData, TData, TError, TQueryKey>({
      state,
      selectedData: selected,
      isPlaceholder,
      isFetchedAfterMount: fetchedAfterMount,
      isEnabled,
      selectError,
      staleTime: spec.staleTime,
      query: target,
      now: env().clock.now(),
      refetch,
      promise,
    });
  }

  function shouldFetch(target: typeof entry, spec: typeof options, isNew: boolean) {
    if (!evalEnabled(spec, target)) return false;
    const isStale = isStaleOf(target, spec);
    const mountPolicy = evalTrigger(spec.refetchOnMount, target);
    if (mountPolicy === false) {
      return target.state.status === "pending" && target.state.data === undefined && target.state.fetchPhase === "idle";
    }
    if (target.state.status === "error" && spec.retryOnMount === false) return false;
    return mountPolicy === "always" ? isNew || isStale || target.state.invalidated : isStale;
  }

  async function runFetch(cancelRefetch = true, throwOnError?: boolean) {
    try {
      await entry.fetch(options, { cancelRefetch });
    } catch (err) {
      if (throwOnError) throw err;
    } finally {
      if (!fetchedAfterMount) lastStateRef = undefined;
      fetchedAfterMount = true;
      updateResult();
    }
    return currentResult;
  }

  const refetch = (opts?: QueryRefetchOptions) =>
    options.queryFn === skipToken ? Promise.resolve(currentResult) : runFetch(opts?.cancelRefetch ?? true, opts?.throwOnError);

  function hasDiff(prev: QuerySnapshot<TData, TError>, next: QuerySnapshot<TData, TError>) {
    const explicit = changePropsOf();
    if (explicit === "all") return true;
    const keys = Array.isArray(explicit) ? explicit : trackedKeys.size > 0 ? trackedKeys : DEFAULT_DIFF_KEYS;
    const p = prev as unknown as Record<string, unknown>;
    const n = next as unknown as Record<string, unknown>;
    for (const k of keys) {
      if (!Object.is(p[k], n[k])) return true;
    }
    return false;
  }

  function updateResult(silent = false) {
    const prev = currentResult;
    if (
      prev !== undefined &&
      entry.state === lastStateRef &&
      entry.promise === lastPromiseRef &&
      options.select === lastOpts?.select &&
      options.placeholderData === lastOpts?.placeholderData &&
      options.staleTime === lastOpts?.staleTime &&
      evalEnabled(options, entry) === lastEnabledFlag &&
      !(entry.state.data === undefined && typeof options.placeholderData === "function")
    ) {
      if ((prev.isPlaceholderData || isStaleOf()) === prev.isStale) return;
    }
    const next = computeResult(entry, options);
    if (prev && shallowSnapshotEqual(prev, next)) return;
    currentResult = next;
    if (!silent && prev && hasDiff(prev, next)) notifyListeners(listeners);
  }

  const watcherRef: QueryWatcherRef = {
    get gcTime() {
      return options.gcTime;
    },
    isEnabled: () => evalEnabled(options, entry),
    onEntryUpdate(action) {
      if (action.type === "success" || action.type === "error") {
        if (!fetchedAfterMount) lastStateRef = undefined;
        fetchedAfterMount = true;
      } else if (action.type === "reset") {
        if (fetchedAfterMount) lastStateRef = undefined;
        fetchedAfterMount = false;
      }
      updateResult();
      scheduleInterval(entry, options);
    },
    onSignal(type) {
      if (!evalEnabled(options, entry)) return;
      const trigger = type === "focus" ? (options.refetchOnWindowFocus ?? options.refetchOnFocus) : options.refetchOnReconnect;
      const decision = evalTrigger(trigger, entry);
      if (decision !== false && (decision === "always" || isStaleOf())) void runFetch(false);
    },
  };

  currentResult = computeResult(entry, options);

  return {
    get: () => currentResult,
    getCurrentQuery: () => entry,
    subscribe(listener: () => void) {
      const wasEmpty = listeners.size === 0;
      listeners.add(listener);
      if (wasEmpty) {
        mounted = true;
        entry.addObserver(watcherRef);
        client.mount();
        if (shouldFetch(entry, options, true)) void runFetch(false);
        scheduleInterval(entry, options);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) unmount();
      };
    },
    getOptimistic(nextSpec, explicitTarget): QuerySnapshot<TData, TError> {
      const merged = resolveOpts(nextSpec);
      return computeResult(explicitTarget ?? resolveEntry(merged), merged, true);
    },
    track<TSnapshot extends QuerySnapshot<unknown, unknown>>(snapshot: TSnapshot, onPropTracked?: (key: string) => void): TSnapshot {
      if (changePropsOf() !== undefined) return snapshot;
      if (snapshot === lastTrackedSnap && onPropTracked === lastTrackedCb && lastTrackedProxy !== undefined) {
        return lastTrackedProxy as TSnapshot;
      }
      const proxy = new Proxy(snapshot, {
        get(target, prop, receiver) {
          if (typeof prop === "string") {
            trackedKeys.add(prop);
            onPropTracked?.(prop);
          }
          return Reflect.get(target, prop, receiver);
        },
      });
      lastTrackedSnap = snapshot;
      lastTrackedCb = onPropTracked;
      lastTrackedProxy = proxy;
      return proxy;
    },
    update(nextSpec) {
      const prevHash = entry.queryHash;
      const wasEnabled = evalEnabled(options, entry);
      const merged = resolveOpts(nextSpec);
      const nextHash =
        merged.queryHash !== undefined || merged.queryKeyHashFn !== undefined
          ? hashOfSpec(merged)
          : samePrimitiveKey(options.queryKey, merged.queryKey)
            ? prevHash
            : serializeKey(merged.queryKey);
      const same = prevHash === nextHash;
      const prevInterval = options.refetchInterval;
      options = merged;

      if (same) {
        entry.setOptions(merged);
      } else {
        if (mounted) entry.removeObserver(watcherRef);
        fetchedAfterMount = false;
        lastStateRef = undefined;
        lastRawData = undefined;
        lastSelectedData = undefined;
        lastSelectFn = undefined;
        entry = resolveEntry(merged);
        if (mounted) entry.addObserver(watcherRef);
      }

      updateResult(same);

      if (
        mounted &&
        (!same || (!wasEnabled && evalEnabled(options, entry))) &&
        !(options.suspense === true && entry.state.status === "error")
      ) {
        if (shouldFetch(entry, options, !same)) void runFetch(false);
      }
      if (mounted && (!same || prevInterval !== merged.refetchInterval)) {
        scheduleInterval(entry, options);
      }
    },
    dispose() {
      listeners.clear();
      unmount();
    },
  };
}

/** Creates a full-surface reactive watcher for a single query with TanStack observer helpers. */
export function createQueryWatcher<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  client: QueryClientCore,
  initialOptions: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
): QueryWatcherHandle<TQueryFnData, TError, TData, TQueryKey> {
  const store = createQueryStore(client, initialOptions);
  let opts = initialOptions;
  let subCount = 0;

  const shouldFetchSignal = (trigger: RefetchTrigger<TQueryFnData, TError, TQueryKey> | undefined) => {
    const defaulted = client.defaultQueryOptions(opts);
    const current = store.getCurrentQuery();
    if (!evalEnabled(defaulted, current)) return false;
    const d = evalTrigger(trigger, current);
    return d !== false && (d === "always" || current.isStale(defaulted.staleTime));
  };

  return {
    get: store.get,
    getCurrentQuery: store.getCurrentQuery,
    getOptimistic: store.getOptimistic,
    track: store.track,
    subscribe(listener) {
      subCount += 1;
      const unsub = store.subscribe(listener);
      return () => {
        subCount = Math.max(0, subCount - 1);
        unsub();
      };
    },
    update(nextSpec) {
      opts = nextSpec;
      store.update(nextSpec);
    },
    createResult: (target, nextSpec) => store.getOptimistic(nextSpec, target),
    async fetchOptimistic(nextSpec) {
      const merged = client.defaultQueryOptions(nextSpec);
      const target = client.getQueryCache().build(merged);
      if (target.state.data === undefined || target.isStale(merged.staleTime)) {
        await target.fetch(merged).catch(() => undefined);
      }
      return store.getOptimistic(merged, target);
    },
    trackProp(key) {
      void (store.track(store.get()) as unknown as Record<string, unknown>)[key];
    },
    hasListeners: () => subCount > 0,
    onQueryUpdate: () => undefined,
    updateResult: () => store.update(opts),
    shouldFetchOnWindowFocus: () => {
      const d = client.defaultQueryOptions(opts);
      return shouldFetchSignal(d.refetchOnWindowFocus ?? d.refetchOnFocus);
    },
    shouldFetchOnReconnect: () => shouldFetchSignal(client.defaultQueryOptions(opts).refetchOnReconnect),
    refetch: (o) => store.get().refetch(o),
    dispose() {
      subCount = 0;
      store.dispose();
    },
  };
}

/** Class observer over a single query entry. */
export class QueryObserver<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> {
  readonly #watcher: QueryWatcherHandle<TQueryFnData, TError, TData, TQueryKey>;
  options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>;

  constructor(client: QueryClientCore, options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>) {
    this.options = options;
    this.#watcher = createQueryWatcher(client, options);
  }

  subscribe = (listener: (result: QuerySnapshot<TData, TError>) => void) =>
    this.#watcher.subscribe(() => listener(this.#watcher.get()));

  setOptions(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>) {
    this.options = options;
    this.#watcher.update(options);
  }

  /** Methods are arrow fields already; kept for TanStack Query parity. */
  bindMethods = () => undefined;

  getCurrentResult = () => this.#watcher.get();
  getOptimisticResult = (options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>) => this.#watcher.getOptimistic(options);
  createResult = (
    query: QueryEntry<TQueryFnData, TError, TQueryKey>,
    options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  ) => this.#watcher.createResult(query, options);
  getCurrentQuery = () => this.#watcher.getCurrentQuery();
  trackResult = (result: QuerySnapshot<TData, TError>, onPropTracked?: (key: string) => void) =>
    this.#watcher.track(result, onPropTracked);
  trackProp = (key: keyof QuerySnapshot<TData, TError>) => this.#watcher.trackProp(String(key));
  hasListeners = () => this.#watcher.hasListeners();
  onQueryUpdate = () => this.#watcher.updateResult();
  onSubscribe = () => undefined;
  onUnsubscribe = () => undefined;
  updateResult = () => this.#watcher.updateResult();
  shouldFetchOnReconnect = () => this.#watcher.shouldFetchOnReconnect();
  shouldFetchOnWindowFocus = () => this.#watcher.shouldFetchOnWindowFocus();
  fetch = (options?: QueryRefetchOptions) =>
    this.#watcher.refetch({ ...options, cancelRefetch: options?.cancelRefetch ?? true });
  refetch = (options?: QueryRefetchOptions) => this.#watcher.refetch(options);
  destroy = () => this.#watcher.dispose();

  fetchOptimistic(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>) {
    return this.#watcher.fetchOptimistic(options);
  }
}
