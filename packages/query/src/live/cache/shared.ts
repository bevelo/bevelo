// Shared cache runtime types and helpers.
import {
  createGlobalBatchScheduler,
  createGlobalFocusSignal,
  createGlobalOnlineSignal,
  createSystemClock,
  type BatchScheduler,
  type ClockDriver,
  type SignalSource,
} from "../drivers";

export const DEFAULT_GC_TIME_MS = 5 * 60_000;

export interface CacheRuntimeEnv {
  readonly clock: ClockDriver;
  readonly online: SignalSource<boolean>;
  readonly focus: SignalSource<boolean>;
  readonly scheduler: BatchScheduler;
  readonly onActivity?: () => void;
}

export function defaultEnv(): CacheRuntimeEnv {
  return {
    clock: createSystemClock(),
    online: createGlobalOnlineSignal(),
    focus: createGlobalFocusSignal(),
    scheduler: createGlobalBatchScheduler(),
  };
}

export function isEnv(v: unknown): v is CacheRuntimeEnv {
  return typeof v === "object" && v !== null && "clock" in v && "online" in v && "scheduler" in v;
}

export function notifyEach<T>(set: Set<T>, fn: (item: T) => void): void {
  if (set.size === 1) {
    const first = set.values().next().value;
    if (first !== undefined) fn(first);
  } else if (set.size > 1) {
    for (const item of Array.from(set)) fn(item);
  }
}
