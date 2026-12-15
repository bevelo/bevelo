// Async execution runner with retry backoff, offline pause/resume, and abort cancellation.
import { computeBackoffMs, resolveNetworkAction, shouldRetryAttempt } from "../pure/policy";
import type { CancelOptions, NetworkPolicy, RetryDelay, RetryPolicy } from "../pure/types";
import type { ClockDriver, ClockTimerHandle, SignalSource } from "./drivers";

export class TaskCancelledError extends Error {
  readonly revert: boolean;
  readonly silent: boolean;

  constructor(options?: CancelOptions) {
    super("Cancelled");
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
  return {
    consumeAwareTarget: {
      get signal(): AbortSignal {
        consumed = true;
        if (!controller) {
          controller = new AbortController();
          if (aborted) controller.abort(abortReason);
        }
        return controller.signal;
      },
    },
    wasConsumed: () => consumed,
    isAborted: () => aborted,
    abort(reason?: unknown) {
      if (aborted) return;
      aborted = true;
      abortReason = reason;
      controller?.abort(reason);
    },
  };
}

export interface TaskRunnerConfig<TData = unknown, TError = Error> {
  readonly fn: () => TData | Promise<TData>;
  readonly clock: ClockDriver;
  readonly online: SignalSource<boolean>;
  readonly focus?: SignalSource<boolean> | undefined;
  readonly networkMode?: NetworkPolicy | undefined;
  readonly retry?: RetryPolicy<TError> | undefined;
  readonly retryDelay?: RetryDelay<TError> | undefined;
  readonly onFail?: ((failureCount: number, error: TError) => void) | undefined;
  readonly onPause?: (() => void) | undefined;
  readonly onContinue?: (() => void) | undefined;
}

export interface TaskRunner<TData = unknown> {
  readonly promise: Promise<TData>;
  cancel(options?: import("../pure/types").CancelOptions): void;
  continue(): Promise<unknown>;
  canStart(): boolean;
  start(): Promise<TData>;
}

/** Executes `config.fn` with injected clock retries and network/focus gating. */
export function createTaskRunner<TData = unknown, TError = Error>(
  config: TaskRunnerConfig<TData, TError>,
): TaskRunner<TData> {
  let done = false;
  let failureCount = 0;
  let hasStartedRun = false;
  let pausedWaiting: (() => void) | undefined;
  let activeTimer: ClockTimerHandle | undefined;

  let resolveOuter!: (value: TData) => void;
  let rejectOuter!: (reason: unknown) => void;
  const outerPromise = new Promise<TData>((res, rej) => {
    resolveOuter = res;
    rejectOuter = rej;
  });

  const settle = (ok: boolean, value: unknown) => {
    if (done) return;
    done = true;
    activeTimer?.cancel();
    activeTimer = undefined;
    pausedWaiting?.();
    if (ok) resolveOuter(value as TData);
    else rejectOuter(value);
  };

  const canStart = () => resolveNetworkAction(config.networkMode, config.online.get(), hasStartedRun) === "run";

  const waitToResume = () => {
    if (canStart() || done) return Promise.resolve();
    config.onPause?.();
    return new Promise<void>((res) => {
      pausedWaiting = () => {
        pausedWaiting = undefined;
        res();
      };
    });
  };

  const runLoop = async () => {
    if (done) return;
    try {
      if (!canStart()) {
        await waitToResume();
        if (done) return;
      }
      hasStartedRun = true;
      settle(true, await config.fn());
    } catch (error) {
      if (done) return;
      if (isTaskCancelled(error)) {
        settle(false, error);
        return;
      }

      const typedError = error as TError;
      failureCount += 1;
      config.onFail?.(failureCount, typedError);

      if (!shouldRetryAttempt(config.retry, failureCount, typedError, config.clock.isServer)) {
        settle(false, error);
        return;
      }

      const delayMs = computeBackoffMs(config.retryDelay, failureCount - 1, typedError);
      await new Promise<void>((res) => {
        activeTimer = config.clock.setTimeout(() => {
          activeTimer = undefined;
          res();
        }, delayMs);
      });

      if (!done) await runLoop();
    }
  };

  return {
    promise: outerPromise,
    cancel(options) {
      if (!done) settle(false, new TaskCancelledError(options));
    },
    continue() {
      const wake = pausedWaiting;
      if (wake && canStart()) {
        wake();
        config.onContinue?.();
      }
      return outerPromise.catch(() => undefined);
    },
    canStart,
    start() {
      void runLoop();
      return outerPromise;
    },
  };
}
