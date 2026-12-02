// Vue composables over `@bevelo/motion/presence`: keep an element mounted while it plays its
// exit, and a keyed list's leavers mounted while theirs play. The engine writes
// `data-state` on the bound element and runs the phase (CSS by default, or a runner such as
// `springRunner`); the component renders from `mounted` and `state`.
//
// @experimental — may change in any minor release.

import { onScopeDispose, shallowRef, toValue, watch } from "vue";
import type { MaybeRefOrGetter, ShallowRef } from "vue";
import { createPresence, createPresenceGroup } from "@bevelo/motion/presence";
import type { PresenceEntry, PresenceGroupOptions, PresenceOptions, PresenceState } from "@bevelo/motion/presence";
import { elementOf, storeRef } from "./engine-refs";
import type { ElementRef } from "./engine-refs";

export type { ElementRef } from "./engine-refs";
export type { PresenceGroupOptions, PresenceMode, PresenceOptions, PresenceRunner, PresenceState } from "@bevelo/motion/presence";

/** What `usePresence` returns. Render with `v-if="mounted"` and bind `:ref="ref"`. */
export interface PresenceBinding {
  readonly mounted: Readonly<ShallowRef<boolean>>;
  readonly state: Readonly<ShallowRef<PresenceState>>;
  readonly ref: ElementRef;
}

/**
 * One element's presence. `open` is a value, ref or getter; closing keeps the element
 * mounted until its exit settles, and reopening mid-exit reverses into an enter.
 */
export function usePresence(open: MaybeRefOrGetter<boolean>, options?: MaybeRefOrGetter<PresenceOptions | undefined>): PresenceBinding {
  const presence = createPresence(toValue(open), toValue(options) ?? {});
  watch(() => toValue(open), (next) => presence.setOpen(next));
  watch(() => toValue(options), (next) => presence.update(next ?? {}));
  let el: Element | null = null;
  let detach: (() => void) | null = null;
  onScopeDispose(() => {
    detach?.();
    presence.dispose();
  });
  return {
    mounted: storeRef(presence, (s) => s.mounted),
    state: storeRef(presence, (s) => s.state),
    ref(value) {
      const next = elementOf(value);
      if (next === el) return;
      detach?.();
      el = next;
      detach = next === null ? null : presence.attach(next);
    },
  };
}

/** One rendered member of a presence group. Bind `:ref="entry.ref"`; it is stable per key. */
export interface PresenceGroupItem<T> extends PresenceEntry<T> {
  readonly ref: ElementRef;
}

/**
 * A keyed list's presence: the returned entries are the mounted members in render order,
 * leavers included until their exit settles. `values` is a value, ref or getter; a new
 * array, or a reactive array's mutation, syncs the group before the next render.
 */
export function usePresenceGroup<T>(
  values: MaybeRefOrGetter<readonly T[]>,
  keyOf: (value: T) => string,
  options?: MaybeRefOrGetter<PresenceGroupOptions | undefined>,
): Readonly<ShallowRef<readonly PresenceGroupItem<T>[]>> {
  const group = createPresenceGroup<T>(toValue(options) ?? {});
  watch(() => [...toValue(values)], (next) => group.sync(next, keyOf), { immediate: true });
  watch(() => toValue(options), (next) => group.update(next ?? {}));
  onScopeDispose(() => group.dispose());

  /** Per key: the ref Vue sees (one identity for the key's life) and its element's detach. */
  const refs = new Map<string, { readonly ref: ElementRef; el: HTMLElement | null; detach: (() => void) | null }>();
  const refFor = (key: string): ElementRef => {
    let record = refs.get(key);
    if (record === undefined) {
      const created: { ref: ElementRef; el: HTMLElement | null; detach: (() => void) | null } = {
        el: null,
        detach: null,
        ref(value) {
          const next = elementOf(value);
          if (next === created.el) return;
          created.detach?.();
          created.el = next;
          created.detach = next === null ? null : group.attach(key, next);
        },
      };
      refs.set(key, (record = created));
    }
    return record.ref;
  };

  let previous = new Map<PresenceEntry<T>, PresenceGroupItem<T>>();
  const items = shallowRef<readonly PresenceGroupItem<T>[]>([]);
  const project = (entries: readonly PresenceEntry<T>[]): void => {
    const next = new Map<PresenceEntry<T>, PresenceGroupItem<T>>();
    const live = new Set<string>();
    const out = entries.map((entry) => {
      live.add(entry.key);
      const item = previous.get(entry) ?? { ...entry, ref: refFor(entry.key) };
      next.set(entry, item);
      return item;
    });
    for (const key of refs.keys()) if (!live.has(key)) refs.delete(key);
    previous = next;
    items.value = out;
  };
  project(group.get());
  onScopeDispose(group.subscribe(() => project(group.get())));
  return items;
}
