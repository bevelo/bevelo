// Solid primitives over the presence engine of @bevelo/motion. They keep an element mounted
// through its exit: render while `mounted()` is true, put `ref` on the element, and the
// engine writes `data-state` and runs the runner (CSS transitions by default) per phase.
//
// The engine's own `createPresence` and `createPresenceGroup` are store factories with a
// different signature, so these take Signal names: `createPresenceSignal` and
// `createPresenceGroupSignal` return accessors, never a store.
//
// @experimental — may change in any minor release.

import { createPresence, createPresenceGroup } from "@bevelo/motion/presence";
import type { PresenceGroupOptions, PresenceOptions, PresenceState } from "@bevelo/motion/presence";
import { createEffect, createMemo, createRenderEffect, createSignal, onCleanup, untrack } from "solid-js";
import type { Accessor, Setter } from "solid-js";
import { storeSignal } from "./engine-signal";

export { cssRunner } from "@bevelo/motion/presence";
export type { PresenceGroupOptions, PresenceMode, PresenceOptions, PresenceRunner, PresenceState } from "@bevelo/motion/presence";

/** What {@link createPresenceSignal} gives its template. */
export interface PresenceSignal {
  /** Render the element while true: through the exit, and false once it has finished. */
  readonly mounted: Accessor<boolean>;
  readonly state: Accessor<PresenceState>;
  /** Ref for the element the phases run on. */
  readonly ref: (el: Element) => void;
}

/**
 * @experimental
 * One element's presence, following `open`. Disposed with the owner.
 */
export function createPresenceSignal(open: Accessor<boolean>, options?: Accessor<PresenceOptions>): PresenceSignal {
  const presence = createPresence(untrack(open), untrack(() => options?.()));
  createRenderEffect(() => presence.setOpen(open()));
  if (options !== undefined) createEffect(() => presence.update(options()));
  let detach: (() => void) | undefined;
  onCleanup(() => {
    detach?.();
    presence.dispose();
  });
  const snapshot = storeSignal(presence);
  return {
    mounted: createMemo(() => snapshot().mounted),
    state: createMemo(() => snapshot().state),
    ref(el) {
      detach?.();
      detach = presence.attach(el);
    },
  };
}

/** One member of a presence group. Its identity is stable for its key, so `<For>` keeps its row. */
export interface PresenceItem<T> {
  readonly key: string;
  /** The latest value; an exiting member keeps the last one it had. */
  readonly value: Accessor<T>;
  readonly state: Accessor<PresenceState>;
  /** Ref for the member's element. */
  readonly ref: (el: HTMLElement) => void;
}

interface Member<T> {
  readonly item: PresenceItem<T>;
  readonly setValue: Setter<T>;
  readonly setState: Setter<PresenceState>;
}

/**
 * @experimental
 * A keyed list's presence: the members of `values`, plus the ones still exiting, in render
 * order. Render them with `<For>`. Disposed with the owner.
 */
export function createPresenceGroupSignal<T>(
  values: Accessor<readonly T[]>,
  keyOf: (value: T) => string,
  options?: Accessor<PresenceGroupOptions>,
): Accessor<readonly PresenceItem<T>[]> {
  const group = createPresenceGroup<T>(untrack(() => options?.()));
  if (options !== undefined) createEffect(() => group.update(options()));
  onCleanup(() => group.dispose());
  const entries = storeSignal(group);
  let members = new Map<string, Member<T>>();
  const list = createMemo(() => {
    const next = new Map<string, Member<T>>();
    const items = entries().map(({ key, value, state }) => {
      let member = members.get(key);
      if (member === undefined) {
        const [valueOf, setValue] = createSignal(value);
        const [stateOf, setState] = createSignal(state);
        member = { item: { key, value: valueOf, state: stateOf, ref: (el) => group.attach(key, el) }, setValue, setState };
      } else {
        member.setValue(() => value);
        member.setState(state);
      }
      next.set(key, member);
      return member.item;
    });
    members = next;
    return items;
  });
  createRenderEffect(() => group.sync(values(), keyOf));
  return list;
}
