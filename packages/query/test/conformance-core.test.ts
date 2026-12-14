import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  CancelledError,
  InfiniteQueryObserver,
  MutationCache,
  MutationObserver,
  QueriesObserver,
  QueryCache,
  QueryClient,
  QueryObserver,
  createManualClock,
  createManualSignal,
  defaultShouldDehydrateMutation,
  defaultShouldDehydrateQuery,
  dehydrate,
  environmentManager,
  focusManager,
  hashKey,
  hydrate,
  infiniteQueryOptions,
  isCancelledError,
  keepPreviousData,
  matchMutation,
  matchQuery,
  mutationOptions,
  notifyManager,
  onlineManager,
  partialMatchKey,
  queryOptions,
  replaceEqualDeep,
  syncQueryClientAcrossTabs,
  timeoutManager,
} from "../src/live/index";

const flushMicrotasks = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
  }
};

afterEach(() => {
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
  environmentManager.reset();
});

describe("Query core conformance", () => {
  it("resetQueries preserves attached watchers, resets to pending, and refetches enabled active queries", async () => {
    const clock = createManualClock(1_000);
    const client = new QueryClient({ clock });
    let round = 0;
    const events: string[] = [];

    const observer = new QueryObserver(client, {
      queryKey: ["item", 1],
      staleTime: 60_000,
      queryFn: async () => `round-${++round}`,
    });
    const unsub = observer.subscribe((res) => {
      events.push(`${res.status}:${res.fetchStatus}:${res.data ?? "none"}`);
    });
    await flushMicrotasks();
    expect(observer.getCurrentResult().data).toBe("round-1");

    await client.resetQueries({ queryKey: ["item", 1] });
    await flushMicrotasks();

    expect(observer.getCurrentResult().data).toBe("round-2");
    expect(events.some((e) => e.startsWith("pending:"))).toBe(true);
    expect(events[events.length - 1]).toBe("success:idle:round-2");
    unsub();

    // initialData is restored on reset and disabled watchers do not trigger network refetches
    let disabledCalls = 0;
    const disabledObs = new QueryObserver(client, {
      queryKey: ["seeded"],
      initialData: "initial-seed",
      enabled: false,
      queryFn: async () => `fetched-${++disabledCalls}`,
    });
    const unsubDisabled = disabledObs.subscribe(() => undefined);
    client.setQueryData(["seeded"], "mutated");
    expect(disabledObs.getCurrentResult().data).toBe("mutated");
    await client.resetQueries({ queryKey: ["seeded"] });
    expect(disabledObs.getCurrentResult().data).toBe("initial-seed");
    expect(disabledCalls).toBe(0);
    unsubDisabled();
  });

  it("supports QueryCache and MutationCache lifecycle callbacks and custom cache instances", async () => {
    const log: string[] = [];
    const queryCache = new QueryCache({
      onSuccess: (data, q) => log.push(`q:ok:${String(q.queryKey[0])}:${String(data)}`),
      onError: (err, q) => log.push(`q:err:${String(q.queryKey[0])}:${err.message}`),
      onSettled: (_d, err, q) => log.push(`q:settled:${String(q.queryKey[0])}:${err ? "err" : "ok"}`),
    });
    const mutationCache = new MutationCache({
      onMutate: (vars) => {
        log.push(`m:mutate:${String(vars)}`);
        return { tag: "from-cache" };
      },
      onSuccess: (data, _vars, ctx) => log.push(`m:ok:${String(data)}:${JSON.stringify(ctx)}`),
      onError: (err) => log.push(`m:err:${(err as Error).message}`),
      onSettled: (_d, err) => log.push(`m:settled:${err ? "err" : "ok"}`),
    });
    const client = new QueryClient({
      clock: createManualClock(1_000),
      queryCache,
      mutationCache,
    });

    await client.fetchQuery({ queryKey: ["ok-q"], queryFn: async () => "val" });
    await expect(
      client.fetchQuery({
        queryKey: ["err-q"],
        retry: 0,
        queryFn: async () => {
          throw new Error("boom");
        },
      }),
    ).rejects.toThrow("boom");

    const foundOk = queryCache.find({ queryKey: ["ok-q"] });
    expect(foundOk?.state.data).toBe("val");
    expect(queryCache.findAll({ predicate: (r) => r.queryKey[0] === "err-q" })).toHaveLength(1);

    const mut = new MutationObserver<string, Error, number>(client, {
      mutationKey: ["save"],
      mutationFn: async (v) => `saved:${v}`,
    });
    await mut.mutate(9);
    expect(mutationCache.find({ mutationKey: ["save"] })?.state.status).toBe("success");

    expect(log).toEqual([
      "q:ok:ok-q:val",
      "q:settled:ok-q:ok",
      "q:err:err-q:boom",
      "q:settled:err-q:err",
      "m:mutate:9",
      "m:ok:saved:9:{\"tag\":\"from-cache\"}",
      "m:settled:ok",
    ]);
  });

  it("supports queryKeyHashFn, structuralSharing modes, select error recovery, and QueryFnContext.client", async () => {
    const client = new QueryClient({ clock: createManualClock(1_000) });

    // Custom hash function maps upper/lowercase keys to one entry
    let seenClient: unknown;
    const data = await client.fetchQuery({
      queryKey: ["CaseKey", "AbC"] as const,
      queryKeyHashFn: (key) => JSON.stringify(key).toLowerCase(),
      queryFn: async (ctx) => {
        seenClient = ctx.client;
        return { items: [{ id: 1 }] };
      },
    });
    expect(seenClient).toBe(client);
    expect(client.getQueryCache().get('["casekey","abc"]')?.state.data).toEqual(data);

    // structuralSharing: false preserves fresh object identity across setQueryData
    const firstObj = { a: 1 };
    const secondObj = { a: 1 };
    client.setQueryDefaults(["no-share"], { structuralSharing: false });
    client.setQueryData(["no-share"], firstObj);
    const noShareEntry = client.getQueryCache().build({ queryKey: ["no-share"], structuralSharing: false });
    client.setQueryData(["no-share"], secondObj);
    expect(noShareEntry.state.data).toBe(secondObj);

    // Custom structuralSharing function using replaceEqualDeep
    const customSpy = vi.fn((oldVal: unknown, nextVal: unknown) => replaceEqualDeep(oldVal, nextVal));
    await client.fetchQuery({
      queryKey: ["custom-share"],
      structuralSharing: customSpy,
      queryFn: async () => ({ ok: true }),
    });
    expect(customSpy).toHaveBeenCalledTimes(1);

    // select throwing surfaces cleanly as error state and recovers when next payload succeeds
    let payloadValue = 0;
    const obs = new QueryObserver(client, {
      queryKey: ["select-err"],
      staleTime: 0,
      queryFn: async () => ({ v: payloadValue }),
      select: (d) => {
        if (d.v === 0) throw new Error("bad-selection");
        return d.v * 10;
      },
    });
    const unsub = obs.subscribe(() => undefined);
    await flushMicrotasks();
    expect(obs.getCurrentResult().isError).toBe(true);
    expect(obs.getCurrentResult().error?.message).toBe("bad-selection");

    payloadValue = 2;
    await obs.refetch();
    expect(obs.getCurrentResult().isSuccess).toBe(true);
    expect(obs.getCurrentResult().data).toBe(20);
    unsub();
  });

  it("evaluates dynamic callbacks with Query object, static staleTime, placeholderData, and pre-seeded subscribe", async () => {
    const clock = createManualClock(1_000);
    const focus = createManualSignal(true);
    const client = new QueryClient({ clock, focus });

    // Pre-seeded stale data triggers fetch when observer subscribes
    client.setQueryData(["preseed"], "stale-val", { updatedAt: 0 });
    const preObs = new QueryObserver(client, {
      queryKey: ["preseed"],
      staleTime: 0,
      queryFn: async () => "fresh-val",
    });
    const unsubPre = preObs.subscribe(() => undefined);
    await flushMicrotasks();
    expect(preObs.getCurrentResult().data).toBe("fresh-val");
    unsubPre();

    // Dynamic refetchInterval starts and stops polling as query state changes
    let pollRound = 0;
    const pollObs = new QueryObserver<string>(client, {
      queryKey: ["dyn-poll"],
      queryFn: async () => (++pollRound < 3 ? "preparing" : "ready"),
      refetchInterval: (query) => (query.state.data === "preparing" ? 250 : false),
    });
    const unsubPoll = pollObs.subscribe(() => undefined);
    await flushMicrotasks();
    expect(pollObs.getCurrentResult().data).toBe("preparing");
    clock.advanceBy(250);
    await flushMicrotasks();
    expect(pollRound).toBe(2);
    clock.advanceBy(250);
    await flushMicrotasks();
    expect(pollObs.getCurrentResult().data).toBe("ready");
    clock.advanceBy(1_000);
    await flushMicrotasks();
    expect(pollRound).toBe(3);
    unsubPoll();

    // Static staleTime stays fresh across large clock ticks
    let staticFetches = 0;
    const staticObs = new QueryObserver(client, {
      queryKey: ["static-q"],
      staleTime: "static",
      queryFn: async () => `s-${++staticFetches}`,
    });
    const uStatic = staticObs.subscribe(() => undefined);
    await flushMicrotasks();
    expect(staticObs.getCurrentResult().isStale).toBe(false);
    clock.advanceBy(99_999_999);
    expect(staticObs.getCurrentQuery().isStale()).toBe(false);
    expect(staticObs.getCurrentQuery().isStaleByTime(1_000)).toBe(true);
    uStatic();

    // placeholderData receives (previousValue, previousQuery) and interacts with select
    const phObs = new QueryObserver<{ raw: number }, Error, string>(client, {
      queryKey: ["ph", 1],
      queryFn: async ({ queryKey }) => ({ raw: Number(queryKey[1]) }),
      select: (d) => `v:${d.raw}`,
      placeholderData: keepPreviousData,
    });
    const uPh = phObs.subscribe(() => undefined);
    await flushMicrotasks();
    expect(phObs.getCurrentResult().data).toBe("v:1");

    let seenPrevQueryKey: readonly unknown[] | undefined;
    phObs.setOptions({
      queryKey: ["ph", 2],
      queryFn: async () => ({ raw: 2 }),
      select: (d) => `v:${d.raw}`,
      placeholderData: (prevVal, prevQuery) => {
        seenPrevQueryKey = prevQuery?.queryKey;
        return prevVal;
      },
    });
    const optimistic = phObs.getCurrentResult();
    expect(optimistic.isPlaceholderData).toBe(true);
    expect(optimistic.data).toBe("v:1");
    expect(seenPrevQueryKey).toEqual(["ph", 1]);
    await flushMicrotasks();
    expect(phObs.getCurrentResult().isPlaceholderData).toBe(false);
    expect(phObs.getCurrentResult().data).toBe("v:2");
    uPh();
  });

  it("handles InfiniteQueryObserver select, placeholderData, fetchNextPage boundary, and fetchInfiniteQuery pages", async () => {
    const client = new QueryClient({ clock: createManualClock(1_000) });

    // Multi-page prefetch via pages option
    const multi = await client.fetchInfiniteQuery({
      queryKey: ["multi"],
      initialPageParam: 1,
      pages: 3,
      queryFn: async ({ pageParam }) => `p${pageParam}`,
      getNextPageParam: (_l, _a, p) => (p < 5 ? p + 1 : undefined),
    });
    expect(multi.pages).toEqual(["p1", "p2", "p3"]);

    // InfiniteQueryObserver with select transforming InfiniteData while keeping pagination flags accurate
    let fetchCalls = 0;
    const infObs = new InfiniteQueryObserver<number, Error, readonly number[], readonly [string, number], number>(client, {
      queryKey: ["inf-sel", 1],
      initialPageParam: 1,
      queryFn: async ({ pageParam }) => {
        fetchCalls += 1;
        return pageParam * 10;
      },
      getNextPageParam: (_l, _a, lastParam) => (lastParam < 2 ? lastParam + 1 : undefined),
      select: (data) => data.pages.flat(),
      placeholderData: keepPreviousData,
    });
    const unsubInf = infObs.subscribe(() => undefined);
    await flushMicrotasks();
    expect(infObs.getCurrentResult().data).toEqual([10]);
    expect(infObs.getCurrentResult().hasNextPage).toBe(true);

    await infObs.fetchNextPage();
    expect(infObs.getCurrentResult().data).toEqual([10, 20]);
    expect(infObs.getCurrentResult().hasNextPage).toBe(false);

    // Calling fetchNextPage when !hasNextPage is a no-op
    const callsBeforeNoop = fetchCalls;
    await infObs.fetchNextPage();
    expect(fetchCalls).toBe(callsBeforeNoop);
    unsubInf();
  });

  it("supports QueriesObserver, queryOptions/mutationOptions, 0-arg mutate, and global managers", async () => {
    const clock = createManualClock(1_000);
    const client = new QueryClient({ clock });

    const numOpt = queryOptions({
      queryKey: ["typed-num"] as const,
      queryFn: async () => 42,
    });
    const infOpt = infiniteQueryOptions({
      queryKey: ["typed-inf"] as const,
      initialPageParam: 0,
      queryFn: async ({ pageParam }) => `item-${pageParam}`,
      getNextPageParam: () => undefined,
    });
    const mutOpt = mutationOptions({
      mutationFn: async () => "void-ok",
    });

    await client.fetchQuery(numOpt);
    const numVal = client.getQueryData(numOpt.queryKey);
    expect(numVal).toBe(42);
    await client.prefetchInfiniteQuery(infOpt);
    expect(client.getQueryData(infOpt.queryKey)?.pages).toEqual(["item-0"]);

    const mutObs = new MutationObserver(client, mutOpt);
    await expect(mutObs.mutate()).resolves.toBe("void-ok");
    mutObs.destroy();

    const qObs = new QueriesObserver(
      client,
      [numOpt, { queryKey: ["typed-str"], queryFn: async () => "hello" }],
      { combine: (res) => `${String(res[0]?.data)}:${String(res[1]?.data)}` },
    );
    const unsubQ = qObs.subscribe(() => undefined);
    await flushMicrotasks();
    expect(qObs.getCurrentResult()).toBe("42:hello");
    unsubQ();

    // Global focus/online/notify/environment managers work with default QueryClient
    const defaultClient = new QueryClient();
    defaultClient.mount();
    let globalFetches = 0;
    const globalObs = new QueryObserver(defaultClient, {
      queryKey: ["global-mgr"],
      staleTime: 0,
      refetchOnWindowFocus: true,
      queryFn: async () => `g-${++globalFetches}`,
    });
    const uGlobal = globalObs.subscribe(() => undefined);
    await flushMicrotasks();
    expect(globalFetches).toBe(1);

    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await flushMicrotasks();
    expect(globalFetches).toBe(2);

    expect(hashKey(["a", { b: 1, a: 2 }])).toBe('["a",{"a":2,"b":1}]');
    expect(partialMatchKey(["a", { x: 1, y: 2 }], ["a", { x: 1 }])).toBe(true);
    expect(matchQuery({ queryKey: ["a"], queryHash: '["a"]', state: globalObs.getCurrentQuery().state, staleTime: 0, observerCount: 1 }, { fetchStatus: "idle" }, Date.now())).toBe(true);
    expect(matchMutation({ mutationKey: ["m"], state: mutObs.getCurrentResult() as never }, { mutationKey: ["m"] })).toBe(true);

    const err = new CancelledError({ silent: true });
    expect(isCancelledError(err)).toBe(true);

    const packed = dehydrate(defaultClient);
    expect(defaultShouldDehydrateQuery({ queryKey: ["global-mgr"], queryHash: '["global-mgr"]', state: globalObs.getCurrentQuery().state })).toBe(true);
    expect(defaultShouldDehydrateMutation({ mutationKey: undefined, state: { context: undefined, data: undefined, error: null, failureCount: 0, failureReason: null, isPaused: true, status: "pending", variables: undefined, submittedAt: 0 } })).toBe(true);

    const hydratedClient = new QueryClient();
    hydrate(hydratedClient, packed);
    expect(hydratedClient.getQueryData(["global-mgr"])).toBe("g-2");

    // Clean up
    expect(typeof timeoutManager.setTimeout).toBe("function");
    expect(typeof notifyManager.batch).toBe("function");
    uGlobal();
    defaultClient.dispose();
    hydratedClient.dispose();
  });

  it("preserves demand-abort semantics on infinite queries", async () => {
    const clock = createManualClock(1_000);
    const client = new QueryClient({ clock });

    let resolveIgnored!: (v: string) => void;
    const ignoredObs = new InfiniteQueryObserver(client, {
      queryKey: ["inf-no-signal"],
      initialPageParam: 0,
      getNextPageParam: () => undefined,
      queryFn: () =>
        new Promise<string>((resolve) => {
          resolveIgnored = resolve;
        }),
    });
    const unsubIgnored = ignoredObs.subscribe(() => undefined);
    await Promise.resolve();
    const ignoredEntry = client.getQueryCache().find({ queryKey: ["inf-no-signal"] });
    expect(ignoredEntry).toBeDefined();
    unsubIgnored();
    expect(ignoredEntry?.state.fetchPhase).toBe("fetching");
    resolveIgnored("done");
    await flushMicrotasks();
    expect(ignoredEntry?.state.status).toBe("success");
    expect(ignoredEntry?.state.data).toEqual({ pages: ["done"], pageParams: [0] });

    let consumedAborted = false;
    const abortObs = new InfiniteQueryObserver(client, {
      queryKey: ["inf-with-signal"],
      initialPageParam: 0,
      getNextPageParam: () => undefined,
      queryFn: ({ signal }) =>
        new Promise<string>((_resolve, reject) => {
          signal.addEventListener("abort", () => {
            consumedAborted = true;
            reject(new Error("aborted"));
          });
        }),
    });
    const unsubAbort = abortObs.subscribe(() => undefined);
    await Promise.resolve();
    unsubAbort();
    await flushMicrotasks();
    expect(consumedAborted).toBe(true);
    client.dispose();
  });

  it("relays broadcast sync messages when default senderIds are generated", () => {
    const listeners = new Set<(event: { readonly data: unknown }) => void>();
    const createChannel = () => {
      const ch = {
        onmessage: null as ((event: { readonly data: unknown }) => void) | null,
        postMessage(data: unknown) {
          for (const listener of listeners) {
            if (listener !== ch.onmessage) listener({ data });
          }
        },
        close() {
          if (ch.onmessage) listeners.delete(ch.onmessage);
        },
      };
      queueMicrotask(() => {
        if (ch.onmessage) listeners.add(ch.onmessage);
      });
      return ch;
    };
    const clientA = new QueryClient();
    const clientB = new QueryClient();
    const channelA = createChannel();
    const channelB = createChannel();
    const channels = [channelA, channelB];
    let idx = 0;
    const factory = () => channels[idx++]!;
    const stopA = beveloSync(clientA, factory);
    const stopB = beveloSync(clientB, factory);
    listeners.add(channelA.onmessage!);
    listeners.add(channelB.onmessage!);
    clientA.setQueryData(["broadcast-key"], "hello");
    expect(clientB.getQueryData(["broadcast-key"])).toBe("hello");
    stopA();
    stopB();
    clientA.dispose();
    clientB.dispose();
  });
});

function beveloSync(
  client: QueryClient,
  createChannel: (name: string) => { postMessage(m: unknown): void; onmessage: ((e: { readonly data: unknown }) => void) | null; close(): void },
): () => void {
  return syncQueryClientAcrossTabs({ queryClient: client, createChannel });
}
