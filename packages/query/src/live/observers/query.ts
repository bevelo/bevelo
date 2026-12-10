// Single-query watcher and observer.
import { serializeKey } from "../../pure/key";
import { isEntryStale } from "../../pure/policy";
import { deriveQuerySnapshot } from "../../pure/state";
import {
  skipToken,
  type QueryEntryState,
  type QueryKey,
  type QueryLike,
  type QueryRefetchOptions,
  type QuerySnapshot,
  type QuerySpec,
  type RefetchTrigger,
} from "../../pure/types";
import type { ReadableStore } from "@bevelo/runtime/store";
import type { FetchBehavior, QueryEntry, QueryWatcherRef } from "../cache";
import type { QueryClientCore } from "../client-types";
import type { ClockTimerHandle } from "../drivers";
import {
  PENDING_PROMISE,
  evalEnabled,
  evalInterval,
  evalTrigger,
  hashOfSpec,
  normalizeSpec,
  notifyListeners,
  resolveChangeProps,
  samePrimitiveKey,
  shareValue,
  shallowSnapshotEqual,
} from "./shared";

export interface QueryWatcherHandle<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> extends ReadableStore<QuerySnapshot<TData, TError>> {
  update(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): void;
  getOptimistic(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): QuerySnapshot<TData, TError>;
  /** Computes a result for an explicit entry/options pair without mutating current state. */
  createResult(
    entry: QueryEntry<TQueryFnData, TError>,
    options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  ): QuerySnapshot<TData, TError>;
  /** Fetches the entry for `options` and returns its computed result. */
  fetchOptimistic(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): Promise<QuerySnapshot<TData, TError>>;
  getCurrentQuery(): QueryEntry<TQueryFnData, TError>;
  track(snapshot: QuerySnapshot<TData, TError>, onPropTracked?: (key: string) => void): QuerySnapshot<TData, TError>;
  trackProp(key: string): void;
  hasListeners(): boolean;
  onQueryUpdate(): void;
  updateResult(): void;
  shouldFetchOnWindowFocus(): boolean;
  shouldFetchOnReconnect(): boolean;
  refetch(options?: QueryRefetchOptions): Promise<QuerySnapshot<TData, TError>>;
  dispose(): void;
}

/** Creates a reactive watcher for a single query with tracked properties and select memoization. */
export function createQueryWatcher<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  client: QueryClientCore,
  initialOptions: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  behavior?: FetchBehavior<TQueryFnData>,
): QueryWatcherHandle<TQueryFnData, TError, TData, TQueryKey> {
  let options = normalizeSpec(client.defaultQueryOptions(initialOptions));
  const resolveEntry = (spec: typeof options) =>
    client.getQueryCache().build<TQueryFnData, TError>(spec as unknown as QuerySpec<TQueryFnData, TError, unknown, QueryKey>);

  let entry = resolveEntry(options);
  let currentResult!: QuerySnapshot<TData, TError>;
  let fetchedAfterMount = false;
  let lastRawData: TQueryFnData | undefined;
  let lastSelectFn: ((data: TQueryFnData) => TData) | undefined;
  let lastSelectedData: TData | undefined;
  let prevRawData: TQueryFnData | undefined;
  let prevEntry: QueryEntry<TQueryFnData, TError> | undefined;
  let intervalTimer: ClockTimerHandle | undefined;
  const listeners = new Set<() => void>();
  const trackedKeys = new Set<string>();
  let mounted = false;
  let lastEntryRef: QueryEntry<TQueryFnData, TError> | undefined;
  let lastStateRef: QueryEntryState<TQueryFnData, TError> | undefined;
  let lastPromiseRef: Promise<TQueryFnData> | undefined;
  let lastSelectRef: typeof options.select;
  let lastPlaceholderRef: typeof options.placeholderData;
  let lastStaleRef: typeof options.staleTime;
  let lastEnabledFlag: boolean | undefined;
  let lastFetched = false;
  let lastPromiseData: TData | undefined;
  let lastResolvedPromise: Promise<TData> | undefined;
  let lastTrackedSnap: QuerySnapshot<TData, TError> | undefined;
  let lastTrackedProxy: QuerySnapshot<TData, TError> | undefined;

  const clearTimer = (): void => {
    if (intervalTimer !== undefined) {
      intervalTimer.cancel();
      intervalTimer = undefined;
    }
  };

  function scheduleInterval(target: typeof entry, spec: typeof options): void {
    if (spec.refetchInterval === undefined && intervalTimer === undefined) return;
    clearTimer();
    if (!mounted) return;
    const ms = evalInterval(spec.refetchInterval, target);
    if (typeof ms !== "number" || ms <= 0 || !Number.isFinite(ms)) return;
    const env = client.getRuntimeEnv();
    intervalTimer = env.clock.setTimeout(() => {
      intervalTimer = undefined;
      if (!mounted) return;
      if ((env.focus.get() || spec.refetchIntervalInBackground) && evalEnabled(spec.enabled, target, spec.queryFn === skipToken)) {
        void executeFetch({ cancelRefetch: false });
      }
      scheduleInterval(entry, options);
    }, ms);
  }

  function applySelect(raw: TQueryFnData, spec: typeof options, memoize: boolean): { readonly data?: TData | undefined; readonly error: TError | null } {
    if (!spec.select) {
      const val = raw as unknown as TData;
      if (memoize) {
        lastRawData = raw;
        lastSelectFn = undefined;
        lastSelectedData = val;
      }
      return { data: val, error: null };
    }
    if (memoize && Object.is(raw, lastRawData) && spec.select === lastSelectFn) {
      return { data: lastSelectedData, error: null };
    }
    try {
      const val = shareValue(spec.structuralSharing, memoize ? lastSelectedData : undefined, spec.select(raw));
      if (memoize) {
        lastRawData = raw;
        lastSelectFn = spec.select;
        lastSelectedData = val;
      }
      return { data: val, error: null };
    } catch (err) {
      return { error: err as TError };
    }
  }

  function computeResult(target: typeof entry, spec: typeof options, optimistic = false): QuerySnapshot<TData, TError> {
    const state = target.state;
    const env = client.getRuntimeEnv();
    const isEnabled = evalEnabled(spec.enabled, target, spec.queryFn === skipToken);
    let selected: TData | undefined;
    let selectError: TError | null = null;
    let isPlaceholder = false;

    if (state.data !== undefined) {
      const out = applySelect(state.data, spec, !optimistic);
      selected = out.data;
      selectError = out.error;
      if (!optimistic) {
        prevRawData = state.data;
        prevEntry = target;
      }
    } else if (state.status === "pending" && spec.placeholderData !== undefined) {
      const rawPh =
        typeof spec.placeholderData === "function"
          ? (spec.placeholderData as (p: TQueryFnData | undefined, q: QueryLike<TQueryFnData, TError, QueryKey> | undefined) => TQueryFnData | undefined)(
              prevRawData,
              prevEntry as unknown as QueryLike<TQueryFnData, TError, QueryKey> | undefined,
            )
          : (spec.placeholderData as unknown as TQueryFnData);
      if (rawPh !== undefined) {
        const out = applySelect(rawPh, spec, false);
        if (out.error !== null) selectError = out.error;
        else if (out.data !== undefined) {
          selected = out.data;
          isPlaceholder = true;
        }
      }
    }

    let promise: Promise<TData>;
    if (target.promise !== undefined) {
      promise = target.promise as unknown as Promise<TData>;
    } else if (state.status === "success" && selected !== undefined) {
      if (!Object.is(selected, lastPromiseData) || lastResolvedPromise === undefined) {
        lastPromiseData = selected;
        lastResolvedPromise = Promise.resolve(selected) as unknown as Promise<TData>;
      }
      promise = lastResolvedPromise;
    } else {
      promise = PENDING_PROMISE;
    }

    if (!optimistic) {
      lastEntryRef = target;
      lastStateRef = state;
      lastPromiseRef = target.promise;
      lastSelectRef = spec.select;
      lastPlaceholderRef = spec.placeholderData;
      lastStaleRef = spec.staleTime;
      lastEnabledFlag = isEnabled;
      lastFetched = fetchedAfterMount;
    }

    return deriveQuerySnapshot<TQueryFnData, TData, TError, TQueryKey>({
      state,
      selectedData: selected,
      isPlaceholder,
      isFetchedAfterMount: fetchedAfterMount,
      isEnabled,
      selectError,
      staleTime: spec.staleTime,
      query: target as unknown as QueryLike<TQueryFnData, TError, TQueryKey>,
      now: env.clock.now(),
      refetch,
      promise,
    });
  }

  function shouldFetch(target: typeof entry, spec: typeof options, isNew: boolean): boolean {
    if (!evalEnabled(spec.enabled, target, spec.queryFn === skipToken)) return false;
    const isStale = isEntryStale(
      target.state,
      spec.staleTime,
      client.getRuntimeEnv().clock.now(),
      target as unknown as QueryLike<TQueryFnData, TError, TQueryKey>,
    );
    const mountPolicy = evalTrigger(spec.refetchOnMount, target);
    if (mountPolicy === false) {
      return target.state.status === "pending" && target.state.data === undefined && target.state.fetchPhase === "idle";
    }
    if (target.state.status === "error" && spec.retryOnMount === false) return false;
    return mountPolicy === "always" ? isNew || isStale || target.state.invalidated : isStale;
  }

  function shouldFetchOn(trigger: RefetchTrigger<TQueryFnData, TError, TQueryKey> | undefined): boolean {
    if (!evalEnabled(options.enabled, entry, options.queryFn === skipToken)) return false;
    const decision = evalTrigger(trigger, entry);
    return (
      decision !== false &&
      (decision === "always" ||
        isEntryStale(
          entry.state,
          options.staleTime,
          client.getRuntimeEnv().clock.now(),
          entry as unknown as QueryLike<TQueryFnData, TError, TQueryKey>,
        ))
    );
  }

  async function runFetch(opts?: { readonly cancelRefetch?: boolean | undefined; readonly throwOnError?: boolean | undefined }): Promise<QuerySnapshot<TData, TError>> {
    try {
      await entry.fetch(options as unknown as QuerySpec<TQueryFnData, TError, unknown, QueryKey>, {
        cancelRefetch: opts?.cancelRefetch ?? true,
        ...(behavior ? { behavior: behavior as FetchBehavior<unknown> } : {}),
      });
      fetchedAfterMount = true;
      updateResult();
      return currentResult;
    } catch (err) {
      fetchedAfterMount = true;
      updateResult();
      if (opts?.throwOnError) throw err;
      return currentResult;
    }
  }

  const executeFetch = (opts?: { readonly cancelRefetch?: boolean | undefined }) =>
    runFetch({ ...opts, throwOnError: false });

  const refetch = (opts?: QueryRefetchOptions) =>
    options.queryFn === skipToken ? Promise.resolve(currentResult) : runFetch(opts);

  function hasDiff(prev: QuerySnapshot<TData, TError>, next: QuerySnapshot<TData, TError>): boolean {
    const explicit = resolveChangeProps(options.notifyOnChangeProps ?? options.trackedProps);
    if (explicit === "all") return !shallowSnapshotEqual(prev, next);
    const keys = Array.isArray(explicit) ? explicit : trackedKeys;
    if (keys === trackedKeys && trackedKeys.size === 0) {
      return (
        prev.status !== next.status ||
        prev.fetchPhase !== next.fetchPhase ||
        !Object.is(prev.data, next.data) ||
        !Object.is(prev.error, next.error) ||
        prev.isPlaceholderData !== next.isPlaceholderData ||
        prev.isEnabled !== next.isEnabled
      );
    }
    const p = prev as unknown as Record<string, unknown>;
    const n = next as unknown as Record<string, unknown>;
    for (const k of keys) {
      if (!Object.is(p[k], n[k])) return true;
    }
    return false;
  }

  function updateResult(silent = false): void {
    const prev = currentResult;
    const nowEnabled = evalEnabled(options.enabled, entry, options.queryFn === skipToken);
    if (
      prev !== undefined &&
      entry === lastEntryRef &&
      entry.state === lastStateRef &&
      entry.promise === lastPromiseRef &&
      options.select === lastSelectRef &&
      options.placeholderData === lastPlaceholderRef &&
      options.staleTime === lastStaleRef &&
      nowEnabled === lastEnabledFlag &&
      fetchedAfterMount === lastFetched &&
      !(entry.state.data === undefined && typeof options.placeholderData === "function")
    ) {
      const nextIsStale =
        prev.isPlaceholderData ||
        isEntryStale(
          entry.state,
          options.staleTime,
          client.getRuntimeEnv().clock.now(),
          entry as unknown as QueryLike<TQueryFnData, TError, TQueryKey>,
        );
      if (nextIsStale === prev.isStale) return;
    }
    const next = computeResult(entry, options);
    if (prev && shallowSnapshotEqual(prev, next)) return;
    currentResult = next;
    if (!silent && prev && hasDiff(prev, next)) notifyListeners(listeners);
  }

  const watcherRef: QueryWatcherRef = {
    get staleTime() {
      return options.staleTime as QueryWatcherRef["staleTime"];
    },
    get gcTime() {
      return options.gcTime;
    },
    get refetchOnFocus() {
      return (options.refetchOnWindowFocus ?? options.refetchOnFocus) as QueryWatcherRef["refetchOnFocus"];
    },
    get refetchOnReconnect() {
      return options.refetchOnReconnect as QueryWatcherRef["refetchOnReconnect"];
    },
    isEnabled: () => evalEnabled(options.enabled, entry, options.queryFn === skipToken),
    onEntryUpdate(action): void {
      if (action.type === "success" || action.type === "error") fetchedAfterMount = true;
      else if (action.type === "reset") fetchedAfterMount = false;
      updateResult();
      scheduleInterval(entry, options);
    },
    onEntryDestroy: () => undefined,
    triggerRefetchFromSignal(trigger, forceType): void {
      if (!evalEnabled(options.enabled, entry, options.queryFn === skipToken)) return;
      const decision = evalTrigger(trigger as RefetchTrigger<TQueryFnData, TError, TQueryKey> | undefined, entry);
      if (decision !== false && (decision === "always" || entry.isStale(options.staleTime as never))) {
        if (forceType === "focus" || forceType === "reconnect") void executeFetch({ cancelRefetch: false });
      }
    },
  };

  currentResult = computeResult(entry, options);

  return {
    get: () => currentResult,
    getCurrentQuery: () => entry,
    subscribe(listener: () => void): () => void {
      const wasEmpty = listeners.size === 0;
      listeners.add(listener);
      if (wasEmpty) {
        mounted = true;
        entry.addWatcher(watcherRef);
        client.mount();
        if (shouldFetch(entry, options, true)) void executeFetch({ cancelRefetch: false });
        scheduleInterval(entry, options);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          mounted = false;
          clearTimer();
          entry.removeWatcher(watcherRef);
          client.unmount();
        }
      };
    },
    getOptimistic(nextSpec): QuerySnapshot<TData, TError> {
      const merged = normalizeSpec(client.defaultQueryOptions(nextSpec));
      return computeResult(resolveEntry(merged), merged, true);
    },
    createResult(target, nextSpec): QuerySnapshot<TData, TError> {
      const merged = normalizeSpec(client.defaultQueryOptions(nextSpec));
      return computeResult(target, merged, true);
    },
    async fetchOptimistic(nextSpec): Promise<QuerySnapshot<TData, TError>> {
      const merged = normalizeSpec(client.defaultQueryOptions(nextSpec));
      const target = resolveEntry(merged);
      if (
        target.state.data === undefined ||
        isEntryStale(
          target.state,
          merged.staleTime,
          client.getRuntimeEnv().clock.now(),
          target as unknown as QueryLike<TQueryFnData, TError, TQueryKey>,
        )
      ) {
        const fetchPromise = behavior
          ? target.fetch(merged as unknown as QuerySpec<TQueryFnData, TError, unknown, QueryKey>, {
              behavior: behavior as FetchBehavior<unknown>,
            })
          : target.fetch(merged as unknown as QuerySpec<TQueryFnData, TError, unknown, QueryKey>);
        await fetchPromise.catch(() => undefined);
      }
      return computeResult(target, merged, true);
    },
    track(snapshot, onPropTracked): QuerySnapshot<TData, TError> {
      if (resolveChangeProps(options.notifyOnChangeProps ?? options.trackedProps) !== undefined) return snapshot;
      if (onPropTracked === undefined && snapshot === lastTrackedSnap && lastTrackedProxy !== undefined) return lastTrackedProxy;
      const proxy = new Proxy(snapshot, {
        get(target, prop, receiver) {
          if (typeof prop === "string") {
            trackedKeys.add(prop);
            onPropTracked?.(prop);
          }
          return Reflect.get(target, prop, receiver);
        },
      });
      if (onPropTracked === undefined) {
        lastTrackedSnap = snapshot;
        lastTrackedProxy = proxy;
      }
      return proxy;
    },
    update(nextSpec): void {
      const prevHash = entry.queryHash;
      const wasEnabled = evalEnabled(options.enabled, entry, options.queryFn === skipToken);
      const merged = normalizeSpec(client.defaultQueryOptions(nextSpec));
      const nextHash =
        merged.queryHash !== undefined || merged.queryKeyHashFn !== undefined
          ? hashOfSpec(merged)
          : samePrimitiveKey(options.queryKey, merged.queryKey)
            ? prevHash
            : serializeKey(merged.queryKey);
      const prevInterval = options.refetchInterval;
      options = merged;

      if (prevHash !== nextHash) {
        if (mounted) entry.removeWatcher(watcherRef);
        fetchedAfterMount = false;
        lastRawData = undefined;
        lastSelectedData = undefined;
        lastSelectFn = undefined;
        entry = resolveEntry(merged);
        if (mounted) entry.addWatcher(watcherRef);
      } else {
        entry.setOptions(merged as unknown as QuerySpec<TQueryFnData, TError, unknown, QueryKey>);
      }

      updateResult(prevHash === nextHash);

      const isNowEnabled = evalEnabled(options.enabled, entry, options.queryFn === skipToken);
      if (
        mounted &&
        (prevHash !== nextHash || (!wasEnabled && isNowEnabled)) &&
        !(options.suspense === true && entry.state.status === "error")
      ) {
        if (shouldFetch(entry, options, prevHash !== nextHash)) void executeFetch({ cancelRefetch: false });
      }
      if (mounted && (prevHash !== nextHash || prevInterval !== merged.refetchInterval)) {
        scheduleInterval(entry, options);
      }
    },
    trackProp(key): void {
      trackedKeys.add(key);
    },
    hasListeners: (): boolean => listeners.size > 0,
    onQueryUpdate: (): void => undefined,
    updateResult(): void {
      updateResult();
    },
    shouldFetchOnWindowFocus: (): boolean => shouldFetchOn(options.refetchOnWindowFocus ?? options.refetchOnFocus),
    shouldFetchOnReconnect: (): boolean => shouldFetchOn(options.refetchOnReconnect),
    refetch,
    dispose(): void {
      listeners.clear();
      if (mounted) {
        mounted = false;
        clearTimer();
        entry.removeWatcher(watcherRef);
        client.unmount();
      }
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
  readonly #w: QueryWatcherHandle<TQueryFnData, TError, TData, TQueryKey>;
  options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>;

  constructor(client: QueryClientCore, options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>) {
    this.options = options;
    this.#w = createQueryWatcher(client, options);
  }

  subscribe = (listener: (result: QuerySnapshot<TData, TError>) => void): (() => void) =>
    this.#w.subscribe(() => listener(this.#w.get()));

  setOptions(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): void {
    this.options = options;
    this.#w.update(options);
  }

  /** Methods are arrow fields already; kept for TanStack Query parity. */
  bindMethods = (): void => undefined;

  getCurrentResult = () => this.#w.get();
  getOptimisticResult = (options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>) => this.#w.getOptimistic(options);
  createResult = (
    query: QueryLike<TQueryFnData, TError, QueryKey>,
    options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  ): QuerySnapshot<TData, TError> =>
    this.#w.createResult(query as unknown as QueryEntry<TQueryFnData, TError>, options);
  getCurrentQuery = () => this.#w.getCurrentQuery();
  trackResult = (result: QuerySnapshot<TData, TError>, onPropTracked?: (key: string) => void) =>
    this.#w.track(result, onPropTracked);
  trackProp = (key: keyof QuerySnapshot<TData, TError>): void => this.#w.trackProp(String(key));
  hasListeners = (): boolean => this.#w.hasListeners();
  onQueryUpdate = (): void => this.#w.updateResult();
  onSubscribe = (): void => undefined;
  onUnsubscribe = (): void => undefined;
  updateResult = (): void => this.#w.updateResult();
  shouldFetchOnReconnect = (): boolean => this.#w.shouldFetchOnReconnect();
  shouldFetchOnWindowFocus = (): boolean => this.#w.shouldFetchOnWindowFocus();
  fetch = (options?: QueryRefetchOptions): Promise<QuerySnapshot<TData, TError>> =>
    this.#w.refetch({ ...options, cancelRefetch: options?.cancelRefetch ?? true });
  refetch = (options?: QueryRefetchOptions) => this.#w.refetch(options);
  destroy = () => this.#w.dispose();

  fetchOptimistic(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): Promise<QuerySnapshot<TData, TError>> {
    return this.#w.fetchOptimistic(options);
  }
}
