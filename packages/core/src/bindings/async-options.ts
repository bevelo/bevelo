// Remote options as a composable behavior. The foundation reducer decides what
// a query, debounce tick, page request or late answer means; this module owns
// the effects a pure reducer deliberately refuses: the clock, the timer, the
// AbortController, promise settlement and the input element that typing comes
// from.
//
// Creation installs nothing. `start()` is what makes an `immediate` initial
// state fire, so a server render can create the behavior without starting a
// network request; typing through `bindInput` is itself a client-side act and
// schedules normally.
//
// Internal module: not a public subpath.

import {
  asyncOptionsStep,
  canLoadMore,
  initialAsyncOptions,
} from "../foundation/lists/async-options";
import type {
  AsyncOptionsInit,
  AsyncOptionsPage,
  AsyncOptionsRequest,
  AsyncOptionsState,
  AsyncOptionsEvent,
} from "../foundation/lists/async-options";

/** Options for {@link createAsyncOptions}. */
export interface AsyncOptionsBehaviorOptions<Item> {
  /** Runs one request. Rejecting after `signal` aborts is a cancellation, not a failure. */
  readonly load: (
    request: AsyncOptionsRequest,
    signal: AbortSignal,
  ) => AsyncOptionsPage<Item> | Promise<AsyncOptionsPage<Item>>;
  /** Initial query, pagination mode, debounce and immediacy. */
  readonly init?: AsyncOptionsInit;
  /** Clock used for debounce timestamps. Defaults to `Date.now`. */
  readonly now?: () => number;
  /** Called only when the reducer produces a different state object. */
  readonly onChange?: (state: AsyncOptionsState<Item>) => void;
}

/** The async-options behavior object. */
export interface AsyncOptionsBinding<Item> {
  /** The reducer's current state. Identity changes only when the state did. */
  state(): AsyncOptionsState<Item>;
  /** Fires a due initial load. Needed for `immediate`; harmless otherwise. */
  start(): void;
  /** Changes the query exactly as typing would. */
  query(text: string): void;
  /** Uses an input as the query source and keeps it in step with imperative queries. */
  bindInput(element: HTMLInputElement | HTMLTextAreaElement): () => void;
  /** Asks for the next page when one exists. */
  loadMore(): void;
  /** Whether a "load more" control currently has work to do. */
  canLoadMore(): boolean;
  /** Retries the failed request; a no-op unless the state is failed. */
  retry(): void;
  /** Cancels scheduled or running work and returns the state to idle. */
  cancel(): void;
  /** Aborts the request, clears the timer and removes every input listener. Terminal. */
  dispose(): void;
}

/**
 * Creates one remote-options behavior.
 *
 * The loader sees the reducer's request object unchanged: generation id,
 * query, page/cursor and replace/append mode are the contract, so a host does
 * not re-derive them from closures. Only the answer carrying the current
 * generation can land; aborting alone is never trusted to stop a response that
 * is already on the wire.
 */
export function createAsyncOptions<Item>(
  options: AsyncOptionsBehaviorOptions<Item>,
): AsyncOptionsBinding<Item> {
  const now = options.now ?? (() => Date.now());
  let state = initialAsyncOptions<Item>(options.init);
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timerDue: number | null = null;
  const controllers = new Map<number, AbortController>();
  const inputReleases = new Set<() => void>();
  const inputs = new Set<HTMLInputElement | HTMLTextAreaElement>();

  function syncInputs(): void {
    for (const input of inputs) {
      if (input.value !== state.query) {
        input.value = state.query;
      }
    }
  }

  function clearTimer(): void {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    timerDue = null;
  }

  function schedule(): void {
    const due = state.dueAt;
    if (due === timerDue) return;
    clearTimer();
    if (due === null || disposed) return;
    timerDue = due;
    timer = setTimeout(
      () => {
        timer = undefined;
        timerDue = null;
        apply({ kind: "tick", at: now() });
      },
      Math.max(0, due - now()),
    );
  }

  function run(request: AsyncOptionsRequest): void {
    const controller = new AbortController();
    controllers.set(request.id, controller);
    let result: AsyncOptionsPage<Item> | Promise<AsyncOptionsPage<Item>>;
    try {
      result = options.load(request, controller.signal);
    } catch (error) {
      controllers.delete(request.id);
      apply({ kind: "failed", request: request.id, error });
      return;
    }
    void Promise.resolve(result).then(
      (page) => {
        controllers.delete(request.id);
        if (!disposed) {
          apply({ kind: "settled", request: request.id, result: page });
        }
      },
      (error: unknown) => {
        controllers.delete(request.id);
        if (disposed) return;
        if (controller.signal.aborted) {
          apply({ kind: "aborted", request: request.id });
        } else {
          apply({ kind: "failed", request: request.id, error });
        }
      },
    );
  }

  function apply(event: AsyncOptionsEvent<Item>): void {
    if (disposed) return;
    const step = asyncOptionsStep(state, event);
    if (step.abort !== null) {
      controllers.get(step.abort)?.abort();
      controllers.delete(step.abort);
    }
    if (step.state !== state) {
      state = step.state;
      options.onChange?.(state);
      syncInputs();
    }
    schedule();
    if (step.request !== null) {
      run(step.request);
    }
  }

  return {
    state: () => state,
    start() {
      apply({ kind: "tick", at: now() });
    },
    query(text) {
      apply({ kind: "query", query: text, at: now() });
    },
    bindInput(element) {
      const onInput = (): void => {
        apply({ kind: "query", query: element.value, at: now() });
      };
      element.addEventListener("input", onInput);
      inputs.add(element);
      if (element.value !== state.query) {
        apply({ kind: "query", query: element.value, at: now() });
      }
      const release = (): void => {
        element.removeEventListener("input", onInput);
        inputs.delete(element);
        inputReleases.delete(release);
      };
      inputReleases.add(release);
      return release;
    },
    loadMore() {
      apply({ kind: "more", at: now() });
    },
    canLoadMore() {
      return canLoadMore(state);
    },
    retry() {
      apply({ kind: "retry", at: now() });
    },
    cancel() {
      apply({ kind: "cancel" });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimer();
      for (const controller of controllers.values()) {
        controller.abort();
      }
      controllers.clear();
      for (const release of Array.from(inputReleases)) {
        release();
      }
      inputs.clear();
    },
  };
}
