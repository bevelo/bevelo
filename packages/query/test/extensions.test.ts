import { describe, expect, it, vi } from "vite-plus/test";
import {
  QueryClient,
  createBatchScheduler,
  createBrowserFocusDriver,
  createBrowserOnlineDriver,
  createManualClock,
  createSystemClock,
  streamedQuery,
} from "../src/live/index";
import { createStoragePersister, persistQueryClient } from "../src/live/persist";
import { syncQueryClientAcrossTabs, type BroadcastChannelLike } from "../src/live/broadcast";

describe("persistQueryClient & storage persister", () => {
  it("persists cache throttled, validates buster/maxAge, and restores on startup", async () => {
    const backing = new Map<string, string>();
    const storage = {
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => {
        backing.set(k, v);
      },
      removeItem: (k: string) => {
        backing.delete(k);
      },
    };

    const clock1 = createManualClock(10_000);
    const client1 = new QueryClient({ clock: clock1 });
    const persister = createStoragePersister({ storage, key: "test-cache" });

    const handle1 = persistQueryClient({
      queryClient: client1,
      persister,
      throttleMs: 200,
      buster: "v1",
    });
    await handle1.restorePromise;
    await client1.fetchQuery({ queryKey: ["todo", 1], queryFn: async () => "saved" });
    clock1.advanceBy(200);
    handle1.unsubscribe();

    const clock2 = createManualClock(10_500);
    const client2 = new QueryClient({ clock: clock2 });
    const handle2 = persistQueryClient({
      queryClient: client2,
      persister,
      buster: "v1",
      maxAge: 5_000,
    });
    await handle2.restorePromise;
    expect(client2.getQueryData(["todo", 1])).toBe("saved");
    handle2.unsubscribe();

    const client3 = new QueryClient({ clock: createManualClock(20_000) });
    const handle3 = persistQueryClient({
      queryClient: client3,
      persister,
      buster: "v2",
      maxAge: 5_000,
    });
    await handle3.restorePromise;
    expect(client3.getQueryData(["todo", 1])).toBeUndefined();
    expect(backing.has("test-cache")).toBe(false);
    handle3.unsubscribe();
  });
});

describe("syncQueryClientAcrossTabs", () => {
  it("synchronizes setData, invalidate, and remove messages across clients", async () => {
    const peers = new Set<BroadcastChannelLike>();
    const createChannel = (): BroadcastChannelLike => {
      const ch: BroadcastChannelLike = {
        onmessage: null,
        postMessage(msg) {
          for (const peer of peers) {
            if (peer !== ch) peer.onmessage?.({ data: msg });
          }
        },
        close() {
          peers.delete(ch);
        },
      };
      peers.add(ch);
      return ch;
    };

    const clock = createManualClock(1000);
    const a = new QueryClient({ clock });
    const b = new QueryClient({ clock });

    const unsubA = syncQueryClientAcrossTabs({ queryClient: a, createChannel, senderId: "tab-a" });
    const unsubB = syncQueryClientAcrossTabs({ queryClient: b, createChannel, senderId: "tab-b" });

    a.setQueryData(["shared"], { count: 7 });
    expect(b.getQueryData(["shared"])).toEqual({ count: 7 });

    await a.invalidateQueries({ queryKey: ["shared"], exact: true, refetchType: "none" });
    expect(b.getQueryState(["shared"])?.invalidated).toBe(true);

    a.removeQueries({ queryKey: ["shared"], exact: true });
    expect(b.getQueryData(["shared"])).toBeUndefined();

    unsubA();
    unsubB();
  });
});

describe("drivers & streamedQuery modes", () => {
  it("handles system/manual clocks, batch scheduler, and browser drivers safely", async () => {
    const sys = createSystemClock({ isServer: true });
    expect(sys.isServer).toBe(true);
    expect(typeof sys.now()).toBe("number");
    const fired = vi.fn();
    const t = sys.setTimeout(fired, 1);
    t.cancel();
    await new Promise((r) => setTimeout(r, 10));
    expect(fired).not.toHaveBeenCalled();

    const fired2 = vi.fn();
    sys.setTimeout(fired2, 1);
    await new Promise((r) => setTimeout(r, 10));
    expect(fired2).toHaveBeenCalledTimes(1);

    const manual = createManualClock(500);
    const cancelledCb = vi.fn();
    const h = manual.setTimeout(cancelledCb, 100);
    expect(manual.pendingCount()).toBe(1);
    h.cancel();
    expect(manual.pendingCount()).toBe(0);
    manual.setNow(200);
    expect(manual.now()).toBe(200);
    manual.setNow(800);
    expect(manual.now()).toBe(800);
    expect(cancelledCb).not.toHaveBeenCalled();

    // Browser drivers in node fall back cleanly, and work with DOM stubs when present
    expect(createBrowserFocusDriver().get()).toBe(true);
    expect(createBrowserOnlineDriver().get()).toBe(true);

    const docListeners = new Map<string, Set<() => void>>();
    const winListeners = new Map<string, Set<() => void>>();
    const mockDoc = {
      visibilityState: "visible",
      addEventListener: (ev: string, cb: () => void) => {
        const s = docListeners.get(ev) ?? new Set();
        s.add(cb);
        docListeners.set(ev, s);
      },
      removeEventListener: (ev: string, cb: () => void) => {
        docListeners.get(ev)?.delete(cb);
      },
    };
    const mockWin = {
      addEventListener: (ev: string, cb: () => void) => {
        const s = winListeners.get(ev) ?? new Set();
        s.add(cb);
        winListeners.set(ev, s);
      },
      removeEventListener: (ev: string, cb: () => void) => {
        winListeners.get(ev)?.delete(cb);
      },
    };
    vi.stubGlobal("document", mockDoc);
    vi.stubGlobal("window", mockWin);
    vi.stubGlobal("navigator", { onLine: false });
    try {
      const focus = createBrowserFocusDriver();
      const online = createBrowserOnlineDriver();
      const focusEvents: boolean[] = [];
      const onlineEvents: boolean[] = [];
      const uF = focus.subscribe(() => focusEvents.push(focus.get()));
      const uO = online.subscribe(() => onlineEvents.push(online.get()));

      mockDoc.visibilityState = "hidden";
      docListeners.get("visibilitychange")?.forEach((cb) => cb());
      winListeners.get("online")?.forEach((cb) => cb());
      winListeners.get("offline")?.forEach((cb) => cb());

      expect(focusEvents).toEqual([false]);
      expect(onlineEvents).toEqual([true, false]);
      uF();
      uO();
    } finally {
      vi.unstubAllGlobals();
    }

    const scheduler = createBatchScheduler();
    const order: string[] = [];
    scheduler.setNotifyWrapper((fn) => {
      order.push("wrap-start");
      fn();
      order.push("wrap-end");
    });
    const batchedFn = scheduler.batchCalls((label: string) => order.push(label));
    scheduler.batch(() => {
      batchedFn("a");
      batchedFn("b");
    });
    expect(order).toEqual(["wrap-start", "a", "b", "wrap-end"]);
  });

  it("supports streamedQuery append/replace modes and reducer", async () => {
    const clock = createManualClock(1000);
    const client = new QueryClient({ clock });

    const data = await client.fetchQuery({
      queryKey: ["stream-replace"],
      queryFn: streamedQuery<number, number, readonly [string]>({
        refetchMode: "replace",
        initialValue: 0,
        reducer: (acc, chunk) => acc + chunk,
        streamFn: async function* () {
          yield 2;
          yield 5;
        },
      }),
    });
    expect(data).toBe(7);

    const appended = await client.fetchQuery({
      queryKey: ["stream-append"],
      queryFn: streamedQuery<string>({
        refetchMode: "append",
        streamFn: async function* () {
          yield "x";
          yield "y";
        },
      }),
    });
    expect(appended).toEqual(["x", "y"]);
  });
});
