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
// Three lifetime rules follow from React's own behaviour, and each one is a bug
// this file exists to prevent:
//
// 1. **StrictMode runs an effect's cleanup and then the effect again**, on the
//    same render output. Disposing inside the cleanup would kill the instance
//    React is still holding (`aria-busy`, press handlers, machine state all
//    stop). The dispose is therefore deferred one microtask and cancelled by the
//    next setup, while a real unmount has no setup to cancel it.
// 2. **A server render has no DOM to own.** Creating the instance during render
//    throws `ReferenceError: document is not defined` on a server with no DOM,
//    and a slot portal cannot be rendered by React's server renderer even when a
//    DOM global happens to exist (a jsdom prerender, a test). "Is this a client
//    render" is therefore asked of React, not of `typeof document`: the server
//    snapshot is false, so nothing is built during a server render or during
//    hydration's first pass, and the component appears on the client render that
//    follows.
// 3. **React may discard a render.** An instance is created during render so the
//    content slot exists before the first commit (a portal target cannot be one
//    render late). If that render never commits, the instance is unreachable —
//    `useLayoutEffect` never ran for it — so it is released by the same
//    microtask rule when a later render replaces it.
//
// @stable — follows semver.

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { flush } from "@ui-kit/core";
import type { ComponentInstance, Described, PropsOf } from "@ui-kit/core";
import type { PropSpec } from "@ui-kit/core";

type Schema = Record<string, PropSpec<unknown, readonly string[]>>;

/** What `defineComponent` returns, as far as an adapter needs to know. */
export interface ComponentFactory<Schema_ extends Schema, Api> {
  (props?: PropsOf<Schema_>): ComponentInstance<Schema_, Api>;
  readonly name: string;
  readonly props: Schema_;
  /** One render's description, without a DOM: the server and hydration pass. */
  readonly describe: (props?: PropsOf<Schema_>) => Described<Api>;
}

/** Layout effect on the client, effect on the server (where neither runs). */
export const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

const subscribeNothing = (): (() => void) => () => {};
const getClientSnapshot = (): boolean => true;
const getServerSnapshot = (): boolean => false;

/**
 * Whether this render may own DOM.
 *
 * True on a client render, false during React's server render and during the
 * pass React hydrates with the server snapshot. That is React's own answer, so
 * it stays correct when a DOM global exists for a reason other than a browser
 * (a jsdom prerender, a test) — the case `typeof document` gets wrong.
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(subscribeNothing, getClientSnapshot, getServerSnapshot);
}

/** One instance plus the two facts the lifetime rules need. */
interface Entry<Instance> {
  readonly instance: Instance;
  /** Set by the effect setup, cleared by its cleanup: a deferred dispose only
   * runs when nothing re-armed the entry in between. */
  mounted: boolean;
  /** True once the instance's own `dispose` has run, so a later render rebuilds
   * rather than patching a dead tree. */
  disposed: boolean;
}

/**
 * Creates an instance when the component mounts and keeps it for the element's
 * lifetime. Props are applied after every render, so React stays the source of
 * truth for inputs while the instance stays the source of truth for its own
 * state.
 *
 * Returns `undefined` on a host with no DOM: the caller renders a container and
 * nothing else.
 */
export function useComponent<Schema_ extends Schema, Api>(
  factory: ComponentFactory<Schema_, Api>,
  props: PropsOf<Schema_>,
): ComponentInstance<Schema_, Api> | undefined {
  const isClient = useIsClient();
  const holder = useRef<Entry<ComponentInstance<Schema_, Api>> | null>(null);

  if (holder.current === null && isClient) {
    holder.current = { instance: factory(props), mounted: false, disposed: false };
  }
  let entry = holder.current;
  if (entry !== null && entry.disposed && isClient) {
    // A previous lifetime was released (a host that unmounted and remounted the
    // same fiber, or a discarded render whose cleanup already ran). The render
    // output still needs an instance, so build a fresh one.
    entry = holder.current = { instance: factory(props), mounted: false, disposed: false };
  }

  // `update` only writes signals; the DOM follows on the next flush. Settling it
  // here means the element React is holding is already correct when a host
  // measures layout in its own effect, and React's commit order stays intact.
  useIsomorphicLayoutEffect(() => {
    if (entry === null) {
      return;
    }
    entry.instance.update(props);
    flush();
  });

  useIsomorphicLayoutEffect(() => {
    if (entry === null) {
      return;
    }
    const held = entry;
    held.mounted = true;
    return () => {
      held.mounted = false;
      // Deferred, not immediate: StrictMode's cleanup is followed by the setup
      // above on the same render output, which re-arms `mounted` before this
      // microtask runs. A real unmount has nothing to cancel it.
      queueMicrotask(() => {
        if (held.mounted || held.disposed) {
          return;
        }
        held.disposed = true;
        held.instance.dispose();
        if (holder.current === held) {
          holder.current = null;
        }
      });
    };
  }, []);

  return entry?.instance;
}
