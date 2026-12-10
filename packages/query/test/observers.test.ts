import { describe, expect, it, vi } from "vite-plus/test";
import {
  InfiniteQueryObserver,
  MutationObserver,
  QueriesObserver,
  QueryClient,
  QueryObserver,
  createManualClock,
  createManualSignal,
  keepPrevious,
  skipToken,
  watchInfiniteQuery,
  watchMutation,
  watchQueries,
  watchQuery,
} from "../src/live/index";
import type { InfiniteQueryFn, InfiniteQueryFnContext, PageData, QueryLike } from "../src/live/index";

const flushMicrotasks = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve();
  }
};

describe("Query watchers & reactive optimizations", () => {
  it("skips subscriber notifications for unaccessed tracked properties", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });
    let count = 0;

    const watcher = watchQuery(client, {
      queryKey: ["tracked"],
      staleTime: 0,
      queryFn: async () => ({ constant: "same", seq: ++count }),
      select: (raw) => raw.constant,
    });

    let notifications = 0;
    const unsub = watcher.subscribe(() => {
      notifications += 1;
      const tracked = watcher.track(watcher.get());
      // Only read `data`; never read `isFetching` or `dataUpdatedAt`.
      void tracked.data;
    });

    await Promise.resolve();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 10));
    const afterFirst = notifications;
    expect(watcher.get().data).toBe("same");

    await client.invalidateQueries({ queryKey: ["tracked"] });
    await new Promise((r) => setTimeout(r, 10));
    // `data` stayed "same" (via select) and `isFetching` was never read, so zero notifications fired.
    expect(notifications).toBe(afterFirst);
    unsub();
  });

  it("preserves previous key data as placeholder when using keepPrevious", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });
    const watcher = watchQuery(client, {
      queryKey: ["page", 1],
      placeholderData: keepPrevious,
      queryFn: async ({ queryKey }) => `data-${String(queryKey[1])}`,
    });

    const unsub = watcher.subscribe(() => undefined);
    await new Promise((r) => setTimeout(r, 10));
    expect(watcher.get().data).toBe("data-1");

    watcher.update({
      queryKey: ["page", 2],
      placeholderData: keepPrevious,
      queryFn: async ({ queryKey }) => {
        await new Promise((r) => setTimeout(r, 15));
        return `data-${String(queryKey[1])}`;
      },
    });

    const duringTransition = watcher.get();
    expect(duringTransition.data).toBe("data-1");
    expect(duringTransition.isPlaceholderData).toBe(true);

    await new Promise((r) => setTimeout(r, 25));
    expect(watcher.get().data).toBe("data-2");
    expect(watcher.get().isPlaceholderData).toBe(false);
    unsub();
  });

  it("stays idle under skipToken and runs refetchInterval using injected clock", async () => {
    const clock = createManualClock(1000);
    const focus = createManualSignal(true);
    const client = new QueryClient({ clock, focus });
    const fn = vi.fn(async () => "tick");

    const skipped = watchQuery(client, {
      queryKey: ["skipped"],
      queryFn: skipToken,
    });
    const unsubSkipped = skipped.subscribe(() => undefined);
    expect(skipped.get().isPending).toBe(true);
    expect(skipped.get().isFetching).toBe(false);
    unsubSkipped();

    const polling = watchQuery(client, {
      queryKey: ["poll"],
      refetchInterval: 500,
      queryFn: fn,
    });
    const unsubPoll = polling.subscribe(() => undefined);
    await flushMicrotasks();
    expect(fn).toHaveBeenCalledTimes(1);

    clock.advanceBy(500);
    await flushMicrotasks();
    expect(fn).toHaveBeenCalledTimes(2);

    focus.set(false);
    clock.advanceBy(500);
    await flushMicrotasks();
    expect(fn).toHaveBeenCalledTimes(2);

    unsubPoll();
  });

  it("handles infinite query forward/backward pagination and maxPages clamping", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });

    const watcher = watchInfiniteQuery(client, {
      queryKey: ["feed"],
      initialPageParam: 1,
      maxPages: 2,
      queryFn: async ({ pageParam }) => `item-${pageParam}`,
      getNextPageParam: (_last, _all, lastParam) => (lastParam < 5 ? lastParam + 1 : undefined),
      getPreviousPageParam: (_first, _all, firstParam) => (firstParam > 1 ? firstParam - 1 : undefined),
    });

    const unsub = watcher.subscribe(() => undefined);
    await new Promise((r) => setTimeout(r, 10));
    expect(watcher.get().data).toEqual({ pages: ["item-1"], pageParams: [1] });
    expect(watcher.get().hasNextPage).toBe(true);
    expect(watcher.get().hasPreviousPage).toBe(false);

    await watcher.fetchNextPage();
    expect(watcher.get().data).toEqual({ pages: ["item-1", "item-2"], pageParams: [1, 2] });

    await watcher.fetchNextPage();
    expect(watcher.get().data).toEqual({ pages: ["item-2", "item-3"], pageParams: [2, 3] });
    expect(watcher.get().hasPreviousPage).toBe(true);

    await watcher.fetchPreviousPage();
    expect(watcher.get().data).toEqual({ pages: ["item-1", "item-2"], pageParams: [1, 2] });
    unsub();
  });

  it("resolves an ordinary query promise with selected data", async () => {
    const client = new QueryClient({ clock: createManualClock(1000) });
    const watcher = watchQuery(client, {
      queryKey: ["selected-promise"],
      queryFn: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return { name: "Ada" };
      },
      select: (raw) => raw.name,
    });

    const unsub = watcher.subscribe(() => undefined);
    await flushMicrotasks();
    await expect(watcher.get().promise).resolves.toBe("Ada");
    unsub();
  });

  it("resolves an infinite query promise with selected data", async () => {
    const client = new QueryClient({ clock: createManualClock(1000) });
    const watcher = watchInfiniteQuery(client, {
      queryKey: ["selected-infinite-promise"],
      initialPageParam: 0,
      queryFn: async ({ pageParam }) => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return { items: [pageParam] };
      },
      getNextPageParam: () => undefined,
      select: (raw) => raw.pages.flatMap((page) => page.items),
    });

    const unsub = watcher.subscribe(() => undefined);
    await flushMicrotasks();
    await expect(watcher.get().promise).resolves.toEqual([0]);
    unsub();
  });

  it("uses pagination behavior when an active infinite query is invalidated", async () => {
    const client = new QueryClient({ clock: createManualClock(1000) });
    const watcher = watchInfiniteQuery(client, {
      queryKey: ["invalidated-feed"],
      initialPageParam: 0,
      queryFn: async ({ pageParam }) => `page-${pageParam}`,
      getNextPageParam: (_last, _all, param) => (param < 2 ? param + 1 : undefined),
    });

    const unsub = watcher.subscribe(() => undefined);
    await flushMicrotasks();
    expect(watcher.get().data).toEqual({ pages: ["page-0"], pageParams: [0] });

    await client.invalidateQueries({ queryKey: ["invalidated-feed"] });
    await flushMicrotasks();
    expect(watcher.get().data).toEqual({ pages: ["page-0"], pageParams: [0] });
    unsub();
  });

  it("uses the infinite persister for initial, directional, and invalidated page fetches", async () => {
    const client = new QueryClient({ clock: createManualClock(1000) });
    type PersistedKey = readonly ["persisted-feed"];
    const persister = vi.fn(
      async (
        queryFn: InfiniteQueryFn<string, PersistedKey, number>,
        context: InfiniteQueryFnContext<PersistedKey, number>,
        query: QueryLike<PageData<string, number>, Error, PersistedKey>,
      ) => {
        expect(query.queryKey).toEqual(["persisted-feed"]);
        return queryFn(context);
      },
    );
    const watcher = watchInfiniteQuery(client, {
      queryKey: ["persisted-feed"] as const,
      initialPageParam: 0,
      queryFn: async ({ pageParam }) => `page-${pageParam}`,
      getNextPageParam: (_last, _all, param) => (param < 1 ? param + 1 : undefined),
      persister,
    });

    const unsub = watcher.subscribe(() => undefined);
    await flushMicrotasks();
    expect(watcher.get().data).toEqual({ pages: ["page-0"], pageParams: [0] });

    await watcher.fetchNextPage();
    expect(watcher.get().data).toEqual({ pages: ["page-0", "page-1"], pageParams: [0, 1] });

    await client.invalidateQueries({ queryKey: ["persisted-feed"] });
    await flushMicrotasks();
    expect(watcher.get().data).toEqual({ pages: ["page-0", "page-1"], pageParams: [0, 1] });
    expect(persister.mock.calls.map(([, context]) => context.pageParam)).toEqual([0, 1, 0, 1]);
    unsub();
  });

  it("combines parallel queries via createQueriesWatcher", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });

    const combined = watchQueries(client,
      [
        { queryKey: ["q", 1], queryFn: async () => 1 },
        { queryKey: ["q", 2], queryFn: async () => 2 },
      ],
      (results) => results.map((r) => r.data ?? 0).reduce((a, b) => Number(a) + Number(b), 0),
    );

    const unsub = combined.subscribe(() => undefined);
    await new Promise((r) => setTimeout(r, 15));
    expect(combined.get()).toBe(3);

    const plain = watchQueries(client, [
      { queryKey: ["q", 1], queryFn: async () => 1 },
    ]);
    const unsubPlain = plain.subscribe(() => undefined);
    await flushMicrotasks();
    expect(plain.get().map((r) => r.data)).toEqual([1]);

    plain.update([
      { queryKey: ["q", 1], queryFn: async () => 1 },
      { queryKey: ["q", 2], queryFn: async () => 2 },
    ]);
    await flushMicrotasks();
    expect(plain.get().map((r) => r.data)).toEqual([1, 2]);
    unsubPlain();
    unsub();
  });

  it("handles mutation watcher callbacks, failure state, reset, and infinite refetch", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });
    const events: string[] = [];

    const mut = watchMutation<string, Error, number, string>(client, {
      onMutate: (n) => {
        events.push(`mut:${n}`);
        return `ctx:${n}`;
      },
      mutationFn: async (n) => {
        if (n < 0) throw new Error("neg");
        return `ok:${n}`;
      },
      onSuccess: (d, _v, c) => {
        events.push(`ok:${d}:${c}`);
      },
      onError: (e) => {
        events.push(`err:${e.message}`);
      },
      onSettled: () => {
        events.push("settled");
      },
    });

    const unsubMut = mut.subscribe(() => undefined);
    mut.mutate(4, {
      onSuccess: (d) => {
        events.push(`call-ok:${d}`);
      },
      onSettled: () => {
        events.push("call-settled");
      },
    });
    await flushMicrotasks();
    expect(mut.get().isSuccess).toBe(true);
    expect(mut.get().data).toBe("ok:4");
    expect(events).toContain("call-ok:ok:4");
    expect(events).toContain("call-settled");

    mut.mutate(-1, {
      onError: (e) => {
        events.push(`call-err:${e.message}`);
      },
    });
    await flushMicrotasks();
    expect(mut.get().isError).toBe(true);
    expect(events).toContain("call-err:neg");

    mut.reset();
    expect(mut.get().isIdle).toBe(true);
    mut.dispose();
    unsubMut();

    let round = 0;
    const inf = watchInfiniteQuery(client, {
      queryKey: ["inf-refetch"],
      initialPageParam: 1,
      queryFn: async ({ pageParam }) => `${round}:${pageParam}`,
      getNextPageParam: (_last, _all, lastParam) => (lastParam < 2 ? lastParam + 1 : undefined),
    });
    const unsubInf = inf.subscribe(() => undefined);
    await flushMicrotasks();
    await inf.fetchNextPage();
    expect(inf.get().data?.pages).toEqual(["0:1", "0:2"]);

    round = 1;
    await inf.refetch();
    expect(inf.get().data?.pages).toEqual(["1:1", "1:2"]);
    unsubInf();
  });
});

describe("Observer class and option compatibility", () => {
  it("exposes TanStack observer methods with stable function identity", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });

    const queryObserver = new QueryObserver(client, {
      queryKey: ["observer-methods"],
      queryFn: async () => "ok",
    });
    const queryMethods = [
      "bindMethods",
      "createResult",
      "fetch",
      "hasListeners",
      "onQueryUpdate",
      "onSubscribe",
      "onUnsubscribe",
      "shouldFetchOnReconnect",
      "shouldFetchOnWindowFocus",
      "trackProp",
      "updateResult",
    ] as const;
    for (const name of queryMethods) {
      expect(typeof (queryObserver as unknown as Record<string, unknown>)[name], name).toBe("function");
    }
    const fetchRef = queryObserver.fetch;
    expect(queryObserver.fetch).toBe(fetchRef);
    expect(queryObserver.hasListeners()).toBe(false);

    const infiniteObserver = new InfiniteQueryObserver<number, Error, PageData<number, number>, readonly ["observer-inf"], number>(
      client,
      {
        queryKey: ["observer-inf"],
        initialPageParam: 0,
        queryFn: async ({ pageParam }) => pageParam,
        getNextPageParam: () => undefined,
      },
    );
    for (const name of [...queryMethods, "fetchOptimistic"] as const) {
      expect(typeof (infiniteObserver as unknown as Record<string, unknown>)[name], name).toBe("function");
    }

    const queriesObserver = new QueriesObserver(client, [
      { queryKey: ["observer-q1"], queryFn: async () => 1 },
    ]);
    for (const name of ["getObservers", "getQueries", "hasListeners", "onSubscribe", "onUnsubscribe"] as const) {
      expect(typeof (queriesObserver as unknown as Record<string, unknown>)[name], name).toBe("function");
    }
    expect(queriesObserver.hasListeners()).toBe(false);

    const mutationObserver = new MutationObserver(client, { mutationFn: async () => "m" });
    for (const name of ["bindMethods", "hasListeners", "onMutationUpdate", "onSubscribe", "onUnsubscribe"] as const) {
      expect(typeof (mutationObserver as unknown as Record<string, unknown>)[name], name).toBe("function");
    }
    expect(mutationObserver.hasListeners()).toBe(false);

    queryObserver.destroy();
    infiniteObserver.destroy();
    queriesObserver.destroy();
    mutationObserver.destroy();
  });

  it("uses queryHash as the cache key for watcher-created entries", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });

    const observer = new QueryObserver(client, {
      queryKey: ["hashed", 1] as const,
      queryHash: "synthetic:hash",
      queryFn: async () => "hashed-value",
    });
    const unsub = observer.subscribe(() => undefined);
    await flushMicrotasks();

    const entry = client.getQueryCache().get("synthetic:hash");
    expect(entry).toBeDefined();
    expect(entry).toBe(observer.getCurrentQuery());
    expect(entry?.queryKey).toEqual(["hashed", 1]);
    expect(entry?.state.data).toBe("hashed-value");
    // The default serialized key does not alias the custom hash.
    expect(client.getQueryData(["hashed", 1])).toBeUndefined();

    // A second observer with a different key but the same custom hash reuses the entry.
    const shared = new QueryObserver(client, {
      queryKey: ["hashed", 2] as const,
      queryHash: "synthetic:hash",
      queryFn: async () => "ignored",
    });
    expect(shared.getCurrentQuery()).toBe(entry);
    expect(shared.getCurrentResult().data).toBe("hashed-value");

    shared.destroy();
    unsub();
  });

  it("delegates createResult, trackProp, updateResult, shouldFetch, and fetch to the watcher", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });
    const observer = new QueryObserver(client, {
      queryKey: ["observer-delegates"],
      staleTime: Number.POSITIVE_INFINITY,
      refetchOnWindowFocus: "always",
      refetchOnReconnect: false,
      queryFn: async () => 1,
    });
    const unsub = observer.subscribe(() => undefined);
    await flushMicrotasks();

    const created = observer.createResult(observer.getCurrentQuery(), {
      queryKey: ["observer-delegates"],
      staleTime: 0,
      queryFn: async () => 1,
    });
    expect(created.data).toBe(1);
    expect(created.isStale).toBe(true);

    expect(observer.shouldFetchOnWindowFocus()).toBe(true);
    expect(observer.shouldFetchOnReconnect()).toBe(false);
    expect(observer.hasListeners()).toBe(true);

    observer.trackProp("data");
    client.setQueryData(["observer-delegates"], 2);
    observer.updateResult();
    expect(observer.getCurrentResult().data).toBe(2);

    expect((await observer.fetch()).data).toBe(1);
    unsub();
    expect(observer.hasListeners()).toBe(false);
  });

  it("consumes suspense by defaulting throwOnError and skipping optional refetch of errored entries", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });

    const suspenseObserver = new QueryObserver(client, {
      queryKey: ["suspense-flag"],
      suspense: true,
      queryFn: async () => "ok",
    });
    expect(suspenseObserver.getCurrentQuery().options.throwOnError).toBe(true);
    expect(suspenseObserver.getCurrentQuery().options.suspense).toBe(true);

    let errorFetches = 0;
    await expect(
      client.fetchQuery({
        queryKey: ["suspense-error"],
        retry: 0,
        queryFn: async () => {
          errorFetches += 1;
          throw new Error("boom");
        },
      }),
    ).rejects.toThrow("boom");
    expect(errorFetches).toBe(1);

    const guarded = new QueryObserver(client, {
      queryKey: ["suspense-start"],
      suspense: true,
      queryFn: async () => "ok",
    });
    const unsubGuarded = guarded.subscribe(() => undefined);
    await flushMicrotasks();
    guarded.setOptions({
      queryKey: ["suspense-error"],
      suspense: true,
      retry: 0,
      queryFn: async () => {
        errorFetches += 1;
        throw new Error("boom");
      },
    });
    await flushMicrotasks();
    expect(errorFetches).toBe(1);
    expect(guarded.getCurrentResult().isError).toBe(true);

    // Without suspense, switching to an errored entry triggers the optional refetch.
    const plain = new QueryObserver(client, {
      queryKey: ["plain-start"],
      queryFn: async () => "ok",
    });
    const unsubPlain = plain.subscribe(() => undefined);
    await flushMicrotasks();
    plain.setOptions({
      queryKey: ["suspense-error"],
      retry: 0,
      queryFn: async () => {
        errorFetches += 1;
        throw new Error("boom");
      },
    });
    await flushMicrotasks();
    expect(errorFetches).toBe(2);

    unsubPlain();
    unsubGuarded();
    suspenseObserver.destroy();
    guarded.destroy();
    plain.destroy();
  });

  it("exposes getObservers, getQueries, and listener state on QueriesObserver", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });
    const observer = new QueriesObserver(
      client,
      [
        { queryKey: ["multi-a"], queryFn: async () => "a" },
        { queryKey: ["multi-b"], queryFn: async () => "b" },
      ],
      { combine: (results) => `${String(results[0]?.data)}:${String(results[1]?.data)}` },
    );

    expect(observer.hasListeners()).toBe(false);
    const unsub = observer.subscribe(() => undefined);
    expect(observer.hasListeners()).toBe(true);
    await flushMicrotasks();

    const observers = observer.getObservers();
    expect(observers).toHaveLength(2);
    expect(observers[0]).toBeInstanceOf(QueryObserver);
    expect(observer.getQueries().map((query) => query.queryKey)).toEqual([["multi-a"], ["multi-b"]]);
    expect(observer.getCurrentResult()).toBe("a:b");

    unsub();
    expect(observer.hasListeners()).toBe(false);
    observer.destroy();
  });

  it("supports InfiniteQueryObserver.fetchOptimistic and MutationObserver parity methods", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });

    const spec = {
      queryKey: ["infinite-fetch-optimistic"] as const,
      initialPageParam: 0,
      queryFn: async ({ pageParam }: { readonly pageParam: number }) => pageParam * 10,
      getNextPageParam: () => undefined,
    };
    const infinite = new InfiniteQueryObserver<
      number,
      Error,
      PageData<number, number>,
      readonly ["infinite-fetch-optimistic"],
      number
    >(client, spec);
    const optimistic = await infinite.fetchOptimistic(spec);
    expect(optimistic.data).toEqual({ pages: [0], pageParams: [0] });
    expect(optimistic.hasNextPage).toBe(false);
    infinite.destroy();

    const mutation = new MutationObserver<number, Error, number>(client, {
      mutationFn: async (variables) => variables * 2,
      _defaulted: true,
    });
    const unsub = mutation.subscribe(() => undefined);
    expect(mutation.hasListeners()).toBe(true);
    await mutation.mutate(2);
    expect(mutation.getCurrentResult().data).toBe(4);
    mutation.onMutationUpdate({ type: "continue" });
    expect(mutation.getCurrentResult().isSuccess).toBe(true);
    unsub();
    expect(mutation.hasListeners()).toBe(false);
    mutation.destroy();
  });

  it("dispatches TanStack-compatible behavior and persister options", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });
    const observer = new QueryObserver(client, {
      queryKey: ["compat-options"],
      queryFn: async () => "actual",
      _defaulted: true,
      _optimisticResults: "optimistic",
      experimental_prefetchInRender: true,
      suspense: false,
      behavior: { onFetch: (context) => context.fetchFn() },
      persister: async () => "persisted",
    });
    const unsub = observer.subscribe(() => undefined);
    await flushMicrotasks();
    expect(observer.getCurrentResult().data).toBe("persisted");
    unsub();
    observer.destroy();
  });
});

describe("InfiniteQueryObserver parity surface", () => {
  it("delegates its class methods to the infinite watcher", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });
    const options = {
      queryKey: ["observer-feed"] as const,
      initialPageParam: 1,
      queryFn: async ({ pageParam }: { pageParam: number }) => `row-${pageParam}`,
      getNextPageParam: (_last: string, _all: readonly string[], lastParam: number) => (lastParam < 3 ? lastParam + 1 : undefined),
      getPreviousPageParam: (_first: string, _all: readonly string[], firstParam: number) => (firstParam > 1 ? firstParam - 1 : undefined),
    };
    const observer = new InfiniteQueryObserver(client, options);
    const seen: unknown[] = [];
    const unsubscribe = observer.subscribe((result) => seen.push(result.data));
    observer.onSubscribe();
    observer.bindMethods();
    expect(observer.hasListeners()).toBe(true);

    await flushMicrotasks();
    await new Promise((resolve) => setTimeout(resolve, 5));
    const current = observer.getCurrentResult();
    expect(current.data).toEqual({ pages: ["row-1"], pageParams: [1] });
    expect(observer.getOptimisticResult(observer.options).data).toEqual(current.data);
    expect(observer.createResult(observer.getCurrentQuery(), observer.options).data).toEqual(current.data);

    const trackedKeys: string[] = [];
    const tracked = observer.trackResult(current, (key) => trackedKeys.push(key));
    void tracked.data;
    observer.trackProp("data");
    expect(trackedKeys).toContain("data");
    expect(typeof observer.shouldFetchOnReconnect()).toBe("boolean");
    expect(typeof observer.shouldFetchOnWindowFocus()).toBe("boolean");

    observer.updateResult();
    observer.onQueryUpdate();
    const next = await observer.fetchNextPage({ cancelRefetch: true });
    expect(next.data?.pages).toEqual(["row-1", "row-2"]);
    const previous = await observer.fetchPreviousPage({ cancelRefetch: true });
    expect(previous.data?.pageParams[0]).toBe(1);
    await observer.refetch({ cancelRefetch: false });
    await observer.fetch({ cancelRefetch: false });
    await observer.fetchOptimistic(observer.options);

    observer.onUnsubscribe();
    unsubscribe();
    expect(observer.hasListeners()).toBe(false);
    observer.destroy();
    expect(seen.length).toBeGreaterThan(0);
  });
});
