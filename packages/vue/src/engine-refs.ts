// Internal glue the engine composables share: an engine store read into a shallowRef, and
// the element behind a function template ref. Not a public module.

import { onScopeDispose, shallowRef } from "vue";
import type { ComponentPublicInstance, ShallowRef } from "vue";

/** A function template ref: bind it with `:ref="binding.ref"`. Vue passes null on unmount. */
export type ElementRef = (value: Element | ComponentPublicInstance | null) => void;

/** A store an engine exposes: `get` keeps its identity until the state changes. */
export interface Readable<S> {
  get(): S;
  subscribe(listener: () => void): () => void;
}

/** The element a template ref names: the element itself, or a component's root element. */
export function elementOf(value: Element | ComponentPublicInstance | null): HTMLElement | null {
  const el = value !== null && "$el" in value ? (value.$el as unknown) : value;
  return el instanceof HTMLElement ? el : null;
}

/**
 * A slice of `store` as a shallowRef. It is written only when the slice changes under
 * `equal`, so a pointer move that leaves the slice alone renders nothing. The subscription
 * ends with the calling effect scope.
 */
export function storeRef<S, T>(
  store: Readable<S>,
  select: (state: S) => T,
  equal: (a: T, b: T) => boolean = Object.is,
): Readonly<ShallowRef<T>> {
  const out = shallowRef(select(store.get()));
  onScopeDispose(
    store.subscribe(() => {
      const next = select(store.get());
      if (!equal(out.value, next)) out.value = next;
    }),
  );
  return out;
}
