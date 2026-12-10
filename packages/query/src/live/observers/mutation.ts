// Mutation watcher and observer.
import { deriveMutationSnapshot } from "../../pure/state";
import type { MutationAction } from "../../pure/state";
import type {
  MutateAsyncFunction,
  MutateCallOptions,
  MutateFunction,
  MutationEntryState,
  MutationSnapshot,
  MutationSpec,
} from "../../pure/types";
import type { ReadableStore } from "@bevelo/runtime/store";
import type { MutationEntry, MutationObserverListener } from "../cache";
import type { QueryClientMutations } from "../client-types";
import { notifyListeners } from "./shared";

export interface MutationWatcherHandle<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
> extends ReadableStore<MutationSnapshot<TData, TError, TVariables, TContext>> {
  update(options: MutationSpec<TData, TError, TVariables, TContext>): void;
  mutate: MutateFunction<TData, TError, TVariables, TContext>;
  mutateAsync: MutateAsyncFunction<TData, TError, TVariables, TContext>;
  onMutationUpdate(action: MutationAction<TData, TError, TVariables, TContext>): void;
  hasListeners(): boolean;
  reset(): void;
  dispose(): void;
}

const IDLE_MUTATION_STATE: MutationEntryState<never, never, never, never> = {
  context: undefined,
  data: undefined,
  error: null,
  failureCount: 0,
  failureReason: null,
  isPaused: false,
  status: "idle",
  variables: undefined,
  submittedAt: 0,
};

/** Creates a reactive watcher for executing mutations with optimistic rollback and callbacks. */
export function createMutationWatcher<
  TData = unknown,
  TError = Error,
  TVariables = void,
  TContext = unknown,
>(
  client: QueryClientMutations,
  initialOptions: MutationSpec<TData, TError, TVariables, TContext>,
): MutationWatcherHandle<TData, TError, TVariables, TContext> {
  let options = client.defaultMutationOptions(initialOptions);
  let currentEntry: MutationEntry<TData, TError, TVariables, TContext> | undefined;
  let currentResult!: MutationSnapshot<TData, TError, TVariables, TContext>;
  let mutateCallOptions: MutateCallOptions<TData, TError, TVariables, TContext> | undefined;
  const listeners = new Set<() => void>();

  function replayMutateCallbacks(action: MutationAction<TData, TError, TVariables, TContext>): void {
    if (mutateCallOptions === undefined || listeners.size === 0) return;
    const variables = currentResult.variables;
    const context = currentResult.context;
    if (action.type === "success") {
      mutateCallOptions.onSuccess?.(action.data as TData, variables as TVariables, context as TContext);
      mutateCallOptions.onSettled?.(action.data as TData, null, variables as TVariables, context);
    } else if (action.type === "error") {
      mutateCallOptions.onError?.(action.error as TError, variables as TVariables, context);
      mutateCallOptions.onSettled?.(undefined, action.error as TError, variables as TVariables, context);
    }
  }

  const listenerRef: MutationObserverListener<TData, TError, TVariables, TContext> = {
    onMutationUpdate: (action) => {
      recompute(false);
      replayMutateCallbacks(action);
    },
  };

  function recompute(silent = false): void {
    const prev = currentResult;
    const state = currentEntry ? currentEntry.state : (IDLE_MUTATION_STATE as MutationEntryState<TData, TError, TVariables, TContext>);
    currentResult = deriveMutationSnapshot(state, {
      reset,
      mutate: mutate as MutateFunction<TData, TError, TVariables, TContext>,
      mutateAsync: mutateAsync as MutateAsyncFunction<TData, TError, TVariables, TContext>,
    });
    if (!silent && prev !== undefined) notifyListeners(listeners);
  }

  function reset(): void {
    currentEntry?.removeWatcher(listenerRef);
    currentEntry = undefined;
    recompute(false);
  }

  async function mutateAsync(
    variables?: TVariables,
    callOptions?: MutateCallOptions<TData, TError, TVariables, TContext>,
  ): Promise<TData> {
    mutateCallOptions = callOptions;
    currentEntry?.removeWatcher(listenerRef);
    options = client.defaultMutationOptions(options);
    const entry = client.getMutationCache().build<TData, TError, TVariables, TContext>(options);
    currentEntry = entry;
    entry.addWatcher(listenerRef);
    recompute(false);

    return await entry.execute(variables as TVariables);
  }

  function mutate(variables?: TVariables, callOptions?: MutateCallOptions<TData, TError, TVariables, TContext>): void {
    void mutateAsync(variables, callOptions).catch(() => undefined);
  }

  recompute(true);

  return {
    get: () => currentResult,
    subscribe(listener): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update(nextOptions): void {
      options = client.defaultMutationOptions(nextOptions);
    },
    mutate: mutate as MutateFunction<TData, TError, TVariables, TContext>,
    mutateAsync: mutateAsync as MutateAsyncFunction<TData, TError, TVariables, TContext>,
    onMutationUpdate: (action) => {
      recompute(false);
      replayMutateCallbacks(action);
    },
    hasListeners: (): boolean => listeners.size > 0,
    reset,
    dispose(): void {
      listeners.clear();
      currentEntry?.removeWatcher(listenerRef);
      currentEntry = undefined;
    },
  };
}

/** Class observer managing imperative mutation state and callbacks. */
export class MutationObserver<TData = unknown, TError = Error, TVariables = void, TContext = unknown> {
  readonly #w: MutationWatcherHandle<TData, TError, TVariables, TContext>;
  options: MutationSpec<TData, TError, TVariables, TContext>;

  constructor(client: QueryClientMutations, options: MutationSpec<TData, TError, TVariables, TContext>) {
    this.options = options;
    this.#w = createMutationWatcher(client, options);
  }

  subscribe = (listener: (result: MutationSnapshot<TData, TError, TVariables, TContext>) => void): (() => void) =>
    this.#w.subscribe(() => listener(this.#w.get()));

  setOptions(options: MutationSpec<TData, TError, TVariables, TContext>): void {
    this.options = options;
    this.#w.update(options);
  }

  /** Methods are arrow fields already; kept for TanStack Query parity. */
  bindMethods = (): void => undefined;
  hasListeners = (): boolean => this.#w.hasListeners();
  onMutationUpdate = (action: MutationAction<TData, TError, TVariables, TContext>): void =>
    this.#w.onMutationUpdate(action);
  onSubscribe = (): void => undefined;
  onUnsubscribe = (): void => undefined;

  getCurrentResult = () => this.#w.get();
  reset = () => this.#w.reset();
  destroy = () => this.#w.dispose();

  mutate: MutateAsyncFunction<TData, TError, TVariables, TContext> = ((
    variables?: TVariables,
    options?: MutateCallOptions<TData, TError, TVariables, TContext>,
  ) => this.#w.mutateAsync(variables as TVariables, options)) as MutateAsyncFunction<
    TData,
    TError,
    TVariables,
    TContext
  >;
}
