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

export { notifyEach } from "@bevelo/runtime/store";

export const DEFAULT_GC_TIME_MS = 5 * 60_000;

export interface CacheRuntimeEnv {
  readonly clock: ClockDriver;
  readonly online: SignalSource<boolean>;
  readonly focus: SignalSource<boolean>;
  readonly scheduler: BatchScheduler;
  readonly onActivity?: () => void;
}

let cachedDefaultEnv: CacheRuntimeEnv | undefined;

export function defaultEnv(): CacheRuntimeEnv {
  return (cachedDefaultEnv ??= {
    clock: createSystemClock(),
    online: createGlobalOnlineSignal(),
    focus: createGlobalFocusSignal(),
    scheduler: createGlobalBatchScheduler(),
  });
}

export function isEnv(v: unknown): v is CacheRuntimeEnv {
  return typeof v === "object" && v !== null && "clock" in v && "online" in v && "scheduler" in v;
}
