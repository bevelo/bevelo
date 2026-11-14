// The React adapter: it owns the instance's lifetime and nothing else.
//
// A component instance already knows how to build and patch its own DOM, so the
// adapter's whole job is to
//
//   1. create one instance per mounted component,
//   2. hand its element to React to place (through a container ref, so React
//      never re-creates the tree),
//   3. push prop changes into it with `update`,
//   4. dispose it on unmount.
//
// This is deliberately not a hook-per-part abstraction: a component that owns
// its DOM needs no per-element bridges, and a component that will augment host
// markup gets its own adapter contract when that layer exists.

import { useEffect, useLayoutEffect, useRef } from "react";
import { flush } from "@ui-next/core";
import type { ComponentInstance, PropsOf } from "@ui-next/core";
import type { PropSpec } from "@ui-next/core";

type Schema = Record<string, PropSpec<unknown>>;

/** What `defineComponent` returns, as far as an adapter needs to know. */
export interface ComponentFactory<Schema_ extends Schema, Api> {
  (props?: PropsOf<Schema_>): ComponentInstance<Schema_, Api>;
  readonly name: string;
  readonly props: Schema_;
}

/** Layout effect on the client, effect on the server (where neither runs). */
export const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Creates an instance when the component mounts and keeps it for the element's
 * lifetime. Props are applied after every render, so React stays the source of
 * truth for inputs while the instance stays the source of truth for its own
 * state.
 */
export function useComponent<Schema_ extends Schema, Api>(
  factory: ComponentFactory<Schema_, Api>,
  props: PropsOf<Schema_>,
): ComponentInstance<Schema_, Api> {
  const instance = useRef<ComponentInstance<Schema_, Api> | null>(null);
  if (instance.current === null) {
    instance.current = factory(props);
  }
  const current = instance.current;

  // `update` only writes signals; the DOM follows on the next flush. Settling
  // it here means the element React is holding is already correct when a host
  // measures layout in its own effect, and React's commit order stays intact.
  useIsomorphicLayoutEffect(() => {
    current.update(props);
    flush();
  });

  useIsomorphicLayoutEffect(
    () => () => {
      current.dispose();
      instance.current = null;
    },
    [],
  );

  return current;
}
