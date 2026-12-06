import { describe, expect, it, vi } from "vite-plus/test";
import {
  QueryClient,
  createManualClock,
  createManualSignal,
  keepPrevious,
  skipToken,
} from "../src/live/index";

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

    const watcher = client.watchQuery({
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
    const watcher = client.watchQuery({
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

    const skipped = client.watchQuery({
      queryKey: ["skipped"],
      queryFn: skipToken,
    });
    const unsubSkipped = skipped.subscribe(() => undefined);
    expect(skipped.get().isPending).toBe(true);
    expect(skipped.get().isFetching).toBe(false);
    unsubSkipped();

    const polling = client.watchQuery({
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

    const watcher = client.watchInfiniteQuery({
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

  it("combines parallel queries via createQueriesWatcher", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });

    const combined = client.watchQueries(
      [
        { queryKey: ["q", 1], queryFn: async () => 1 },
        { queryKey: ["q", 2], queryFn: async () => 2 },
      ],
      (results) => results.map((r) => r.data ?? 0).reduce((a, b) => Number(a) + Number(b), 0),
    );

    const unsub = combined.subscribe(() => undefined);
    await new Promise((r) => setTimeout(r, 15));
    expect(combined.get()).toBe(3);

    const plain = client.watchQueries([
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

    const mut = client.watchMutation<string, Error, number, string>({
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
    const inf = client.watchInfiniteQuery({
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
