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

/** Visits every item in a set synchronously with zero allocation for 0 or 1 item. */
export function notifyEach<T>(items: ReadonlySet<T>, visit: (item: T) => void) {
  const size = items.size;
  if (size === 0) return;
  if (size === 1) {
    for (const item of items) {
      visit(item);
      return;
    }
  }
  // Snapshot multi-item sets so items added mid-iteration are skipped and deletions are respected.
  for (const item of Array.from(items)) {
    if (items.has(item)) visit(item);
  }
}

/** Notifies a set of listeners synchronously with zero allocation for 0 or 1 listener. */
export function notifyListeners<Args extends readonly unknown[]>(
  listeners: ReadonlySet<(...args: Args) => void>,
  ...args: Args
) {
  notifyEach(listeners, (listener) => listener(...args));
}

/** Runs the reducer; notifies synchronously, and only when it returned a new reference. */
export function createStore<S, E>(reducer: (state: S, event: E) => S, initial: S): Store<S, E> {
  let state = initial;
  // One record per subscription, so subscribing the same function twice is two subscriptions.
  const listeners = new Set<{ readonly listener: () => void }>();
  return {
    get: () => state,
    subscribe(listener: () => void) {
      const record = { listener };
      listeners.add(record);
      return () => {
        listeners.delete(record);
      };
    },
    dispatch(event: E) {
      const next = reducer(state, event);
      if (Object.is(next, state)) return;
      state = next;
      notifyEach(listeners, (record) => record.listener());
    },
  };
}
