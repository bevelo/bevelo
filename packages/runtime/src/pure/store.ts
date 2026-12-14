// The engine store: a reducer behind a readable handle. Engines keep the writable
// store private and hand out the `ReadableStore` half, so only the engine's own
// inputs advance its state.
//
// @stable — follows semver.

/** What hooks subscribe to. `get()` keeps its identity until the state changes. */
export interface ReadableStore<S> {
  /** The current state. */
  get(): S;
  /** Calls `listener` after each state change. Returns the unsubscribe, which is idempotent. */
  subscribe(listener: () => void): () => void;
}

/** The engine-private writable store. Never returned from a public handle. */
export interface Store<S, E> extends ReadableStore<S> {
  /** Runs the reducer on `event`; listeners hear about it only when the state reference changed. */
  dispatch(event: E): void;
}

/** Notifies a set of listeners synchronously with zero allocation for 0 or 1 listener. */
export function notifyListeners<Args extends readonly unknown[]>(
  listeners: ReadonlySet<(...args: Args) => void>,
  ...args: Args
): void {
  const size = listeners.size;
  if (size === 0) return;
  if (size === 1) {
    for (const listener of listeners) {
      listener(...args);
      return;
    }
  }
  for (const listener of Array.from(listeners)) {
    if (listeners.has(listener)) listener(...args);
  }
}

/** Runs the reducer; notifies synchronously, and only when it returned a new reference. */
export function createStore<S, E>(reducer: (state: S, event: E) => S, initial: S): Store<S, E> {
  let state = initial;
  // One record per subscription, so subscribing the same function twice is two subscriptions.
  const listeners = new Set<{ readonly listener: () => void }>();
  return {
    get: () => state,
    subscribe(listener: () => void): () => void {
      const record = { listener };
      listeners.add(record);
      return () => {
        listeners.delete(record);
      };
    },
    dispatch(event: E): void {
      const next = reducer(state, event);
      if (Object.is(next, state)) return;
      state = next;
      const size = listeners.size;
      if (size === 0) return;
      if (size === 1) {
        for (const record of listeners) {
          record.listener();
          return;
        }
      }
      // A snapshot, so a listener that subscribes during notification hears the next change, not this one.
      for (const record of Array.from(listeners)) {
        if (listeners.has(record)) record.listener();
      }
    },
  };
}
