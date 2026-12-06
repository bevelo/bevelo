// Injectable clock, focus, online, and batching drivers with SSR-safe browser defaults.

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

/** Real host clock backed by `Date.now` and chunked `globalThis.setTimeout`. */
export function createSystemClock(options?: { readonly isServer?: boolean }): ClockDriver {
  const isServer = options?.isServer ?? typeof window === "undefined";
  return {
    isServer,
    now: () => Date.now(),
    setTimeout(callback: () => void, delayMs: number): ClockTimerHandle {
      let activeTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
      let cancelled = false;
      const targetAt = Date.now() + Math.max(0, delayMs);

      const scheduleStep = (): void => {
        if (cancelled) return;
        const remaining = targetAt - Date.now();
        if (remaining <= 0) {
          callback();
          return;
        }
        const chunk = Math.min(remaining, MAX_32_BIT_TIMEOUT);
        activeTimer = globalThis.setTimeout(() => {
          if (cancelled) return;
          if (targetAt - Date.now() <= 0) {
            callback();
          } else {
            scheduleStep();
          }
        }, chunk);
      };

      const initialRemaining = Math.max(0, delayMs);
      if (initialRemaining <= MAX_32_BIT_TIMEOUT) {
        activeTimer = globalThis.setTimeout(() => {
          if (!cancelled) callback();
        }, initialRemaining);
      } else {
        scheduleStep();
      }

      return {
        cancel() {
          cancelled = true;
          if (activeTimer !== undefined) {
            globalThis.clearTimeout(activeTimer);
            activeTimer = undefined;
          }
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
      return {
        cancel() {
          timers.delete(id);
        },
      };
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

/** Observable boolean signal used for window focus and network connectivity drivers. */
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
      return () => {
        listeners.delete(listener);
      };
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

/** Tracks page visibility in browsers; inert `true` when rendered on a server. */
export function createBrowserFocusDriver(): SignalSource<boolean> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return createManualSignal(true);
  }
  const listeners = new Set<() => void>();
  let focused = document.visibilityState !== "hidden";

  const onVisibilityChange = (): void => {
    const next = document.visibilityState !== "hidden";
    if (next === focused) return;
    focused = next;
    for (const listener of Array.from(listeners)) {
      if (listeners.has(listener)) listener();
    }
  };

  let attached = false;
  const attach = (): void => {
    if (attached) return;
    attached = true;
    document.addEventListener("visibilitychange", onVisibilityChange, false);
  };
  const detachIfUnused = (): void => {
    if (attached && listeners.size === 0) {
      attached = false;
      document.removeEventListener("visibilitychange", onVisibilityChange, false);
    }
  };

  return {
    get: () => focused,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      attach();
      return () => {
        listeners.delete(listener);
        detachIfUnused();
      };
    },
  };
}

/** Tracks browser online status; inert `true` when rendered on a server. */
export function createBrowserOnlineDriver(): SignalSource<boolean> {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return createManualSignal(true);
  }
  const listeners = new Set<() => void>();
  let online = navigator.onLine ?? true;

  const notify = (next: boolean): void => {
    if (next === online) return;
    online = next;
    for (const listener of Array.from(listeners)) {
      if (listeners.has(listener)) listener();
    }
  };

  const onOnline = (): void => notify(true);
  const onOffline = (): void => notify(false);

  let attached = false;
  const attach = (): void => {
    if (attached) return;
    attached = true;
    window.addEventListener("online", onOnline, false);
    window.addEventListener("offline", onOffline, false);
  };
  const detachIfUnused = (): void => {
    if (attached && listeners.size === 0) {
      attached = false;
      window.removeEventListener("online", onOnline, false);
      window.removeEventListener("offline", onOffline, false);
    }
  };

  return {
    get: () => online,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      attach();
      return () => {
        listeners.delete(listener);
        detachIfUnused();
      };
    },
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

  const flush = (): void => {
    const items = queue;
    queue = [];
    if (items.length === 0) return;
    const run = (): void => {
      for (const item of items) item();
    };
    if (items.length === 1) {
      notifyWrapper(items[0]!);
    } else {
      notifyWrapper(run);
    }
  };

  const schedule = (callback: () => void): void => {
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
    batchCalls<TArgs extends readonly unknown[]>(fn: (...args: TArgs) => void): (...args: TArgs) => void {
      return (...args: TArgs) => {
        schedule(() => fn(...args));
      };
    },
    setNotifyWrapper(wrapper: (fn: () => void) => void): void {
      notifyWrapper = wrapper;
    },
  };
}
