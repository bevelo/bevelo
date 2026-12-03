// Internal to @bevelo/solid: the one bridge from an engine's readable store to a Solid
// accessor. The engines notify only when they publish a new snapshot, so the signal's
// default equality is enough.

import { createSignal, onCleanup } from "solid-js";
import type { Accessor } from "solid-js";

/** What every engine handle exposes for reading: a snapshot and a change listener. */
export interface Readable<T> {
  get(): T;
  subscribe(listener: () => void): () => void;
}

/** The store's snapshot as an accessor, unsubscribed with the current owner. */
export function storeSignal<T>(store: Readable<T>): Accessor<T> {
  const [value, set] = createSignal(store.get());
  onCleanup(store.subscribe(() => set(() => store.get())));
  return value;
}
