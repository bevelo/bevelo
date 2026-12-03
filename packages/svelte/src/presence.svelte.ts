// Presence for Svelte 5: `@bevelo/motion/presence` behind rune helpers.
//
// `usePresence` keeps an element mounted through its exit: render it while `mounted`, attach
// it with `{@attach p.attach}`, and the engine writes `data-state` and plays each phase. CSS
// owns the motion by default (`cssRunner`); `springRunner` from `@bevelo/motion/spring-value`
// drives a progress value instead. `usePresenceGroup` does the same for a keyed list, keeping an
// exiting entry in its place. The open flag and the values are getters, applied in an
// `$effect.pre` so a change mounts in the same update. A server render shows the initial state.
//
// @experimental — may change in any minor release.

import { untrack } from "svelte";
import type { Attachment } from "svelte/attachments";
import { createPresence, createPresenceGroup } from "@bevelo/motion/presence";
import type { PresenceEntry, PresenceGroupOptions, PresenceOptions, PresenceState } from "@bevelo/motion/presence";
import { fromStore } from "./engine-state.svelte.js";

export type {
  PresenceGroupOptions,
  PresenceMode,
  PresenceOptions,
  PresenceRunner,
  PresenceState,
} from "@bevelo/motion/presence";

/** What `usePresence` returns. `mounted` and `state` are reactive. */
export interface PresenceView {
  /** Keep the element rendered while true: through `entering`, `open` and `exiting`. */
  readonly mounted: boolean;
  readonly state: PresenceState;
  /** `{@attach p.attach}` on the element whose phases play. */
  readonly attach: Attachment<Element>;
}

/** One rendered member of a presence group. */
export interface PresenceGroupItem<T> extends PresenceEntry<T> {
  /** `{@attach entry.attach}` on the member's element. Stable per key. */
  readonly attach: Attachment<HTMLElement>;
}

/** What `usePresenceGroup` returns. */
export interface PresenceGroupView<T> {
  /** The mounted members in render order; an exiting member keeps its place and its last value. */
  readonly entries: readonly PresenceGroupItem<T>[];
}

/** One element's presence, following `open`. It disposes on unmount. */
export function usePresence(open: () => boolean, options?: () => PresenceOptions): PresenceView {
  const presence = createPresence(untrack(open), untrack(() => options?.() ?? {}));
  $effect.pre(() => presence.setOpen(open()));
  if (options !== undefined) $effect(() => presence.update(options()));
  $effect(() => () => presence.dispose());
  const snapshot = fromStore(presence, (state) => state);
  return {
    get mounted() {
      return snapshot.current.mounted;
    },
    get state() {
      return snapshot.current.state;
    },
    attach: (el) => presence.attach(el),
  };
}

/** A keyed list's presence, following `values`. It disposes on unmount. */
export function usePresenceGroup<T>(
  values: () => readonly T[],
  keyOf: (value: T) => string,
  options?: () => PresenceGroupOptions,
): PresenceGroupView<T> {
  const group = createPresenceGroup<T>(untrack(() => options?.() ?? {}));
  group.sync(untrack(values), keyOf);
  $effect.pre(() => group.sync(values(), keyOf));
  if (options !== undefined) $effect(() => group.update(options()));
  $effect(() => () => group.dispose());
  const snapshot = fromStore(group, (entries) => entries);
  let attachments = new Map<string, Attachment<HTMLElement>>();
  const entries = $derived.by(() => {
    const next = new Map<string, Attachment<HTMLElement>>();
    const items = snapshot.current.map((entry) => {
      const attach = attachments.get(entry.key) ?? ((el: HTMLElement) => group.attach(entry.key, el));
      next.set(entry.key, attach);
      return { ...entry, attach };
    });
    attachments = next;
    return items;
  });
  return {
    get entries() {
      return entries;
    },
  };
}
