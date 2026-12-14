// Async execution runner with retry backoff, offline pause/resume, and abort cancellation.
import { computeBackoffMs, resolveNetworkAction, shouldRetryAttempt } from "../pure/policy";
import type { CancelOptions, NetworkPolicy, RetryDelay, RetryPolicy } from "../pure/types";
import type { ClockDriver, ClockTimerHandle, SignalSource } from "./drivers";

export class TaskCancelledError extends Error {
  readonly revert: boolean;
  readonly silent: boolean;

  constructor(options?: CancelOptions) {
    super("Query task was cancelled");
    this.name = "TaskCancelledError";
    this.revert = options?.revert === true;
    this.silent = options?.silent === true;
  }
}

export function isTaskCancelled(value: unknown): value is TaskCancelledError {
  return value instanceof TaskCancelledError;
}

/** Error class thrown when an in-flight query task is cancelled. */
export const CancelledError = TaskCancelledError;

/** Type guard returning true for `CancelledError` / `TaskCancelledError` instances. */
export const isCancelledError = isTaskCancelled;

/** Wraps an `AbortController` lazily to record whether consumer code accessed `.signal`. */
export function createDemandAbortHandle(): {
  readonly consumeAwareTarget: { readonly signal: AbortSignal };
  readonly wasConsumed: () => boolean;
  readonly isAborted: () => boolean;
  readonly abort: (reason?: unknown) => void;
} {
  let controller: AbortController | undefined;
  let consumed = false;
  let aborted = false;
  let abortReason: unknown;
  const consumeAwareTarget = {
    get signal(): AbortSignal {
      consumed = true;
      if (controller === undefined) {
        controller = new AbortController();
        if (aborted) {
          controller.abort(abortReason);
        }
      }
      return controller.signal;
    },
  };
  return {
    consumeAwareTarget,
    wasConsumed: () => consumed,
    isAborted: () => aborted,
    abort: (reason?: unknown) => {
      if (aborted) return;
      aborted = true;
      abortReason = reason;
      if (controller !== undefined && !controller.signal.aborted) {
        controller.abort(reason);
      }
    },
  };
}

export interface TaskRunnerConfig<TData = unknown, TError = Error> {
  readonly fn: () => TData | Promise<TData>;
  readonly clock: ClockDriver;
  readonly online: SignalSource<boolean>;
  readonly focus?: SignalSource<boolean>;
  readonly networkMode?: NetworkPolicy;
  readonly retry?: RetryPolicy<TError>;
  readonly retryDelay?: RetryDelay<TError>;
  readonly initialPromise?: Promise<TData>;
  readonly onCancel?: (error: TError) => void;
  readonly onFail?: (failureCount: number, error: TError) => void;
  readonly onPause?: () => void;
  readonly onContinue?: () => void;
  readonly canRun?: () => boolean;
}

export interface TaskRunner<TData = unknown> {
  readonly promise: Promise<TData>;
  cancel(options?: import("../pure/types").CancelOptions): void;
  cancelRetry(): void;
  continueRetry(): void;
  continue(): Promise<unknown>;
  canStart(): boolean;
  start(): Promise<TData>;
  status(): "pending" | "resolved" | "rejected";
}

/** Executes `config.fn` with injected clock retries and network/focus gating. */
export function createTaskRunner<TData = unknown, TError = Error>(
  config: TaskRunnerConfig<TData, TError>,
): TaskRunner<TData> {
  let settled: "pending" | "resolved" | "rejected" = "pending";
  let failureCount = 0;
  let retryCancelled = false;
  let hasStartedRun = false;
  let pausedWaiting: (() => void) | undefined;
  let activeTimer: ClockTimerHandle | undefined;

  let resolveOuter!: (value: TData) => void;
  let rejectOuter!: (reason: unknown) => void;
  const outerPromise = new Promise<TData>((res, rej) => {
    resolveOuter = res;
    rejectOuter = rej;
  });

  const clearTimers = (): void => {
    if (activeTimer !== undefined) {
      activeTimer.cancel();
      activeTimer = undefined;
    }
  };

  const resolve = (value: TData): void => {
    if (settled !== "pending") return;
    settled = "resolved";
    clearTimers();
    pausedWaiting?.();
    resolveOuter(value);
  };

  const reject = (error: unknown): void => {
    if (settled !== "pending") return;
    settled = "rejected";
    clearTimers();
    pausedWaiting?.();
    rejectOuter(error);
  };

  const canRunNow = (): boolean => {
    if (config.canRun && !config.canRun()) return false;
    return resolveNetworkAction(config.networkMode, config.online.get(), hasStartedRun) === "run";
  };

  const waitToResume = (): Promise<void> => {
    if (canRunNow() || settled !== "pending") {
      return Promise.resolve();
    }
    config.onPause?.();
    return new Promise<void>((res) => {
      const done = (): void => {
        pausedWaiting = undefined;
        res();
      };
      pausedWaiting = done;
    });
  };

  const runLoop = async (): Promise<void> => {
    if (settled !== "pending") return;

    const executeAttempt = async (): Promise<TData> => {
      if (!canRunNow()) {
        await waitToResume();
        if (settled !== "pending") {
          throw new TaskCancelledError({ silent: true });
        }
      }
      hasStartedRun = true;
      if (failureCount === 0 && config.initialPromise !== undefined) {
        return await config.initialPromise;
      }
      return await Promise.resolve(config.fn());
    };

    try {
      const data = await executeAttempt();
      resolve(data);
    } catch (error) {
      if (settled !== "pending") return;
      if (isTaskCancelled(error)) {
        reject(error);
        return;
      }

      const typedError = error as TError;
      failureCount += 1;
      config.onFail?.(failureCount, typedError);

      const shouldRetry =
        !retryCancelled &&
        shouldRetryAttempt(config.retry, failureCount, typedError, config.clock.isServer);

      if (!shouldRetry) {
        reject(error);
        return;
      }

      const delayMs = computeBackoffMs(config.retryDelay, failureCount - 1, typedError);
      await new Promise<void>((res) => {
        activeTimer = config.clock.setTimeout(() => {
          activeTimer = undefined;
          res();
        }, delayMs);
      });

      if (settled !== "pending") return;
      await waitToResume();
      if (settled !== "pending") return;
      await runLoop();
    }
  };

  return {
    promise: outerPromise,
    cancel(options): void {
      if (settled !== "pending") return;
      const err = new TaskCancelledError(options);
      if (!options?.silent) {
        config.onCancel?.(err as unknown as TError);
      }
      reject(err);
    },
    cancelRetry(): void {
      retryCancelled = true;
    },
    continueRetry(): void {
      retryCancelled = false;
    },
    async continue(): Promise<unknown> {
      const wake = pausedWaiting;
      if (wake && canRunNow()) {
        wake();
        config.onContinue?.();
      }
      try {
        return await outerPromise;
      } catch {
        return undefined;
      }
    },
    canStart: () => resolveNetworkAction(config.networkMode, config.online.get(), hasStartedRun) === "run",
    start(): Promise<TData> {
      void runLoop();
      return outerPromise;
    },
    status: () => settled,
  };
}
