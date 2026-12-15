// Infinite-query behavior, watcher, and observer.
import { clampPages } from "../../pure/policy";
import { deriveInfiniteSnapshot } from "../../pure/state";
import {
  skipToken,
  type FetchDirection,
  type InfiniteQueryFnContext,
  type InfiniteQuerySpec,
  type InfiniteSnapshot,
  type PageData,
  type QueryKey,
  type QueryRefetchOptions,
  type QuerySnapshot,
} from "../../pure/types";
import type { ReadableStore } from "@bevelo/runtime/store";
import type { FetchStrategy, QueryEntry } from "../cache";
import type { QueryClientCore } from "../client-types";
import { infiniteBaseQuerySpec } from "./infinite-base";
import { createQueryWatcher } from "./query";
import { notifyListeners, shallowInfiniteEqual, shareValue } from "./shared";

export interface InfiniteWatcherHandle<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> extends ReadableStore<InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>> {
  update(options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>): void;
  getOptimistic(options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>): InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>;
  createResult(
    entry: QueryEntry<PageData<TQueryFnData, TPageParam>, TError, TQueryKey>,
    options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
  ): InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>;
  fetchOptimistic(
    options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
  ): Promise<InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>>;
  getCurrentQuery(): QueryEntry<PageData<TQueryFnData, TPageParam>, TError, TQueryKey>;
  track(
    snapshot: InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>,
    onPropTracked?: (key: string) => void,
  ): InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>;
  trackProp(key: string): void;
  hasListeners(): boolean;
  onQueryUpdate(): void;
  updateResult(): void;
  shouldFetchOnWindowFocus(): boolean;
  shouldFetchOnReconnect(): boolean;
  fetchNextPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>>;
  fetchPreviousPage(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>>;
  refetch(options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>>;
  dispose(): void;
}

/** Creates an infinite query pagination behavior shared by `fetchInfiniteQuery` and `createInfiniteWatcher`. */
export function createInfiniteBehavior<
  TQueryFnData,
  TError,
  TQueryKey extends QueryKey,
  TPageParam,
  TData = PageData<TQueryFnData, TPageParam>,
>(
  getSpec: () => InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
  targetPages?: number,
): FetchStrategy<PageData<TQueryFnData, TPageParam>, TError, TQueryKey> {
  return {
    async onFetch(ctx) {
      const spec = getSpec();
      const queryFn = spec.queryFn;
      if (queryFn === undefined || queryFn === skipToken) throw new Error("Missing queryFn for infinite query");

      const oldData = ctx.state.data;
      const oldPages = oldData?.pages ?? [];
      const oldParams = oldData?.pageParams ?? [];
      const dir = ctx.direction;

      const fetchPage = (pageParam: TPageParam, d?: FetchDirection): Promise<TQueryFnData> => {
        const context: InfiniteQueryFnContext<TQueryKey, TPageParam> = {
          queryKey: spec.queryKey,
          get signal() {
            return ctx.signal;
          },
          meta: spec.meta,
          client: ctx.client,
          pageParam,
          direction: d,
        };
        if (spec.persister !== undefined) return Promise.resolve(spec.persister(queryFn, context, ctx.query));
        return Promise.resolve(queryFn(context));
      };

      if (dir === "forward" && oldPages.length > 0) {
        const nextParam = spec.getNextPageParam(oldPages[oldPages.length - 1]!, oldPages, oldParams[oldParams.length - 1]!, oldParams);
        if (nextParam == null) return oldData!;
        const page = await fetchPage(nextParam, "forward");
        return clampPages({ pages: [...oldPages, page], pageParams: [...oldParams, nextParam] }, spec.maxPages, "forward");
      }

      if (dir === "backward" && oldPages.length > 0 && spec.getPreviousPageParam) {
        const prevParam = spec.getPreviousPageParam(oldPages[0]!, oldPages, oldParams[0]!, oldParams);
        if (prevParam == null) return oldData!;
        const page = await fetchPage(prevParam, "backward");
        return clampPages({ pages: [page, ...oldPages], pageParams: [prevParam, ...oldParams] }, spec.maxPages, "backward");
      }

      const total = Math.max(1, targetPages ?? 0, oldParams.length);
      const pages: TQueryFnData[] = [];
      const pageParams: TPageParam[] = [];
      let current: TPageParam | undefined | null = oldParams[0] ?? spec.initialPageParam;

      for (let i = 0; i < total; i += 1) {
        if ((ctx.isAborted ? ctx.isAborted() : ctx.signal.aborted) || current == null) break;
        const page = await fetchPage(current, dir);
        pages.push(page);
        pageParams.push(current);
        if (i + 1 < total) current = spec.getNextPageParam(page, pages, current, pageParams);
      }

      return clampPages({ pages, pageParams }, spec.maxPages, "forward");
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
  client: QueryClientCore,
  initialOptions: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
): InfiniteWatcherHandle<TQueryFnData, TError, TData, TQueryKey, TPageParam> {
  let spec = initialOptions;
  let currentDir: FetchDirection | undefined;
  let errDir: FetchDirection | undefined;
  let currentSnap!: InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>;
  let lastRaw: PageData<TQueryFnData, TPageParam> | undefined;
  let lastSelectFn: ((data: PageData<TQueryFnData, TPageParam>) => TData) | undefined;
  let lastSelected: TData | undefined;
  let lastRawPromise: Promise<PageData<TQueryFnData, TPageParam>> | undefined;
  let lastPromiseSpec: typeof spec | undefined;
  let lastProjectedPromise: Promise<TData> | undefined;
  const listeners = new Set<() => void>();

  const behavior = createInfiniteBehavior(() => spec);
  const toBase = (input: typeof spec) => infiniteBaseQuerySpec(input, behavior);
  const baseWatcher = createQueryWatcher(client, toBase(spec));

  const wrappedRefetch = async (opts?: QueryRefetchOptions) => {
    currentDir = undefined;
    errDir = undefined;
    currentSnap = compute(await baseWatcher.refetch(opts), spec, false);
    return currentSnap;
  };
  const fetchNextPage = (opts?: QueryRefetchOptions) => fetchDir("forward", opts);
  const fetchPreviousPage = (opts?: QueryRefetchOptions) => fetchDir("backward", opts);

  function projectPromise(rawPromise: Promise<PageData<TQueryFnData, TPageParam>>, activeSpec: typeof spec): Promise<TData> {
    if (rawPromise === lastRawPromise && activeSpec === lastPromiseSpec && lastProjectedPromise !== undefined) {
      return lastProjectedPromise;
    }
    const projectedPromise = rawPromise.then((raw) =>
      activeSpec.select === undefined ? (raw as unknown as TData) : activeSpec.select(raw),
    );
    void projectedPromise.catch(() => undefined);
    lastRawPromise = rawPromise;
    lastPromiseSpec = activeSpec;
    lastProjectedPromise = projectedPromise;
    return projectedPromise;
  }

  function compute(
    base: QuerySnapshot<PageData<TQueryFnData, TPageParam>, TError>,
    activeSpec: typeof spec,
    optimistic: boolean,
  ): InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData> {
    const raw = base.data;
    const pages = raw?.pages ?? [];
    const params = raw?.pageParams ?? [];
    const hasNextPage = pages.length > 0 && activeSpec.getNextPageParam(pages[pages.length - 1]!, pages, params[params.length - 1]!, params) != null;
    const hasPreviousPage =
      pages.length > 0 && activeSpec.getPreviousPageParam !== undefined && activeSpec.getPreviousPageParam(pages[0]!, pages, params[0]!, params) != null;

    let projected: TData | undefined;
    let selectErr: TError | null = null;
    if (raw !== undefined) {
      if (activeSpec.select) {
        if (!optimistic && Object.is(raw, lastRaw) && activeSpec.select === lastSelectFn) {
          projected = lastSelected;
        } else {
          try {
            projected = shareValue(activeSpec.structuralSharing, optimistic ? undefined : lastSelected, activeSpec.select(raw));
            if (!optimistic) {
              lastRaw = raw;
              lastSelectFn = activeSpec.select;
              lastSelected = projected;
            }
          } catch (err) {
            selectErr = err as TError;
          }
        }
      } else {
        projected = raw as unknown as TData;
      }
    }

    const promise = projectPromise(base.promise, activeSpec);
    const projectedBase: QuerySnapshot<TData, TError> =
      selectErr !== null
        ? {
            ...base,
            status: "error",
            data: undefined,
            error: selectErr,
            isPending: false,
            isLoading: false,
            isInitialLoading: false,
            isError: true,
            isLoadingError: true,
            isRefetchError: false,
            isSuccess: false,
            isPlaceholderData: false,
            refetch: wrappedRefetch,
            promise,
          }
        : ({
            ...base,
            data: projected,
            refetch: wrappedRefetch,
            promise,
          } as QuerySnapshot<TData, TError>);

    return deriveInfiniteSnapshot(projectedBase, {
      hasNextPage,
      hasPreviousPage,
      isFetchingNextPage: base.isFetching && currentDir === "forward",
      isFetchingPreviousPage: base.isFetching && currentDir === "backward",
      isFetchNextPageError: base.isError && errDir === "forward",
      isFetchPreviousPageError: base.isError && errDir === "backward",
      fetchNextPage,
      fetchPreviousPage,
    });
  }

  async function fetchDir(direction: FetchDirection, opts?: QueryRefetchOptions) {
    const entry = baseWatcher.getCurrentQuery();
    const pages = entry.state.data?.pages ?? [];
    const params = entry.state.data?.pageParams ?? [];
    if (pages.length > 0) {
      const param =
        direction === "forward"
          ? spec.getNextPageParam(pages[pages.length - 1]!, pages, params[params.length - 1]!, params)
          : spec.getPreviousPageParam?.(pages[0]!, pages, params[0]!, params);
      if (param == null) return currentSnap;
    }
    currentDir = direction;
    errDir = undefined;
    try {
      await entry.fetch(client.defaultQueryOptions(toBase(spec)), {
        cancelRefetch: opts?.cancelRefetch ?? true,
        direction,
      });
      currentDir = undefined;
      currentSnap = compute(baseWatcher.get(), spec, false);
      return currentSnap;
    } catch (err) {
      errDir = direction;
      currentDir = undefined;
      currentSnap = compute(baseWatcher.get(), spec, false);
      if (opts?.throwOnError) throw err;
      return currentSnap;
    }
  }

  currentSnap = compute(baseWatcher.get(), spec, false);
  let baseUnsub: (() => void) | undefined;

  return {
    get: () => currentSnap,
    getCurrentQuery: () => baseWatcher.getCurrentQuery(),
    subscribe(listener): () => void {
      const first = listeners.size === 0;
      listeners.add(listener);
      if (first) {
        baseUnsub = baseWatcher.subscribe(() => {
          const next = compute(baseWatcher.get(), spec, false);
          if (shallowInfiniteEqual(currentSnap, next)) return;
          currentSnap = next;
          notifyListeners(listeners);
        });
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          baseUnsub?.();
          baseUnsub = undefined;
        }
      };
    },
    update(nextOptions) {
      spec = nextOptions;
      baseWatcher.update(toBase(nextOptions));
      const next = compute(baseWatcher.get(), spec, false);
      if (!shallowInfiniteEqual(currentSnap, next)) currentSnap = next;
    },
    getOptimistic: (nextOptions) => compute(baseWatcher.getOptimistic(toBase(nextOptions)), nextOptions, true),
    createResult: (target, nextOptions) =>
      compute(baseWatcher.createResult(target, toBase(nextOptions)), nextOptions, true),
    fetchOptimistic: async (nextOptions) =>
      compute(await baseWatcher.fetchOptimistic(toBase(nextOptions)), nextOptions, true),
    track: (snap, onPropTracked) =>
      baseWatcher.track(snap, onPropTracked),
    trackProp: (key) => baseWatcher.trackProp(key),
    hasListeners: (): boolean => listeners.size > 0,
    onQueryUpdate: () => undefined,
    updateResult() {
      baseWatcher.updateResult();
      const next = compute(baseWatcher.get(), spec, false);
      if (shallowInfiniteEqual(currentSnap, next)) return;
      currentSnap = next;
      notifyListeners(listeners);
    },
    shouldFetchOnWindowFocus: () => baseWatcher.shouldFetchOnWindowFocus(),
    shouldFetchOnReconnect: () => baseWatcher.shouldFetchOnReconnect(),
    fetchNextPage: (opts) => fetchDir("forward", opts),
    fetchPreviousPage: (opts) => fetchDir("backward", opts),
    refetch: wrappedRefetch,
    dispose() {
      listeners.clear();
      baseUnsub?.();
      baseUnsub = undefined;
      baseWatcher.dispose();
    },
  };
}

/** Class observer over a paginated infinite query. */
export class InfiniteQueryObserver<
  TQueryFnData = unknown,
  TError = Error,
  TData = PageData<TQueryFnData, unknown>,
  TQueryKey extends QueryKey = QueryKey,
  TPageParam = unknown,
> {
  readonly #watcher: InfiniteWatcherHandle<TQueryFnData, TError, TData, TQueryKey, TPageParam>;
  options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>;

  constructor(client: QueryClientCore, options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>) {
    this.options = options;
    this.#watcher = createInfiniteWatcher(client, options);
  }

  subscribe = (listener: (result: InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>) => void): (() => void) =>
    this.#watcher.subscribe(() => listener(this.#watcher.get()));

  setOptions(options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>) {
    this.options = options;
    this.#watcher.update(options);
  }

  /** Methods are arrow fields already; kept for TanStack Query parity. */
  bindMethods = () => undefined;

  getCurrentResult = () => this.#watcher.get();
  getOptimisticResult = (options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>) => this.#watcher.getOptimistic(options);
  createResult = (
    query: QueryEntry<PageData<TQueryFnData, TPageParam>, TError, TQueryKey>,
    options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
  ): InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData> => this.#watcher.createResult(query, options);
  getCurrentQuery = () => this.#watcher.getCurrentQuery();
  trackResult = (
    result: InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>,
    onPropTracked?: (key: string) => void,
  ) => this.#watcher.track(result, onPropTracked);
  trackProp = (key: keyof InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>) =>
    this.#watcher.trackProp(String(key));
  hasListeners = () => this.#watcher.hasListeners();
  onQueryUpdate = () => this.#watcher.updateResult();
  onSubscribe = () => undefined;
  onUnsubscribe = () => undefined;
  updateResult = () => this.#watcher.updateResult();
  shouldFetchOnReconnect = (): boolean => this.#watcher.shouldFetchOnReconnect();
  shouldFetchOnWindowFocus = (): boolean => this.#watcher.shouldFetchOnWindowFocus();
  fetch = (options?: QueryRefetchOptions): Promise<InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>> =>
    this.#watcher.refetch({ ...options, cancelRefetch: options?.cancelRefetch ?? true });
  fetchOptimistic = (
    options: InfiniteQuerySpec<TQueryFnData, TError, TData, TQueryKey, TPageParam>,
  ): Promise<InfiniteSnapshot<TQueryFnData, TPageParam, TError, TData>> => this.#watcher.fetchOptimistic(options);
  fetchNextPage = (options?: QueryRefetchOptions) =>
    this.#watcher.fetchNextPage({
      ...options,
      meta: {
        ...options?.meta,
        fetchMore: { ...options?.meta?.fetchMore, direction: "forward" },
      },
    });
  fetchPreviousPage = (options?: QueryRefetchOptions) =>
    this.#watcher.fetchPreviousPage({
      ...options,
      meta: {
        ...options?.meta,
        fetchMore: { ...options?.meta?.fetchMore, direction: "backward" },
      },
    });
  refetch = (options?: QueryRefetchOptions) => this.#watcher.refetch(options);
  destroy = () => this.#watcher.dispose();
}
