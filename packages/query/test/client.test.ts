import { describe, expect, it, vi } from "vite-plus/test";
import {
  QueryClient,
  createManualClock,
  createManualSignal,
  dehydrate,
  hydrate,
  isTaskCancelled,
  streamedQuery,
  watchMutation,
  watchQuery,
} from "../src/live/index";

const flushMicrotasks = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve();
  }
};

describe("QueryClient core behavior", () => {
  it("deduplicates concurrent in-flight fetches for the same key", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });
    const fetcher = vi.fn(async () => ({ ok: true }));

    const [a, b] = await Promise.all([
      client.fetchQuery({ queryKey: ["user", 1], queryFn: fetcher }),
      client.fetchQuery({ queryKey: ["user", 1], queryFn: fetcher }),
    ]);

    expect(a).toEqual({ ok: true });
    expect(b).toBe(a);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("retries failures with injected clock and exposes failure state", async () => {
    const clock = createManualClock(5000);
    const online = createManualSignal(true);
    const client = new QueryClient({ clock, online });
    let calls = 0;

    const promise = client.fetchQuery({
      queryKey: ["flaky"],
      retry: 2,
      retryDelay: (attempt) => (attempt + 1) * 100,
      queryFn: async () => {
        calls += 1;
        if (calls < 3) throw new Error("boom");
        return "recovered";
      },
    });

    await flushMicrotasks();
    expect(calls).toBe(1);

    clock.advanceBy(100);
    await flushMicrotasks();
    expect(calls).toBe(2);

    clock.advanceBy(200);
    await expect(promise).resolves.toBe("recovered");
    expect(calls).toBe(3);
  });

  it("pauses offline requests and automatically resumes on reconnect", async () => {
    const clock = createManualClock(1000);
    const online = createManualSignal(false);
    const client = new QueryClient({ clock, online });
    client.mount();
    const fetcher = vi.fn(async () => "online-data");

    const promise = client.fetchQuery({
      queryKey: ["offline-test"],
      networkMode: "online",
      queryFn: fetcher,
    });

    await Promise.resolve();
    expect(fetcher).not.toHaveBeenCalled();
    expect(client.getQueryState(["offline-test"])?.fetchPhase).toBe("paused");

    online.set(true);
    await expect(promise).resolves.toBe("online-data");
    expect(fetcher).toHaveBeenCalledTimes(1);
    client.dispose();
  });

  it("runs demand-aware cancellation only when queryFn reads signal", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });

    let signalAbortedOnNoRead = false;
    let resolveNoRead!: (val: string) => void;
    const w1 = watchQuery(client, {
      queryKey: ["no-signal"],
      queryFn: () =>
        new Promise<string>((res) => {
          resolveNoRead = res;
        }),
    });
    const unsub1 = w1.subscribe(() => undefined);
    unsub1();
    expect(signalAbortedOnNoRead).toBe(false);
    resolveNoRead("kept");
    await Promise.resolve();

    let signalAborted = false;
    const w2 = watchQuery(client, {
      queryKey: ["with-signal"],
      queryFn: ({ signal }) =>
        new Promise<string>((_res, rej) => {
          signal.addEventListener("abort", () => {
            signalAborted = true;
            rej(new Error("aborted"));
          });
        }),
    });
    const unsub2 = w2.subscribe(() => undefined);
    expect(signalAborted).toBe(false);
    unsub2();
    expect(signalAborted).toBe(true);
  });

  it("garbage-collects inactive cache entries after gcTime elapses", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });

    await client.fetchQuery({
      queryKey: ["ephemeral"],
      gcTime: 2000,
      queryFn: async () => "cached",
    });

    expect(client.getQueryData(["ephemeral"])).toBe("cached");
    clock.advanceBy(1999);
    expect(client.getQueryData(["ephemeral"])).toBe("cached");
    clock.advanceBy(1);
    expect(client.getQueryData(["ephemeral"])).toBeUndefined();
  });

  it("serializes mutations sharing the same scope id and supports onMutate rollback", async () => {
    const clock = createManualClock(1000);
    const activities: { fetching: number; mutating: number }[] = [];
    const client = new QueryClient({
      clock,
      onActivityChange: (a) => activities.push(a),
    });

    client.setQueryData(["count"], 10);
    const order: string[] = [];
    let releaseFirst!: () => void;

    const m1 = watchMutation<number, Error, number, { prev: number | undefined }>(client, {
      scope: { id: "counter" },
      onMutate: (delta) => {
        const prev = client.getQueryData<readonly [string], number>(["count"]);
        client.setQueryData(["count"], (prev ?? 0) + delta);
        return { prev };
      },
      mutationFn: async (delta) => {
        order.push(`start-${delta}`);
        await new Promise<void>((res) => {
          releaseFirst = res;
        });
        order.push(`end-${delta}`);
        return delta;
      },
    });

    const m2 = watchMutation<number, Error, number, unknown>(client, {
      scope: { id: "counter" },
      mutationFn: async (delta) => {
        order.push(`start-${delta}`);
        order.push(`end-${delta}`);
        throw new Error("m2 fail");
      },
      onError: (_err, _vars, _ctx) => {
        client.setQueryData(["count"], 10);
      },
    });

    const p1 = m1.mutateAsync(5);
    const p2 = m2.mutateAsync(3);

    await flushMicrotasks();
    expect(order).toEqual(["start-5"]);
    expect(client.getQueryData(["count"])).toBe(15);

    releaseFirst();
    await p1;
    await expect(p2).rejects.toThrow("m2 fail");
    expect(order).toEqual(["start-5", "end-5", "start-3", "end-3"]);
    expect(client.getQueryData(["count"])).toBe(10);
    expect(activities.some((a) => a.mutating > 0)).toBe(true);
    expect(activities[activities.length - 1]?.mutating).toBe(0);
  });

  it("streams AsyncIterable chunks progressively via streamedQuery", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });
    const snapshots: (readonly string[] | undefined)[] = [];

    const watcher = watchQuery(client, {
      queryKey: ["stream"],
      queryFn: streamedQuery({
        streamFn: async function* () {
          yield "a";
          await Promise.resolve();
          yield "b";
        },
      }),
    });

    const unsub = watcher.subscribe(() => {
      snapshots.push(watcher.get().data);
    });

    await new Promise((r) => setTimeout(r, 20));
    expect(watcher.get().data).toEqual(["a", "b"]);
    expect(watcher.get().status).toBe("success");
    expect(watcher.get().fetchPhase).toBe("idle");
    expect(snapshots.some((s) => Array.isArray(s) && s.length === 1 && s[0] === "a")).toBe(true);
    unsub();
  });

  it("dehydrates and hydrates cache cleanly", async () => {
    const clock = createManualClock(2000);
    const serverClient = new QueryClient({ clock });
    await serverClient.fetchQuery({ queryKey: ["post", 1], queryFn: async () => ({ title: "Hi" }) });
    const dehydrated = dehydrate(serverClient);

    const browserClient = new QueryClient({ clock });
    hydrate(browserClient, dehydrated);
    expect(browserClient.getQueryData(["post", 1])).toEqual({ title: "Hi" });
  });

  it("cancels in-flight query explicitly", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });
    const p = client.fetchQuery({
      queryKey: ["cancellable"],
      queryFn: ({ signal }) =>
        new Promise((_res, rej) => {
          signal.addEventListener("abort", () => rej(new Error("aborted")));
        }),
    });
    await client.cancelQueries({ queryKey: ["cancellable"] });
    const err = await p.catch((e) => e);
    expect(isTaskCancelled(err)).toBe(true);
  });

  it("handles ensureQueryData, prefetchQuery, defaults, batch reads/writes, reset, and remove", async () => {
    const clock = createManualClock(2000);
    const client = new QueryClient({ clock });

    client.setQueryDefaults(["posts"], { staleTime: 1000 });
    expect(client.getQueryDefaults(["posts", 1])?.staleTime).toBe(1000);

    client.setMutationDefaults(["posts", "save"], { retry: 1 });
    expect(client.getMutationDefaults(["posts", "save", "detail"])?.retry).toBe(1);

    const fetcher = vi.fn(async () => "post-1");
    await client.prefetchQuery({ queryKey: ["posts", 1], queryFn: fetcher });
    expect(client.getQueryData(["posts", 1])).toBe("post-1");

    const ensured = await client.ensureQueryData({ queryKey: ["posts", 1], queryFn: fetcher });
    expect(ensured).toBe("post-1");
    expect(fetcher).toHaveBeenCalledTimes(1);

    clock.advanceBy(1500);
    const staleFetcher = vi.fn(async () => "post-1-fresh");
    const ensuredStale = await client.ensureQueryData({
      queryKey: ["posts", 1],
      queryFn: staleFetcher,
      revalidateIfStale: true,
    });
    expect(ensuredStale).toBe("post-1");
    await flushMicrotasks();
    expect(staleFetcher).toHaveBeenCalledTimes(1);
    expect(client.getQueryData(["posts", 1])).toBe("post-1-fresh");

    const entries = client.getQueriesData<string>({ queryKey: ["posts"] });
    expect(entries.length).toBe(1);

    client.setQueriesData<string>({ queryKey: ["posts"] }, (prev) => `${prev}-edited`);
    expect(client.getQueryData(["posts", 1])).toBe("post-1-fresh-edited");

    let resetRound = 0;
    const watcher = watchQuery(client, {
      queryKey: ["posts", 2],
      queryFn: async () => `reset-val-${++resetRound}`,
    });
    const unsub = watcher.subscribe(() => undefined);
    await flushMicrotasks();
    expect(client.getQueryData(["posts", 2])).toBe("reset-val-1");

    await client.resetQueries({ queryKey: ["posts", 2] });
    expect(client.getQueryData(["posts", 2])).toBe("reset-val-2");
    unsub();

    client.removeQueries({ queryKey: ["posts"] });
    expect(client.getQueryData(["posts", 1])).toBeUndefined();

    client.clear();
  });

  it("supports infinite client helpers and focus/online mount refetches + paused mutations", async () => {
    const clock = createManualClock(1000);
    const focus = createManualSignal(true);
    const online = createManualSignal(true);
    const client = new QueryClient({ clock, focus, online });
    client.mount();
    client.mount();
    client.unmount();

    const infFetcher = vi.fn(async ({ pageParam }: { readonly pageParam: number }) => `p${pageParam}`);
    await client.prefetchInfiniteQuery({
      queryKey: ["inf"],
      initialPageParam: 0,
      staleTime: 1000,
      queryFn: infFetcher,
      getNextPageParam: () => undefined,
    });
    expect(infFetcher).toHaveBeenCalledTimes(1);

    const ensuredInf = await client.ensureInfiniteQueryData({
      queryKey: ["inf"],
      initialPageParam: 0,
      staleTime: 1000,
      queryFn: infFetcher,
      getNextPageParam: () => undefined,
    });
    expect(ensuredInf.pages).toEqual(["p0"]);
    expect(infFetcher).toHaveBeenCalledTimes(1);

    let focusCalls = 0;
    const focusWatcher = watchQuery(client, {
      queryKey: ["focus-sync"],
      staleTime: 0,
      refetchOnFocus: true,
      queryFn: async () => `v${++focusCalls}`,
    });
    const unsubFocus = focusWatcher.subscribe(() => undefined);
    await flushMicrotasks();
    expect(focusCalls).toBe(1);

    focus.set(false);
    focus.set(true);
    await flushMicrotasks();
    expect(focusCalls).toBe(2);
    unsubFocus();

    online.set(false);
    const m = watchMutation(client, {
      mutationKey: ["offline-mut"],
      networkMode: "online",
      mutationFn: async (v: string) => `saved:${v}`,
    });
    const mutPromise = m.mutateAsync("ok");
    await flushMicrotasks();
    expect(m.get().isPaused).toBe(true);
    expect(client.isFetching()).toBe(0);
    expect(client.isMutating()).toBe(1);

    online.set(true);
    await expect(mutPromise).resolves.toBe("saved:ok");
    expect(client.isMutating()).toBe(0);

    client.unmount();
    client.dispose();
  });
});
