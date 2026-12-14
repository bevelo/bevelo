// Injectable clock, focus, online, and batching drivers bridged to global managers by default.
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
    now: () => Date.now(),
    setTimeout(callback: () => void, delayMs: number): ClockTimerHandle {
      let activeTimer: ReturnType<typeof timeoutManager.setTimeout> | undefined;
      let cancelled = false;
      const targetAt = Date.now() + Math.max(0, delayMs);

      const step = (): void => {
        if (cancelled) return;
        const remaining = Math.max(0, targetAt - Date.now());
        if (remaining === 0 && activeTimer !== undefined) {
          callback();
          return;
        }
        const chunk = Math.min(remaining, MAX_32_BIT_TIMEOUT);
        activeTimer = timeoutManager.setTimeout(() => {
          if (cancelled) return;
          if (targetAt - Date.now() <= 0) callback();
          else step();
        }, chunk);
      };

      step();
      return {
        cancel() {
          cancelled = true;
          timeoutManager.clearTimeout(activeTimer);
          activeTimer = undefined;
        },
      };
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

  const runDue = (limitMs: number): void => {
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
    setTimeout(callback: () => void, delayMs: number): ClockTimerHandle {
      const id = nextId++;
      const fireAt = currentNow + Math.max(0, delayMs);
      timers.set(id, { id, fireAt, callback });
      return { cancel: () => timers.delete(id) };
    },
    advanceBy(ms: number): void {
      runDue(currentNow + Math.max(0, ms));
    },
    setNow(ms: number): void {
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
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next: T): void {
      if (Object.is(value, next)) return;
      value = next;
      for (const listener of Array.from(listeners)) {
        if (listeners.has(listener)) listener();
      }
    },
  };
}

function createDomEventSignal(
  hasDom: () => boolean,
  readValue: () => boolean,
  attachEvents: (sync: () => void) => () => void,
): SignalSource<boolean> {
  if (!hasDom()) return createManualSignal(true);
  const listeners = new Set<() => void>();
  let current = readValue();
  let cleanup: (() => void) | undefined;
  const sync = (): void => {
    const next = readValue();
    if (next === current) return;
    current = next;
    for (const listener of Array.from(listeners)) {
      if (listeners.has(listener)) listener();
    }
  };
  return {
    get: () => current,
    subscribe(listener: () => void): () => void {
      const first = listeners.size === 0;
      listeners.add(listener);
      if (first) cleanup = attachEvents(sync);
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
    (sync) => {
      document.addEventListener("visibilitychange", sync, false);
      return () => document.removeEventListener("visibilitychange", sync, false);
    },
  );
}

/** Tracks browser online status; inert `true` when rendered on a server. */
export function createBrowserOnlineDriver(): SignalSource<boolean> {
  if (typeof window === "undefined" || typeof navigator === "undefined") return createManualSignal(true);
  const listeners = new Set<() => void>();
  let online = navigator.onLine ?? true;
  let cleanup: (() => void) | undefined;
  const sync = (next: boolean): void => {
    if (next === online) return;
    online = next;
    for (const listener of Array.from(listeners)) {
      if (listeners.has(listener)) listener();
    }
  };
  const up = (): void => sync(true);
  const down = (): void => sync(false);
  return {
    get: () => online,
    subscribe(listener: () => void): () => void {
      const first = listeners.size === 0;
      listeners.add(listener);
      if (first) {
        window.addEventListener("online", up, false);
        window.addEventListener("offline", down, false);
        cleanup = () => {
          window.removeEventListener("online", up, false);
          window.removeEventListener("offline", down, false);
        };
      }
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

/** Adapts global `focusManager` into a `SignalSource<boolean>`. */
export function createGlobalFocusSignal(): SignalSource<boolean> {
  return {
    get: () => focusManager.isFocused(),
    subscribe: (listener) => focusManager.subscribe(() => listener()),
  };
}

/** Adapts global `onlineManager` into a `SignalSource<boolean>`. */
export function createGlobalOnlineSignal(): SignalSource<boolean> {
  return {
    get: () => onlineManager.isOnline(),
    subscribe: (listener) => onlineManager.subscribe(() => listener()),
  };
}

/** Notification batching interface for coalescing subscriber callbacks. */
export interface BatchScheduler {
  schedule(callback: () => void): void;
  batch<T>(fn: () => T): T;
  batchCalls<TArgs extends readonly unknown[]>(fn: (...args: TArgs) => void): (...args: TArgs) => void;
  setNotifyWrapper(wrapper: (fn: () => void) => void): void;
}

function createScheduler(useGlobalNotify: boolean): BatchScheduler {
  let queue: (() => void)[] = [];
  let depth = 0;
  let notifyWrapper: (fn: () => void) => void = (fn) => fn();

  const flush = (): void => {
    const items = queue;
    queue = [];
    if (items.length === 0) return;
    if (useGlobalNotify) {
      notifyManager.wrapBatch(() => {
        notifyWrapper(() => {
          for (const item of items) notifyManager.wrapNotify(item);
        });
      });
      return;
    }
    notifyWrapper(items.length === 1 ? items[0]! : () => { for (const item of items) item(); });
  };

  const schedule = (callback: () => void): void => {
    if (depth > 0) {
      queue.push(callback);
      return;
    }
    const hadItems = queue.length > 0;
    queue.push(callback);
    if (!hadItems) {
      const runFlush = (): void => {
        if (depth === 0) flush();
      };
      if (useGlobalNotify && notifyManager.hasCustomScheduler()) {
        notifyManager.scheduleWithCustom(runFlush);
      } else {
        void Promise.resolve().then(runFlush);
      }
    }
  };

  return {
    schedule,
    batch<T>(fn: () => T): T {
      if (!useGlobalNotify) {
        depth += 1;
        try {
          return fn();
        } finally {
          depth -= 1;
          if (depth === 0) flush();
        }
      }
      let result!: T;
      notifyManager.wrapBatch(() => {
        depth += 1;
        try {
          result = fn();
        } finally {
          depth -= 1;
          if (depth === 0) flush();
        }
      });
      return result;
    },
    batchCalls<TArgs extends readonly unknown[]>(fn: (...args: TArgs) => void): (...args: TArgs) => void {
      return (...args: TArgs) => schedule(() => fn(...args));
    },
    setNotifyWrapper(wrapper: (fn: () => void) => void): void {
      notifyWrapper = wrapper;
    },
  };
}

/** Microtask-batched notification scheduler with synchronous `batch()` support. */
export function createBatchScheduler(): BatchScheduler {
  return createScheduler(false);
}

/** Batch scheduler connected to the global `notifyManager` singleton while preserving microtask flush by default. */
export function createGlobalBatchScheduler(): BatchScheduler {
  return createScheduler(true);
}
