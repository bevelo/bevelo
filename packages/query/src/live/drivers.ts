// Injectable clock, focus, online, and batching drivers bridged to global managers by default.
import { listen } from "@bevelo/runtime/events";
import { notifyEach } from "@bevelo/runtime/store";
import { environmentManager } from "./manager/environment";
import { focusManager } from "./manager/focus";
import { notifyManager } from "./manager/notify";
import { onlineManager } from "./manager/online";
import { timeoutManager } from "./manager/timeout";

export interface ClockTimerHandle {
  cancel(): void;
}

/** Injectable timer and wall-clock abstraction for deterministic query timing. */
export interface ClockDriver {
  readonly isServer: boolean;
  now(): number;
  setTimeout(callback: () => void, delayMs: number): ClockTimerHandle;
}

const MAX_32_BIT_TIMEOUT = 2_147_483_647;

/** Real host clock backed by `Date.now` and `timeoutManager`. */
export function createSystemClock(options?: { readonly isServer?: boolean }): ClockDriver {
  return {
    get isServer(): boolean {
      return options?.isServer ?? environmentManager.isServer();
    },
    now: Date.now,
    setTimeout(callback: () => void, delayMs: number) {
      const id = timeoutManager.setTimeout(callback, Math.min(Math.max(0, delayMs), MAX_32_BIT_TIMEOUT));
      return { cancel: () => timeoutManager.clearTimeout(id) };
    },
  };
}

export interface ManualClockDriver extends ClockDriver {
  advanceBy(ms: number): void;
  setNow(ms: number): void;
  pendingCount(): number;
}

/** Deterministic clock for node unit tests with zero real timers. */
export function createManualClock(startMs = 1_000): ManualClockDriver {
  let currentNow = startMs;
  let nextId = 1;
  const timers = new Map<number, { readonly id: number; readonly fireAt: number; readonly callback: () => void }>();

  const runDue = (limitMs: number) => {
    while (true) {
      let earliest: { readonly id: number; readonly fireAt: number; readonly callback: () => void } | undefined;
      for (const entry of timers.values()) {
        if (entry.fireAt <= limitMs) {
          if (!earliest || entry.fireAt < earliest.fireAt || (entry.fireAt === earliest.fireAt && entry.id < earliest.id)) {
            earliest = entry;
          }
        }
      }
      if (!earliest) break;
      timers.delete(earliest.id);
      currentNow = earliest.fireAt;
      earliest.callback();
    }
    currentNow = limitMs;
  };

  return {
    isServer: false,
    now: () => currentNow,
    setTimeout(callback: () => void, delayMs: number) {
      const id = nextId++;
      const fireAt = currentNow + Math.max(0, delayMs);
      timers.set(id, { id, fireAt, callback });
      return { cancel: () => timers.delete(id) };
    },
    advanceBy(ms: number) {
      runDue(currentNow + Math.max(0, ms));
    },
    setNow(ms: number) {
      if (ms > currentNow) runDue(ms);
      else currentNow = ms;
    },
    pendingCount: () => timers.size,
  };
}

/** Observable value signal used for window focus and network connectivity drivers. */
export interface SignalSource<T> {
  get(): T;
  subscribe(listener: () => void): () => void;
}

export interface ManualSignalSource<T> extends SignalSource<T> {
  set(value: T): void;
}

/** Mutable signal source for deterministic tests and custom platform adapters. */
export function createManualSignal<T>(initial: T): ManualSignalSource<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next: T) {
      if (Object.is(value, next)) return;
      value = next;
      notifyEach(listeners, (l) => l());
    },
  };
}

function createDomEventSignal(
  hasDom: () => boolean,
  readValue: () => boolean,
  attachEvents: (setValue: (next: boolean) => void) => () => void,
): SignalSource<boolean> {
  if (!hasDom()) return createManualSignal(true);
  const listeners = new Set<() => void>();
  let current = readValue();
  let cleanup: (() => void) | undefined;
  const setValue = (next: boolean) => {
    if (next === current) return;
    current = next;
    notifyEach(listeners, (l) => l());
  };
  return {
    get: () => current,
    subscribe(listener: () => void) {
      const first = listeners.size === 0;
      listeners.add(listener);
      if (first) cleanup = attachEvents(setValue);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          cleanup?.();
          cleanup = undefined;
        }
      };
    },
  };
}

/** Tracks page visibility in browsers; inert `true` when rendered on a server. */
export function createBrowserFocusDriver(): SignalSource<boolean> {
  return createDomEventSignal(
    () => typeof window !== "undefined" && typeof document !== "undefined",
    () => document.visibilityState !== "hidden",
    (setValue) => listen(document, "visibilitychange", () => setValue(document.visibilityState !== "hidden"), false),
  );
}

/** Tracks browser online status; inert `true` when rendered on a server. */
export function createBrowserOnlineDriver(): SignalSource<boolean> {
  return createDomEventSignal(
    () => typeof window !== "undefined" && typeof navigator !== "undefined",
    () => navigator.onLine ?? true,
    (setValue) => {
      const offUp = listen(window, "online", () => setValue(true), false);
      const offDown = listen(window, "offline", () => setValue(false), false);
      return () => {
        offUp();
        offDown();
      };
    },
  );
}

/** Adapts global `focusManager` into a `SignalSource<boolean>`. */
export function createGlobalFocusSignal(): SignalSource<boolean> {
  return {
    get: () => focusManager.isFocused(),
    subscribe: (listener) => focusManager.subscribe(listener),
  };
}

/** Adapts global `onlineManager` into a `SignalSource<boolean>`. */
export function createGlobalOnlineSignal(): SignalSource<boolean> {
  return {
    get: () => onlineManager.isOnline(),
    subscribe: (listener) => onlineManager.subscribe(listener),
  };
}

/** Notification batching interface for coalescing subscriber callbacks. */
export interface BatchScheduler {
  schedule(callback: () => void): void;
  batch<T>(fn: () => T): T;
  batchCalls<TArgs extends readonly unknown[]>(fn: (...args: TArgs) => void): (...args: TArgs) => void;
  setNotifyWrapper(wrapper: (fn: () => void) => void): void;
}

/** Microtask-batched notification scheduler with synchronous `batch()` support. */
export function createBatchScheduler(): BatchScheduler {
  let queue: (() => void)[] = [];
  let depth = 0;
  let notifyWrapper: (fn: () => void) => void = (fn) => fn();

  const flush = () => {
    const items = queue;
    queue = [];
    if (items.length === 0) return;
    notifyWrapper(items.length === 1 ? items[0]! : () => { for (const item of items) item(); });
  };

  const schedule = (callback: () => void) => {
    if (depth > 0) {
      queue.push(callback);
      return;
    }
    const hadItems = queue.length > 0;
    queue.push(callback);
    if (!hadItems) {
      void Promise.resolve().then(() => {
        if (depth === 0) flush();
      });
    }
  };

  return {
    schedule,
    batch<T>(fn: () => T): T {
      depth += 1;
      try {
        return fn();
      } finally {
        depth -= 1;
        if (depth === 0) flush();
      }
    },
    batchCalls: (fn) => (...args) => schedule(() => fn(...args)),
    setNotifyWrapper(wrapper) {
      notifyWrapper = wrapper;
    },
  };
}

/** Batch scheduler connected to the global `notifyManager` singleton. */
export function createGlobalBatchScheduler(): BatchScheduler {
  return notifyManager;
}
