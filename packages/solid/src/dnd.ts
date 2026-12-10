// Solid primitives over the drag-and-drop engine of @bevelo/dnd. `createDragDrop` makes the
// coordinator and returns its handle; the handle is passed by hand to every zone, item and
// overlay, so two lists on one page never share a drag by accident and no context is read.
// Options and specs are accessors: the engine reads the latest through `update` whenever a
// signal they read changes. Drag state reaches the template as memos, so a pointer move
// updates only the attributes that depend on it.
//
// Zone specs and item registrations update in render effects, in the same flush as the
// list's DOM: a drop's `onDrop` that sets the order signal is the commit the engine waits
// for before it settles.
//
// @experimental — may change in any minor release.

import { handleAttributes } from "@bevelo/dnd/a11y";
import { createDnd } from "@bevelo/dnd/dom";
import type { Dnd, DndItemOptions, DndOptions, DndPlugins, OperationsOf, ZoneSpecBase, ZoneSpecOf } from "@bevelo/dnd/dom";
import { placeholderOf } from "@bevelo/dnd/state";
import type { DragState, Operation, Placeholder } from "@bevelo/dnd/state";
import { createEffect, createMemo, createRenderEffect, createSignal, onCleanup, untrack } from "solid-js";
import type { Accessor } from "solid-js";
import { storeSignal } from "./engine-signal";

export type { Dnd, DndOptions, DndPlugin, DndPlugins, DndZone, PreviewStrategy, SettleContext, SettleStrategy, ZoneSpec } from "@bevelo/dnd/dom";
export type { DragState, DropResult, Operation, Placeholder } from "@bevelo/dnd/state";

/** One state accessor per coordinator, shared by every primitive that reads it. */
const states = new WeakMap<object, Accessor<DragState>>();

function stateOf<Op extends Operation>(dnd: Pick<Dnd<Op>, "state">): Accessor<DragState<Op>> {
  return (states.get(dnd) ?? storeSignal(dnd.state)) as Accessor<DragState<Op>>;
}

/**
 * @experimental
 * Creates the drag coordinator for this owner and disposes it with the owner. The
 * returned handle is the engine's own: pass it to {@link createDropZone},
 * {@link createDragItem} and {@link createDragOverlay}.
 */
export function createDragDrop<const P extends DndPlugins = []>(
  options: Accessor<DndOptions<OperationsOf<P>, P>>,
): Dnd<OperationsOf<P>, ZoneSpecOf<P>> {
  const dnd = createDnd<P>(untrack(options));
  states.set(dnd, storeSignal(dnd.state));
  createEffect(() => dnd.update(options()));
  onCleanup(() => dnd.dispose());
  return dnd;
}

/** What a drop zone gives its template. */
export interface DropZone<Op extends Operation = Operation> {
  /** Ref for the zone element: its box is the zone and its content holds the items. */
  readonly ref: (el: HTMLElement) => void;
  /** True while a drag's preview is over this zone. */
  readonly over: Accessor<boolean>;
  /** The operation a drop here would run, while over this zone. */
  readonly operation: Accessor<Op | null>;
  /** The opened gap in this zone, for a drop indicator; null elsewhere. */
  readonly placeholder: Accessor<Placeholder | null>;
}

const samePlaceholder = (a: Placeholder | null, b: Placeholder | null): boolean =>
  a === b || (a !== null && b !== null && a.index === b.index && a.depth === b.depth && a.start === b.start && a.size === b.size);

/**
 * @experimental
 * Registers a drop zone with `dnd`. `spec` is re-read whenever a signal it reads changes;
 * after a drop, new `items` are the commit the engine waits for.
 */
export function createDropZone<Op extends Operation, Spec extends ZoneSpecBase>(dnd: Dnd<Op, Spec>, spec: Accessor<Spec>): DropZone<Op> {
  const zone = dnd.zone(untrack(spec));
  createRenderEffect(() => zone.update(spec()));
  let detach: (() => void) | undefined;
  onCleanup(() => {
    detach?.();
    zone.dispose();
  });
  const state = stateOf(dnd);
  const id = createMemo(() => spec().id);
  const hovering = createMemo(() => {
    const s = state();
    return s.phase === "dragging" && s.hit?.zoneId === id() ? s : null;
  });
  return {
    ref(el) {
      detach?.();
      detach = zone.attach(el);
    },
    over: createMemo(() => hovering() !== null),
    operation: createMemo(() => hovering()?.operation ?? null),
    placeholder: createMemo(
      () => {
        const placeholder = placeholderOf(state());
        return placeholder?.zoneId === id() ? placeholder : null;
      },
      null,
      { equals: samePlaceholder },
    ),
  };
}

/** What a draggable item gives its template. */
export interface DragItem {
  /** Ref for the item element; it is also the handle until `handleRef` names another. */
  readonly ref: (el: HTMLElement) => void;
  /** Ref for a grip: once set, only this element starts drags of the item. */
  readonly handleRef: (el: HTMLElement) => void;
  /** Spread on the handle (the item without one): role, tab stop, instructions, pressed state. */
  readonly attrs: Accessor<Readonly<Record<string, string>>>;
  /** True while this item is carried by a drag. */
  readonly dragging: Accessor<boolean>;
}

/**
 * @experimental
 * Registers a draggable item under `key`. A key or `disabled` change re-registers it.
 */
export function createDragItem<Op extends Operation>(
  dnd: Dnd<Op>,
  key: Accessor<string>,
  options?: Accessor<DndItemOptions>,
): DragItem {
  const [item, setItem] = createSignal<HTMLElement>();
  const [handle, setHandle] = createSignal<HTMLElement>();
  createRenderEffect(() => {
    const el = item();
    const itemOptions = options?.();
    const entityType = itemOptions?.entity?.type;
    const entityScope = itemOptions?.entity?.scope;
    if (el !== undefined) {
      onCleanup(
        dnd.item(key(), el, {
          disabled: itemOptions?.disabled === true,
          ...(entityType === undefined ? {} : { entity: { type: entityType, ...(entityScope === undefined ? {} : { scope: entityScope }) } }),
        }),
      );
    }
  });
  createRenderEffect(() => {
    const el = handle();
    if (el !== undefined) onCleanup(dnd.handle(key(), el));
  });
  const state = stateOf(dnd);
  const dragging = createMemo(() => {
    const s = state();
    return s.phase === "dragging" && s.source.carried.includes(key());
  });
  return {
    ref: setItem,
    handleRef: setHandle,
    attrs: createMemo(() => {
      dragging();
      return handleAttributes(untrack(state), key(), dnd.instructionsId);
    }),
    dragging,
  };
}

/** What a drag overlay gives its template. */
export interface DragOverlay<Op extends Operation = Operation> {
  /** Ref for the element `overlayPreview` moves. */
  readonly ref: (el: HTMLElement) => void;
  /** The primary key being dragged; null when idle. Render its preview while set. */
  readonly source: Accessor<string | null>;
  readonly operation: Accessor<Op | null>;
}

/**
 * @experimental
 * Registers the element `overlayPreview` moves while a drag runs.
 */
export function createDragOverlay<Op extends Operation>(dnd: Dnd<Op>): DragOverlay<Op> {
  let detach: (() => void) | undefined;
  onCleanup(() => detach?.());
  const state = stateOf(dnd);
  return {
    ref(el) {
      detach?.();
      detach = dnd.overlay(el);
    },
    source: createMemo(() => {
      const s = state();
      return s.phase === "dragging" ? s.source.primary : null;
    }),
    operation: createMemo(() => {
      const s = state();
      return s.phase === "dragging" ? s.operation : null;
    }),
  };
}

/**
 * @experimental
 * A slice of the drag state; the accessor notifies only when `equal` says the slice changed.
 */
export function createDragState<Op extends Operation, T>(
  dnd: Dnd<Op>,
  select: (state: DragState<Op>) => T,
  equal?: (a: T, b: T) => boolean,
): Accessor<T> {
  const state = stateOf(dnd);
  return createMemo(() => select(state()), undefined, equal === undefined ? undefined : { equals: equal });
}
