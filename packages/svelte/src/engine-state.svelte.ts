// Internal: mirrors an engine's ReadableStore into runes state for the owning
// component's lifetime. Shared by the dnd, virtual and presence rune modules.

import { untrack } from "svelte";
import type { ReadableStore } from "@bevelo/runtime/store";

/** A reactive slice: reading `current` in a template or `$derived` tracks it. */
export interface Current<T> {
  readonly current: T;
}

/**
 * Holds `select(store.get())` in `$state.raw` and replaces it only when `equal` says the slice
 * changed, so a pointer move that leaves the slice alone re-renders nothing. The subscription
 * lives in an `$effect`: none on the server, and it ends on unmount. Reactive reads inside
 * `select` (a key getter) resubscribe when they change.
 */
export function fromStore<S, T>(
  store: ReadableStore<S>,
  select: (state: S) => T,
  equal: (a: T, b: T) => boolean = Object.is,
): Current<T> {
  let held = untrack(() => select(store.get()));
  let value = $state.raw(held);
  const sync = (next: T): void => {
    if (equal(held, next)) return;
    held = next;
    value = next;
  };
  $effect(() => {
    sync(select(store.get()));
    return store.subscribe(() => sync(untrack(() => select(store.get()))));
  });
  return {
    get current() {
      return value;
    },
  };
}
