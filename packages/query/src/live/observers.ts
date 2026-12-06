// Query, InfiniteQuery, Queries, and Mutation watchers implementing ReadableStore.
import { clampPages, isEntryStale } from "../pure/policy";
import { deriveInfiniteSnapshot, deriveMutationSnapshot, deriveQuerySnapshot } from "../pure/state";
import { keepEqual } from "../pure/structural";
import { serializeKey } from "../pure/key";
import {
  skipToken,
  type FetchDirection,
  type InfiniteQuerySpec,
  type InfiniteSnapshot,
  type MutateCallOptions,
  type MutationEntryState,
  type MutationSnapshot,
  type MutationSpec,
  type PageData,
  type QueryEntryState,
  type QueryKey,
  type QueryRefetchOptions,
  type QuerySnapshot,
  type QuerySpec,
  type RefetchTrigger,
} from "../pure/types";
import type { ReadableStore } from "@bevelo/runtime/store";
import type { FetchBehavior, MutationEntry, MutationObserverListener, QueryEntry, QueryWatcherRef } from "./cache";
import type { ClockTimerHandle } from "./drivers";
import type { QueryClient } from "./client";

const PENDING_PROMISE: Promise<never> = new Promise(() => undefined);

function samePrimitiveKey(a: QueryKey, b: QueryKey): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const item = a[i];
    if (item !== null && typeof item === "object") return false;
    if (!Object.is(item, b[i])) return false;
  }
  return true;
}

function evalEnabled<TData, TError>(
  enabled: QuerySpec<TData, TError, unknown, QueryKey>["enabled"],
  state: QueryEntryState<TData, TError>,
  isSkipped: boolean,
): boolean {
  if (isSkipped) return false;
  if (typeof enabled === "function") return enabled(state);
  return enabled !== false;
}

function evalTrigger<TData, TError>(
  trigger: RefetchTrigger | undefined,
  state: QueryEntryState<TData, TError>,
): boolean | "always" {
  if (typeof trigger === "function") {
    return trigger(state as QueryEntryState<unknown, unknown>);
  }
  return trigger ?? true;
}

export interface QueryWatcherHandle<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> extends ReadableStore<QuerySnapshot<TData, TError>> {
  update(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): void;
  getOptimistic(options: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): QuerySnapshot<TData, TError>;
  track(snapshot: QuerySnapshot<TData, TError>): QuerySnapshot<TData, TError>;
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
  client: QueryClient,
  initialOptions: QuerySpec<TQueryFnData, TError, TData, TQueryKey>,
  behavior?: FetchBehavior<TQueryFnData>,
): QueryWatcherHandle<TQueryFnData, TError, TData, TQueryKey> {
  let options = client.defaultQueryOptions(initialOptions);
  let entry = resolveEntry(options);
  let currentResult!: QuerySnapshot<TData, TError>;
  let fetchedAfterMount = false;
  let lastRawData: TQueryFnData | undefined;
  let lastSelectFn: ((data: TQueryFnData) => TData) | undefined;
  let lastSelectedData: TData | undefined;
  let prevCompletedData: TData | undefined;
  let prevCompletedKeyHash: string | undefined;
  let intervalTimer: ClockTimerHandle | undefined;
  const listeners = new Set<() => void>();
  const trackedKeys = new Set<string>();
  let mounted = false;
  let lastEntryRef: QueryEntry<TQueryFnData, TError> | undefined;
  let lastStateRef: QueryEntryState<TQueryFnData, TError> | undefined;
  let lastActivePromiseRef: Promise<TQueryFnData> | undefined;
  let lastSelectRef: ((data: TQueryFnData) => TData) | undefined;
  let lastPlaceholderRef: typeof options.placeholderData | undefined;
  let lastStaleTimeRef: typeof options.staleTime | undefined;
  let lastFetchedAfterMount = false;
  let lastPromiseData: TData | undefined;
  let lastResolvedPromise: Promise<TData> | undefined;
  let lastTrackedSnapshot: QuerySnapshot<TData, TError> | undefined;
  let lastTrackedProxy: QuerySnapshot<TData, TError> | undefined;

  function resolveEntry(spec: QuerySpec<TQueryFnData, TError, TData, TQueryKey>): QueryEntry<TQueryFnData, TError> {
    return client.getQueryCache().build<TQueryFnData, TError>(
      spec as unknown as QuerySpec<TQueryFnData, TError, unknown, QueryKey>,
    );
  }

  function clearIntervalTimer(): void {
    if (intervalTimer !== undefined) {
      intervalTimer.cancel();
      intervalTimer = undefined;
    }
  }

  function scheduleRefetchInterval(targetEntry: QueryEntry<TQueryFnData, TError>, spec: typeof options): void {
    if (spec.refetchInterval === undefined && intervalTimer === undefined) return;
    clearIntervalTimer();
    if (!mounted) return;
    const rawInterval = spec.refetchInterval;
    const ms = typeof rawInterval === "function" ? rawInterval(targetEntry.state) : rawInterval;
    if (typeof ms !== "number" || ms <= 0 || !Number.isFinite(ms)) return;
    const env = client.getRuntimeEnv();
    intervalTimer = env.clock.setTimeout(() => {
      intervalTimer = undefined;
      if (!mounted) return;
      if (env.focus.get() || spec.refetchIntervalInBackground) {
        const isSkipped = spec.queryFn === skipToken;
        if (evalEnabled(spec.enabled, targetEntry.state, isSkipped)) {
          void executeFetch({ cancelRefetch: false });
        }
      }
      scheduleRefetchInterval(entry, options);
    }, ms);
  }

  function computeResult(
    targetEntry: QueryEntry<TQueryFnData, TError>,
    spec: typeof options,
  ): QuerySnapshot<TData, TError> {
    const state = targetEntry.state;
    const env = client.getRuntimeEnv();
    let selected: TData | undefined;
    let isPlaceholder = false;

    if (state.data !== undefined) {
      if (spec.select) {
        if (Object.is(state.data, lastRawData) && spec.select === lastSelectFn) {
          selected = lastSelectedData;
        } else {
          const nextSel = spec.select(state.data);
          selected =
            spec.structuralSharing !== false
              ? keepEqual(lastSelectedData, nextSel)
              : nextSel;
          lastRawData = state.data;
          lastSelectFn = spec.select;
          lastSelectedData = selected;
        }
      } else {
        selected = state.data as unknown as TData;
        lastRawData = state.data;
        lastSelectFn = undefined;
        lastSelectedData = selected;
      }
      prevCompletedData = selected;
      prevCompletedKeyHash = targetEntry.queryHash;
    } else if (state.status === "pending" && spec.placeholderData !== undefined) {
      const priorForPlaceholder =
        prevCompletedKeyHash !== targetEntry.queryHash ? prevCompletedData : prevCompletedData;
      const placeholder =
        typeof spec.placeholderData === "function"
          ? (spec.placeholderData as (prev: TData | undefined) => TData | undefined)(priorForPlaceholder)
          : spec.placeholderData;
      if (placeholder !== undefined) {
        selected = placeholder;
        isPlaceholder = true;
      }
    }

    let promise: Promise<TData>;
    if (targetEntry.promise !== undefined) {
      promise = targetEntry.promise as unknown as Promise<TData>;
    } else if (state.status === "success" && selected !== undefined) {
      if (!Object.is(selected, lastPromiseData) || lastResolvedPromise === undefined) {
        lastPromiseData = selected;
        lastResolvedPromise = Promise.resolve(selected) as unknown as Promise<TData>;
      }
      promise = lastResolvedPromise;
    } else {
      promise = PENDING_PROMISE;
    }

    lastEntryRef = targetEntry;
    lastStateRef = state;
    lastActivePromiseRef = targetEntry.promise;
    lastSelectRef = spec.select;
    lastPlaceholderRef = spec.placeholderData;
    lastStaleTimeRef = spec.staleTime;
    lastFetchedAfterMount = fetchedAfterMount;

    return deriveQuerySnapshot<TQueryFnData, TData, TError>({
      state,
      selectedData: selected,
      isPlaceholder,
      isFetchedAfterMount: fetchedAfterMount,
      staleTime: spec.staleTime,
      now: env.clock.now(),
      refetch,
      promise,
    });
  }

  function shouldFetch(
    targetEntry: QueryEntry<TQueryFnData, TError>,
    spec: typeof options,
    isNewEntry: boolean,
  ): boolean {
    const isSkipped = spec.queryFn === skipToken;
    if (!evalEnabled(spec.enabled, targetEntry.state, isSkipped)) return false;
    const isStale = isEntryStale(targetEntry.state, spec.staleTime, client.getRuntimeEnv().clock.now());
    const mountPolicy = evalTrigger(spec.refetchOnMount, targetEntry.state);
    if (mountPolicy === false) return targetEntry.state.status === "pending" && targetEntry.state.data === undefined && targetEntry.state.fetchPhase === "idle";
    if (targetEntry.state.status === "error" && spec.retryOnMount === false) return false;
    if (mountPolicy === "always") return isNewEntry || isStale || targetEntry.state.invalidated;
    return isStale;
  }

  async function executeFetch(fetchOpts?: {
    readonly cancelRefetch?: boolean | undefined;
    readonly direction?: FetchDirection | undefined;
    readonly pageParam?: unknown;
  }): Promise<QuerySnapshot<TData, TError>> {
    await entry.fetch(
      options as unknown as QuerySpec<TQueryFnData, TError, unknown, QueryKey>,
      {
        cancelRefetch: fetchOpts?.cancelRefetch ?? true,
        ...(fetchOpts?.direction !== undefined ? { direction: fetchOpts.direction } : {}),
        ...(fetchOpts?.pageParam !== undefined ? { pageParam: fetchOpts.pageParam } : {}),
        ...(behavior ? { behavior: behavior as FetchBehavior<unknown> } : {}),
      },
    ).catch(() => undefined);
    fetchedAfterMount = true;
    updateResult();
    return currentResult;
  }

  async function refetch(refetchOpts?: QueryRefetchOptions): Promise<QuerySnapshot<TData, TError>> {
    const isSkipped = options.queryFn === skipToken;
    if (isSkipped) return currentResult;
    try {
      await entry.fetch(
        options as unknown as QuerySpec<TQueryFnData, TError, unknown, QueryKey>,
        {
          cancelRefetch: refetchOpts?.cancelRefetch ?? true,
          ...(behavior ? { behavior: behavior as FetchBehavior<unknown> } : {}),
        },
      );
      fetchedAfterMount = true;
      updateResult();
      return currentResult;
    } catch (err) {
      fetchedAfterMount = true;
      updateResult();
      if (refetchOpts?.throwOnError) throw err;
      return currentResult;
    }
  }

  function hasTrackedDifference(prev: QuerySnapshot<TData, TError>, next: QuerySnapshot<TData, TError>): boolean {
    if (options.trackedProps === "all" || trackedKeys.size === 0) {
      if (options.trackedProps === "all") return !shallowSnapshotEqual(prev, next);
      // Before any read has occurred, notify when status, data, error, or fetchPhase changes.
      return (
        prev.status !== next.status ||
        prev.fetchPhase !== next.fetchPhase ||
        !Object.is(prev.data, next.data) ||
        !Object.is(prev.error, next.error) ||
        prev.isPlaceholderData !== next.isPlaceholderData
      );
    }
    const prevRec = prev as unknown as Record<string, unknown>;
    const nextRec = next as unknown as Record<string, unknown>;
    for (const key of trackedKeys) {
      if (!Object.is(prevRec[key], nextRec[key])) {
        return true;
      }
    }
    return false;
  }

  function notifyListeners(): void {
    if (listeners.size === 0) return;
    if (listeners.size === 1) {
      listeners.values().next().value?.();
      return;
    }
    for (const listener of Array.from(listeners)) {
      if (listeners.has(listener)) listener();
    }
  }

  function updateResult(silent = false): void {
    const prev = currentResult;
    if (
      prev !== undefined &&
      entry === lastEntryRef &&
      entry.state === lastStateRef &&
      entry.promise === lastActivePromiseRef &&
      options.select === lastSelectRef &&
      options.placeholderData === lastPlaceholderRef &&
      options.staleTime === lastStaleTimeRef &&
      fetchedAfterMount === lastFetchedAfterMount &&
      !(entry.state.data === undefined && typeof options.placeholderData === "function")
    ) {
      const nextIsStale =
        prev.isPlaceholderData ||
        isEntryStale(entry.state, options.staleTime, client.getRuntimeEnv().clock.now());
      if (nextIsStale === prev.isStale) {
        return;
      }
    }
    const next = computeResult(entry, options);
    if (prev && shallowSnapshotEqual(prev, next)) {
      return;
    }
    currentResult = next;
    if (!silent && prev && hasTrackedDifference(prev, next)) {
      notifyListeners();
    }
  }

  const watcherRef: QueryWatcherRef = {
    get staleTime() {
      return options.staleTime as QueryWatcherRef["staleTime"];
    },
    get gcTime() {
      return options.gcTime;
    },
    get refetchOnFocus() {
      return options.refetchOnFocus;
    },
    get refetchOnReconnect() {
      return options.refetchOnReconnect;
    },
    onEntryUpdate(action): void {
      if (action.type === "success" || action.type === "error") {
        fetchedAfterMount = true;
      }
      updateResult();
      scheduleRefetchInterval(entry, options);
    },
    onEntryDestroy(): void {
      // Recreated lazily on next update/fetch.
    },
    triggerRefetchFromSignal(trigger, forceType): void {
      const isSkipped = options.queryFn === skipToken;
      if (!evalEnabled(options.enabled, entry.state, isSkipped)) return;
      const decision = evalTrigger(trigger, entry.state);
      if (decision === false) return;
      if (decision === "always" || entry.isStale(options.staleTime)) {
        if (forceType === "focus" || forceType === "reconnect") {
          void executeFetch({ cancelRefetch: false });
        }
      }
    },
  };

  currentResult = computeResult(entry, options);

  return {
    get: () => currentResult,
    subscribe(listener: () => void): () => void {
      const wasEmpty = listeners.size === 0;
      listeners.add(listener);
      if (wasEmpty) {
        mounted = true;
        entry.addWatcher(watcherRef);
        client.mount();
        if (shouldFetch(entry, options, true)) {
          void executeFetch({ cancelRefetch: false });
        }
        scheduleRefetchInterval(entry, options);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          mounted = false;
          clearIntervalTimer();
          entry.removeWatcher(watcherRef);
          client.unmount();
        }
      };
    },
    getOptimistic(nextSpec): QuerySnapshot<TData, TError> {
      const merged = client.defaultQueryOptions(nextSpec);
      const targetEntry = client.getQueryCache().build<TQueryFnData, TError>(
        merged as unknown as QuerySpec<TQueryFnData, TError, unknown, QueryKey>,
      );
      return computeResult(targetEntry, merged);
    },
    track(snapshot): QuerySnapshot<TData, TError> {
      if (options.trackedProps === "all") return snapshot;
      if (snapshot === lastTrackedSnapshot && lastTrackedProxy !== undefined) {
        return lastTrackedProxy;
      }
      const proxy = new Proxy(snapshot, {
        get(target, prop, receiver) {
          if (typeof prop === "string") {
            trackedKeys.add(prop);
          }
          return Reflect.get(target, prop, receiver);
        },
      });
      lastTrackedSnapshot = snapshot;
      lastTrackedProxy = proxy;
      return proxy;
    },
    update(nextSpec): void {
      const prevKeyHash = entry.queryHash;
      const wasEnabled = evalEnabled(options.enabled, entry.state, options.queryFn === skipToken);
      const merged = client.defaultQueryOptions(nextSpec);
      const nextHash = samePrimitiveKey(options.queryKey, merged.queryKey)
        ? prevKeyHash
        : serializeKey(merged.queryKey);
      const prevInterval = options.refetchInterval;
      options = merged;

      if (prevKeyHash !== nextHash) {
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

      updateResult(prevKeyHash === nextHash);

      const isNowEnabled = evalEnabled(options.enabled, entry.state, options.queryFn === skipToken);
      if (mounted && (prevKeyHash !== nextHash || (!wasEnabled && isNowEnabled))) {
        if (shouldFetch(entry, options, prevKeyHash !== nextHash)) {
          void executeFetch({ cancelRefetch: false });
        }
      }
      if (mounted && (prevKeyHash !== nextHash || prevInterval !== merged.refetchInterval)) {
        scheduleRefetchInterval(entry, options);
      }
    },
    refetch,
    dispose(): void {
      listeners.clear();
      if (mounted) {
        mounted = false;
        clearIntervalTimer();
        entry.removeWatcher(watcherRef);
        client.unmount();
      }
    },
  };
}

function shallowSnapshotEqual<TData, TError>(
  a: QuerySnapshot<TData, TError>,
  b: QuerySnapshot<TData, TError>,
): boolean {
  return (
    a.status === b.status &&
    a.fetchPhase === b.fetchPhase &&
    Object.is(a.data, b.data) &&
    Object.is(a.error, b.error) &&
    a.isPlaceholderData === b.isPlaceholderData &&
    a.isStale === b.isStale &&
    a.isFetchedAfterMount === b.isFetchedAfterMount &&
    a.dataUpdatedAt === b.dataUpdatedAt &&
    a.errorUpdatedAt === b.errorUpdatedAt &&
    a.failureCount === b.failureCount
  );
}

function shallowInfiniteEqual<TData, TParam, TError>(
  a: InfiniteSnapshot<TData, TParam, TError>,
  b: InfiniteSnapshot<TData, TParam, TError>,
): boolean {
  return (
    shallowSnapshotEqual(a, b) &&
    a.hasNextPage === b.hasNextPage &&
    a.hasPreviousPage === b.hasPreviousPage &&
    a.isFetchingNextPage === b.isFetchingNextPage &&
    a.isFetchingPreviousPage === b.isFetchingPreviousPage &&
    a.isFetchNextPageError === b.isFetchNextPageError &&
    a.isFetchPreviousPageError === b.isFetchPreviousPageError
  );
}

export interface InfiniteWatcherHandle<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> extends ReadableStore<InfiniteSnapshot<TQueryFnData, TPageParam, TError>> {
  update(options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>): void;
  getOptimistic(options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>): InfiniteSnapshot<TQueryFnData, TPageParam, TError>;
  track(snapshot: InfiniteSnapshot<TQueryFnData, TPageParam, TError>): InfiniteSnapshot<TQueryFnData, TPageParam, TError>;
  fetchNextPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TQueryFnData, TPageParam, TError>>;
  fetchPreviousPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TQueryFnData, TPageParam, TError>>;
  refetch(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TQueryFnData, TPageParam, TError>>;
  dispose(): void;
}

/** Creates an infinite query pagination behavior shared by `fetchQuery` and `createInfiniteWatcher`. */
export function createInfiniteBehavior<
  TQueryFnData,
  TError,
  TQueryKey extends QueryKey,
  TPageParam,
  TData = PageData<TQueryFnData, TPageParam>,
>(
  getSpec: () => InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
): FetchBehavior<PageData<TQueryFnData, TPageParam>> {
  return {
    async onFetch(ctx) {
      const spec = getSpec();
      const queryFn = spec.queryFn;
      if (queryFn === undefined || queryFn === skipToken) {
        throw new Error("Missing queryFn for infinite query");
      }

      const oldData = ctx.state.data;
      const oldPages = oldData?.pages ?? [];
      const oldParams = oldData?.pageParams ?? [];
      const direction = ctx.direction;

      const fetchSinglePage = async (pageParam: TPageParam, dir?: FetchDirection): Promise<TQueryFnData> => {
        return await Promise.resolve(
          queryFn({
            queryKey: spec.queryKey,
            signal: ctx.signal,
            meta: spec.meta,
            pageParam: pageParam as never,
            direction: dir,
          }),
        );
      };

      if (direction === "forward" && oldPages.length > 0) {
        const lastPage = oldPages[oldPages.length - 1]!;
        const lastParam = oldParams[oldParams.length - 1]!;
        const nextParam = spec.getNextPageParam(lastPage, oldPages, lastParam, oldParams);
        if (nextParam === undefined || nextParam === null) {
          return oldData!;
        }
        const newPage = await fetchSinglePage(nextParam, "forward");
        const nextData: PageData<TQueryFnData, TPageParam> = {
          pages: [...oldPages, newPage],
          pageParams: [...oldParams, nextParam],
        };
        return clampPages(nextData, spec.maxPages, "forward");
      }

      if (direction === "backward" && oldPages.length > 0 && spec.getPreviousPageParam) {
        const firstPage = oldPages[0]!;
        const firstParam = oldParams[0]!;
        const prevParam = spec.getPreviousPageParam(firstPage, oldPages, firstParam, oldParams);
        if (prevParam === undefined || prevParam === null) {
          return oldData!;
        }
        const newPage = await fetchSinglePage(prevParam, "backward");
        const nextData: PageData<TQueryFnData, TPageParam> = {
          pages: [newPage, ...oldPages],
          pageParams: [prevParam, ...oldParams],
        };
        return clampPages(nextData, spec.maxPages, "backward");
      }

      // Full refetch across existing pages, or initial page load.
      const total = Math.max(1, oldParams.length);
      const firstParam = oldParams[0] ?? spec.initialPageParam;
      const pages: TQueryFnData[] = [];
      const pageParams: TPageParam[] = [];
      let currentParam: TPageParam | undefined | null = firstParam;

      for (let i = 0; i < total; i += 1) {
        if (ctx.signal.aborted || currentParam === undefined || currentParam === null) break;
        const page = await fetchSinglePage(currentParam, direction);
        pages.push(page);
        pageParams.push(currentParam);
        if (i + 1 < total) {
          currentParam = spec.getNextPageParam(page, pages, currentParam, pageParams);
        }
      }

      return { pages, pageParams };
    },
  };
}

/** Creates a reactive watcher for paginated/infinite queries. */
export function createInfiniteWatcher<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
>(
  client: QueryClient,
  initialOptions: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
): InfiniteWatcherHandle<TQueryFnData, TError, TData, TQueryKey, TPageParam> {
  let spec = initialOptions;
  let currentDirection: FetchDirection | undefined;
  let currentInfiniteSnapshot!: InfiniteSnapshot<TQueryFnData, TPageParam, TError>;
  const listeners = new Set<() => void>();

  const behavior = createInfiniteBehavior(() => spec);
  const baseWatcher = createQueryWatcher<
    PageData<TQueryFnData, TPageParam>,
    TError,
    PageData<TQueryFnData, TPageParam>,
    TQueryKey
  >(
    client,
    spec as unknown as QuerySpec<PageData<TQueryFnData, TPageParam>, TError, PageData<TQueryFnData, TPageParam>, TQueryKey>,
    behavior,
  );

  function computeInfinite(
    base: QuerySnapshot<PageData<TQueryFnData, TPageParam>, TError>,
  ): InfiniteSnapshot<TQueryFnData, TPageParam, TError> {
    const pages = base.data?.pages ?? [];
    const params = base.data?.pageParams ?? [];
    const hasNextPage =
      pages.length > 0 &&
      spec.getNextPageParam(pages[pages.length - 1]!, pages, params[params.length - 1]!, params) != null;
    const hasPreviousPage =
      pages.length > 0 &&
      spec.getPreviousPageParam !== undefined &&
      spec.getPreviousPageParam(pages[0]!, pages, params[0]!, params) != null;

    const isFetchingNextPage = base.isFetching && currentDirection === "forward";
    const isFetchingPreviousPage = base.isFetching && currentDirection === "backward";
    const isFetchNextPageError = base.isError && currentDirection === "forward";
    const isFetchPreviousPageError = base.isError && currentDirection === "backward";

    return deriveInfiniteSnapshot(base, {
      hasNextPage,
      hasPreviousPage,
      isFetchingNextPage,
      isFetchingPreviousPage,
      isFetchNextPageError,
      isFetchPreviousPageError,
      fetchNextPage,
      fetchPreviousPage,
    });
  }

  async function fetchDirection(
    direction: FetchDirection,
    opts?: QueryRefetchOptions,
  ): Promise<InfiniteSnapshot<TQueryFnData, TPageParam, TError>> {
    currentDirection = direction;
    const entry = client.getQueryCache().build<PageData<TQueryFnData, TPageParam>, TError>(
      client.defaultQueryOptions(spec as unknown as QuerySpec<PageData<TQueryFnData, TPageParam>, TError, unknown, QueryKey>) as unknown as QuerySpec<PageData<TQueryFnData, TPageParam>, TError, unknown, QueryKey>,
    );
    try {
      await entry.fetch(undefined, {
        cancelRefetch: opts?.cancelRefetch ?? true,
        direction,
        behavior: behavior as FetchBehavior<unknown>,
      });
      currentDirection = undefined;
      currentInfiniteSnapshot = computeInfinite(baseWatcher.get());
      return currentInfiniteSnapshot;
    } catch (err) {
      if (opts?.throwOnError) throw err;
      currentInfiniteSnapshot = computeInfinite(baseWatcher.get());
      return currentInfiniteSnapshot;
    }
  }

  function fetchNextPage(opts?: QueryRefetchOptions): Promise<InfiniteSnapshot<TQueryFnData, TPageParam, TError>> {
    return fetchDirection("forward", opts);
  }

  function fetchPreviousPage(opts?: QueryRefetchOptions): Promise<InfiniteSnapshot<TQueryFnData, TPageParam, TError>> {
    return fetchDirection("backward", opts);
  }

  currentInfiniteSnapshot = computeInfinite(baseWatcher.get());

  let baseUnsub: (() => void) | undefined;

  return {
    get: () => currentInfiniteSnapshot,
    subscribe(listener: () => void): () => void {
      const first = listeners.size === 0;
      listeners.add(listener);
      if (first) {
        baseUnsub = baseWatcher.subscribe(() => {
          const next = computeInfinite(baseWatcher.get());
          if (shallowInfiniteEqual(currentInfiniteSnapshot, next)) return;
          currentInfiniteSnapshot = next;
          for (const l of Array.from(listeners)) {
            if (listeners.has(l)) l();
          }
        });
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && baseUnsub) {
          baseUnsub();
          baseUnsub = undefined;
        }
      };
    },
    update(nextOptions): void {
      spec = nextOptions;
      baseWatcher.update(
        nextOptions as unknown as QuerySpec<PageData<TQueryFnData, TPageParam>, TError, PageData<TQueryFnData, TPageParam>, TQueryKey>,
      );
      const next = computeInfinite(baseWatcher.get());
      if (!shallowInfiniteEqual(currentInfiniteSnapshot, next)) {
        currentInfiniteSnapshot = next;
      }
    },
    getOptimistic(nextOptions): InfiniteSnapshot<TQueryFnData, TPageParam, TError> {
      spec = nextOptions;
      const base = baseWatcher.getOptimistic(
        nextOptions as unknown as QuerySpec<PageData<TQueryFnData, TPageParam>, TError, PageData<TQueryFnData, TPageParam>, TQueryKey>,
      );
      return computeInfinite(base);
    },
    track: (snap) => baseWatcher.track(snap) as InfiniteSnapshot<TQueryFnData, TPageParam, TError>,
    fetchNextPage,
    fetchPreviousPage,
    async refetch(opts?: QueryRefetchOptions): Promise<InfiniteSnapshot<TQueryFnData, TPageParam, TError>> {
      currentDirection = undefined;
      const base = await baseWatcher.refetch(opts);
      currentInfiniteSnapshot = computeInfinite(base);
      return currentInfiniteSnapshot;
    },
    dispose(): void {
      listeners.clear();
      baseUnsub?.();
      baseUnsub = undefined;
      baseWatcher.dispose();
    },
  };
}

export interface QueriesWatcherHandle<TCombined = readonly QuerySnapshot<unknown, unknown>[]>
  extends ReadableStore<TCombined> {
  update(
    queries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[],
    combine?: (results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined,
  ): void;
  getOptimistic(
    queries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[],
    combine?: (results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined,
  ): TCombined;
  dispose(): void;
}

/** Watches multiple queries in parallel with optional result combiner. */
export function createQueriesWatcher<TCombined = readonly QuerySnapshot<unknown, unknown>[]>(
  client: QueryClient,
  initialQueries: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[],
  initialCombine?: (results: readonly QuerySnapshot<unknown, unknown>[]) => TCombined,
): QueriesWatcherHandle<TCombined> {
  let watchers: QueryWatcherHandle<unknown, unknown, unknown, QueryKey>[] = [];
  let unsubs: (() => void)[] = [];
  let combineFn = initialCombine;
  let currentValue!: TCombined;
  let lastRaw: readonly QuerySnapshot<unknown, unknown>[] = [];
  let hasComputed = false;
  const listeners = new Set<() => void>();
  let mounted = false;

  const combineResults = (raw: readonly QuerySnapshot<unknown, unknown>[]): TCombined => {
    if (combineFn) return combineFn(raw);
    return raw as unknown as TCombined;
  };

  const rebuildWatchers = (specs: readonly QuerySpec<unknown, unknown, unknown, QueryKey>[]): void => {
    const prevLen = watchers.length;
    const nextLen = specs.length;
    const shared = Math.min(prevLen, nextLen);

    for (let i = 0; i < shared; i += 1) {
      watchers[i]!.update(specs[i]!);
    }

    for (let i = shared; i < nextLen; i += 1) {
      const created = createQueryWatcher(client, specs[i]!);
      watchers.push(created);
      if (mounted) {
        unsubs.push(
          created.subscribe(() => {
            recomputeAndNotify();
          }),
        );
      }
    }

    if (prevLen > nextLen) {
      for (let i = nextLen; i < prevLen; i += 1) {
        if (mounted) {
          unsubs[i]?.();
        }
        watchers[i]!.dispose();
      }
      watchers.length = nextLen;
      if (mounted) {
        unsubs.length = nextLen;
      }
    }
  };

  const recompute = (): TCombined => {
    const len = watchers.length;
    if (hasComputed && len === lastRaw.length) {
      let unchanged = true;
      for (let i = 0; i < len; i += 1) {
        if (!Object.is(watchers[i]!.get(), lastRaw[i])) {
          unchanged = false;
          break;
        }
      }
      if (unchanged) {
        return currentValue;
      }
    }
    const raw = new Array<QuerySnapshot<unknown, unknown>>(len);
    for (let i = 0; i < len; i += 1) {
      raw[i] = watchers[i]!.get();
    }
    lastRaw = raw;
    hasComputed = true;
    return combineResults(raw);
  };

  const recomputeAndNotify = (): void => {
    const prev = currentValue;
    const next = recompute();
    if (Object.is(prev, next)) return;
    currentValue = next;
    for (const l of Array.from(listeners)) {
      if (listeners.has(l)) l();
    }
  };

  rebuildWatchers(initialQueries);
  currentValue = recompute();

  return {
    get: () => currentValue,
    subscribe(listener: () => void): () => void {
      const first = listeners.size === 0;
      listeners.add(listener);
      if (first) {
        mounted = true;
        unsubs = watchers.map((w) =>
          w.subscribe(() => {
            recomputeAndNotify();
          }),
        );
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          mounted = false;
          for (const u of unsubs) u();
          unsubs = [];
        }
      };
    },
    update(queries, combine): void {
      if (combine !== combineFn) {
        hasComputed = false;
      }
      combineFn = combine;
      rebuildWatchers(queries);
      currentValue = recompute();
    },
    getOptimistic(queries, combine): TCombined {
      const results = queries.map((spec, idx) => {
        const w = watchers[idx];
        return w ? w.getOptimistic(spec) : createQueryWatcher(client, spec).getOptimistic(spec);
      });
      return combine ? combine(results) : (results as unknown as TCombined);
    },
    dispose(): void {
      listeners.clear();
      mounted = false;
      for (const u of unsubs) u();
      unsubs = [];
      for (const w of watchers) w.dispose();
      watchers = [];
    },
  };
}

export interface MutationWatcherHandle<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> extends ReadableStore<MutationSnapshot<TData, TError, TVariables, TContext>> {
  update(options: MutationSpec<TData, TError, TVariables, TContext>): void;
  mutate(
    variables: TVariables,
    callOptions?: MutateCallOptions<TData, TError, TVariables, TContext>,
  ): void;
  mutateAsync(
    variables: TVariables,
    callOptions?: MutateCallOptions<TData, TError, TVariables, TContext>,
  ): Promise<TData>;
  reset(): void;
  dispose(): void;
}

/** Creates a reactive watcher for executing mutations with optimistic rollback and callbacks. */
export function createMutationWatcher<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
>(
  client: QueryClient,
  initialOptions: MutationSpec<TData, TError, TVariables, TContext>,
): MutationWatcherHandle<TData, TError, TVariables, TContext> {
  let options = client.defaultMutationOptions(initialOptions);
  let currentEntry: MutationEntry<TData, TError, TVariables, TContext> | undefined;
  let currentResult!: MutationSnapshot<TData, TError, TVariables, TContext>;
  const listeners = new Set<() => void>();

  const listenerRef: MutationObserverListener<TData, TError, TVariables, TContext> = {
    onMutationUpdate(): void {
      recompute(false);
    },
  };

  function recompute(silent = false): void {
    const prev = currentResult;
    const state: MutationEntryState<TData, TError, TVariables, TContext> = currentEntry
      ? currentEntry.state
      : {
          context: undefined,
          data: undefined,
          error: null,
          failureCount: 0,
          failureReason: null,
          isPaused: false,
          status: "idle",
          variables: undefined,
          submittedAt: 0,
        };
    currentResult = deriveMutationSnapshot(state, { reset, mutate, mutateAsync });
    if (!silent && prev !== undefined) {
      for (const l of Array.from(listeners)) {
        if (listeners.has(l)) l();
      }
    }
  }

  function reset(): void {
    if (currentEntry) {
      currentEntry.removeWatcher(listenerRef);
      currentEntry = undefined;
    }
    recompute(false);
  }

  async function mutateAsync(
    variables: TVariables,
    callOptions?: MutateCallOptions<TData, TError, TVariables, TContext>,
  ): Promise<TData> {
    if (currentEntry) {
      currentEntry.removeWatcher(listenerRef);
    }
    options = client.defaultMutationOptions(options);
    const entry = client.getMutationCache().build<TData, TError, TVariables, TContext>(options);
    currentEntry = entry;
    entry.addWatcher(listenerRef);
    recompute(false);

    try {
      const data = await entry.execute(variables);
      await callOptions?.onSuccess?.(data, variables, entry.state.context as TContext);
      await callOptions?.onSettled?.(data, null, variables, entry.state.context);
      return data;
    } catch (error) {
      await callOptions?.onError?.(error as TError, variables, entry.state.context);
      await callOptions?.onSettled?.(undefined, error as TError, variables, entry.state.context);
      throw error;
    }
  }

  function mutate(
    variables: TVariables,
    callOptions?: MutateCallOptions<TData, TError, TVariables, TContext>,
  ): void {
    void mutateAsync(variables, callOptions).catch(() => undefined);
  }

  recompute(true);

  return {
    get: () => currentResult,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(nextOptions): void {
      options = client.defaultMutationOptions(nextOptions);
    },
    mutate,
    mutateAsync,
    reset,
    dispose(): void {
      listeners.clear();
      if (currentEntry) {
        currentEntry.removeWatcher(listenerRef);
        currentEntry = undefined;
      }
    },
  };
}
