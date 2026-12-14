import { describe, expect, it, vi } from "vite-plus/test";
import { QueryClient } from "../src/live/client";
import { EnvironmentManager } from "../src/live/manager/environment";
import { FocusManager } from "../src/live/manager/focus";
import { NotifyManager, notifyManager } from "../src/live/manager/notify";
import { OnlineManager } from "../src/live/manager/online";
import { TimeoutManager } from "../src/live/manager/timeout";

describe("query singleton managers", () => {
  it("overrides and resets the server environment", () => {
    const manager = new EnvironmentManager();
    manager.setIsServer(true);
    expect(manager.isServer()).toBe(true);
    manager.setIsServer(false);
    expect(manager.isServer()).toBe(false);
    manager.reset();
    expect(manager.isServer()).toBe(typeof window === "undefined" || "Deno" in globalThis);
  });

  it("batches notifications through injectable notify, batch and scheduler functions", () => {
    const manager = new NotifyManager();
    const scheduled: (() => void)[] = [];
    const events: string[] = [];
    manager.setScheduler((callback) => scheduled.push(callback));
    manager.setNotifyFunction((callback) => {
      events.push("notify");
      callback();
    });
    manager.setBatchNotifyFunction((callback) => {
      events.push("batch");
      callback();
    });

    manager.schedule(() => events.push("outside"));
    expect(events).toEqual([]);
    scheduled.shift()?.();
    expect(events).toEqual(["notify", "outside"]);

    const result = manager.batch(() => {
      manager.schedule(() => events.push("first"));
      manager.batch(() => {
        manager.schedule(() => events.push("nested"));
      });
      return "done";
    });
    expect(result).toBe("done");
    expect(events).toEqual(["notify", "outside", "batch", "batch"]);
    scheduled.shift()?.();
    expect(events).toEqual(["notify", "outside", "batch", "batch", "batch", "notify", "first", "notify", "nested"]);

    const call = manager.batchCalls((value: number) => events.push(`call:${value}`));
    call(3);
    scheduled.shift()?.();
    expect(events.at(-1)).toBe("call:3");
  });

  it("connects focus listeners only while subscribed and reports explicit focus changes", () => {
    const manager = new FocusManager();
    let emit: ((focused?: boolean) => void) | undefined;
    const cleanup = vi.fn();
    const setup = vi.fn((setFocused: (focused?: boolean) => void) => {
      emit = setFocused;
      return cleanup;
    });
    manager.setEventListener(setup);

    const seen: boolean[] = [];
    const unsubscribe = manager.subscribe((focused) => seen.push(focused));
    expect(setup).toHaveBeenCalledTimes(1);
    emit?.(false);
    expect(seen).toEqual([false]);
    expect(manager.isFocused()).toBe(false);

    manager.setFocused(true);
    expect(seen).toEqual([false, true]);
    manager.setFocused(true);
    expect(seen).toEqual([false, true]);

    manager.setEventListener((setFocused) => {
      emit = setFocused;
      return undefined;
    });
    expect(cleanup).toHaveBeenCalledTimes(1);
    emit?.();
    expect(seen).toEqual([false, true, true]);

    unsubscribe();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("connects online listeners only while subscribed and reports connectivity", () => {
    const manager = new OnlineManager();
    let emit: ((online: boolean) => void) | undefined;
    const cleanup = vi.fn();
    const setup = vi.fn((setOnline: (online: boolean) => void) => {
      emit = setOnline;
      return cleanup;
    });
    manager.setEventListener(setup);

    const seen: boolean[] = [];
    const unsubscribe = manager.subscribe((online) => seen.push(online));
    expect(setup).toHaveBeenCalledTimes(1);
    expect(manager.isOnline()).toBe(true);

    emit?.(false);
    expect(seen).toEqual([false]);
    expect(manager.isOnline()).toBe(false);
    emit?.(false);
    expect(seen).toEqual([false]);
    emit?.(true);
    expect(seen).toEqual([false, true]);

    manager.setEventListener((setOnline) => {
      emit = setOnline;
      return undefined;
    });
    expect(cleanup).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("delegates timers to the injected timeout provider", () => {
    const manager = new TimeoutManager();
    const provider = {
      setTimeout: vi.fn((callback: () => void, delay: number) => globalThis.setTimeout(callback, delay)),
      clearTimeout: vi.fn(),
      setInterval: vi.fn((callback: () => void, delay: number) => globalThis.setInterval(callback, delay)),
      clearInterval: vi.fn(),
    };
    manager.setTimeoutProvider(provider);
    const timeout = manager.setTimeout(() => undefined, 10);
    const interval = manager.setInterval(() => undefined, 20);
    manager.clearTimeout(timeout);
    manager.clearInterval(interval);
    expect(provider.setTimeout).toHaveBeenCalledWith(expect.any(Function), 10);
    expect(provider.setInterval).toHaveBeenCalledWith(expect.any(Function), 20);
    expect(provider.clearTimeout).toHaveBeenCalledWith(timeout);
    expect(provider.clearInterval).toHaveBeenCalledWith(interval);
  });

  it("routes QueryClient notifications through the global notifyManager singleton", async () => {
    const events: string[] = [];
    notifyManager.setBatchNotifyFunction((cb) => {
      events.push("batch");
      cb();
    });
    notifyManager.setNotifyFunction((cb) => {
      events.push("notify");
      cb();
    });
    const client = new QueryClient();
    const unsub = client.getQueryCache().subscribe(() => {
      events.push("listener");
    });
    try {
      await client.fetchQuery({ queryKey: ["notify-wire"], queryFn: async () => 1 });
      expect(events).toContain("batch");
      expect(events).toContain("notify");
      expect(events).toContain("listener");
    } finally {
      unsub();
      notifyManager.reset();
      client.dispose();
    }
  });
});
