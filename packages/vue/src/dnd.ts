// Vue composables over the `@bevelo/dnd` coordinator. `useDnd` creates one coordinator per
// scope and hands it back; zones, items and overlays take it as their first argument, so
// several coordinators can share a tree with no provide/inject. Options and specs are
// values, refs or getters; a reactive change reaches the engine through `update`. Zone and
// item registration runs after the DOM patch, because a zone's changed `items` after a drop
// is the signal the drop animation waits for.
//
// @experimental — may change in any minor release.

import { onScopeDispose, shallowRef, toValue, watch } from "vue";
import type { MaybeRefOrGetter, ShallowRef } from "vue";
import { handleAttributes } from "@bevelo/dnd/a11y";
import { createDnd } from "@bevelo/dnd/dom";
import type { Dnd, DndItemOptions, DndOptions, DndPlugins, OperationsOf, ZoneSpecBase, ZoneSpecOf } from "@bevelo/dnd/dom";
import { isDragged, placeholderOf, zoneFlags } from "@bevelo/dnd/state";
import type { DragSource, DragState, Operation, Placeholder } from "@bevelo/dnd/state";
import { elementOf, storeRef } from "./engine-refs";
import type { ElementRef } from "./engine-refs";

export type { ElementRef } from "./engine-refs";
export type { Dnd, DndOptions, DndPlugin, DndPlugins, ZoneSpec } from "@bevelo/dnd/dom";

/**
 * Creates a drag-and-drop coordinator for this scope and disposes it with the scope. Pass
 * a getter when options read reactive state; each change calls `dnd.update`. Callbacks
 * run with whatever they read at call time, so they need no getter. `options.plugins` add what one list does
 * not do (`boardZones()`, `treeZones(outline)`, `virtualZones()`, `selection()`, `operations()`,
 * `autoscroll()` from `@bevelo/dnd/dom`), and type the result and the zone specs.
 */
export function useDnd<const P extends DndPlugins = []>(
  options: MaybeRefOrGetter<DndOptions<OperationsOf<P>, P>>,
): Dnd<OperationsOf<P>, ZoneSpecOf<P>> {
  const dnd = createDnd<P>(toValue(options));
  watch(() => toValue(options), (next) => dnd.update(next));
  onScopeDispose(() => dnd.dispose());
  return dnd;
}

/** What `useDropZone` returns. Bind `ref` to the element whose content holds the items. */
export interface DropZoneBinding<Op extends Operation> {
  readonly ref: ElementRef;
  /** The preview is over this zone. */
  readonly over: Readonly<ShallowRef<boolean>>;
  /** The operation a drop here would get; null when not over or refused. */
  readonly operation: Readonly<ShallowRef<Op | null>>;
  /** The opened gap in this zone, for a rendered placeholder; null otherwise. */
  readonly placeholder: Readonly<ShallowRef<Placeholder | null>>;
}

const samePlaceholder = (a: Placeholder | null, b: Placeholder | null): boolean =>
  a === b ||
  (a !== null && b !== null && a.zoneId === b.zoneId && a.index === b.index && a.depth === b.depth && a.start === b.start && a.size === b.size);

/**
 * Registers a drop zone. `spec` carries the zone's `items` (its order) or a virtualizer's
 * `source`; it is passed to `zone.update` after every patch it changes in.
 */
export function useDropZone<Op extends Operation, Spec extends ZoneSpecBase>(
  dnd: Dnd<Op, Spec>,
  spec: MaybeRefOrGetter<Spec>,
): DropZoneBinding<Op> {
  let current = toValue(spec);
  const zone = dnd.zone(current);
  watch(
    () => toValue(spec),
    (next) => {
      current = next;
      zone.update(next);
    },
    { flush: "post" },
  );
  let el: HTMLElement | null = null;
  let detach: (() => void) | null = null;
  onScopeDispose(() => {
    detach?.();
    zone.dispose();
  });
  const flags = (state: DragState<Op>) => zoneFlags(state, current.id);
  return {
    ref(value) {
      const next = elementOf(value);
      if (next === el) return;
      detach?.();
      el = next;
      detach = next === null ? null : zone.attach(next);
    },
    over: storeRef(dnd.state, (state) => flags(state).over),
    operation: storeRef(dnd.state, (state) => flags(state).operation as Op | null),
    placeholder: storeRef(
      dnd.state,
      (state) => {
        const placeholder = placeholderOf(state);
        return placeholder?.zoneId === current.id ? placeholder : null;
      },
      samePlaceholder,
    ),
  };
}

/** What `useDragItem` returns. */
export interface DragItemBinding {
  /** The item element; it starts drags itself until `handleRef` is bound. */
  readonly ref: ElementRef;
  /** An element inside the item that becomes the only one starting drags. */
  readonly handleRef: ElementRef;
  /** role, tabindex and ARIA for whichever element starts drags: `v-bind="attrs"`. */
  readonly attrs: Readonly<ShallowRef<Readonly<Record<string, string>>>>;
  /** The item travels with the drag (dragging or settling). */
  readonly dragging: Readonly<ShallowRef<boolean>>;
}

/** Registers a draggable item, and its handle when `handleRef` is bound. */
export function useDragItem<Op extends Operation>(
  dnd: Dnd<Op>,
  key: MaybeRefOrGetter<string>,
  options?: MaybeRefOrGetter<DndItemOptions | undefined>,
): DragItemBinding {
  const item = shallowRef<HTMLElement | null>(null);
  const handle = shallowRef<HTMLElement | null>(null);
  const keyOf = () => toValue(key);
  watch(
    [item, keyOf, () => toValue(options)?.disabled === true, () => toValue(options)?.entity?.type, () => toValue(options)?.entity?.scope],
    ([el, k, disabled, entityType, entityScope], _, onCleanup) => {
      if (el !== null) {
        onCleanup(
          dnd.item(k, el, {
            disabled,
            ...(entityType === undefined ? {} : { entity: { type: entityType, ...(entityScope === undefined ? {} : { scope: entityScope }) } }),
          }),
        );
      }
    },
    { flush: "post" },
  );
  watch(
    [handle, keyOf],
    ([el, k], _, onCleanup) => {
      if (el !== null) onCleanup(dnd.handle(k, el));
    },
    { flush: "post" },
  );
  return {
    ref: (value) => (item.value = elementOf(value)),
    handleRef: (value) => (handle.value = elementOf(value)),
    attrs: storeRef(
      dnd.state,
      (state) => handleAttributes(state, keyOf(), dnd.instructionsId),
      (a, b) => a["aria-pressed"] === b["aria-pressed"] && a["aria-describedby"] === b["aria-describedby"],
    ),
    dragging: storeRef(dnd.state, (state) => isDragged(state, keyOf())),
  };
}

/** What `useDragOverlay` returns. Bind `ref` to the element `overlayPreview` moves. */
export interface DragOverlayBinding<Op extends Operation> {
  readonly ref: ElementRef;
  /** What is being dragged, from lift until the drop settles; null when idle. */
  readonly source: Readonly<ShallowRef<DragSource | null>>;
  readonly operation: Readonly<ShallowRef<Op | null>>;
}

/** Registers the host-rendered overlay `overlayPreview` moves, and reads what it shows. */
export function useDragOverlay<Op extends Operation>(dnd: Dnd<Op>): DragOverlayBinding<Op> {
  let el: HTMLElement | null = null;
  let detach: (() => void) | null = null;
  onScopeDispose(() => detach?.());
  return {
    ref(value) {
      const next = elementOf(value);
      if (next === el) return;
      detach?.();
      el = next;
      detach = next === null ? null : dnd.overlay(next);
    },
    source: storeRef(dnd.state, (state) => (state.phase === "idle" ? null : state.source)),
    operation: storeRef(dnd.state, (state) => (state.phase === "dragging" ? state.operation : null)),
  };
}

/** A slice of the drag state as a shallowRef, written only when `equal` says it changed. */
export function useDragState<Op extends Operation, T>(
  dnd: Dnd<Op>,
  select: (state: DragState<Op>) => T,
  equal?: (a: T, b: T) => boolean,
): Readonly<ShallowRef<T>> {
  return storeRef(dnd.state, select, equal);
}
