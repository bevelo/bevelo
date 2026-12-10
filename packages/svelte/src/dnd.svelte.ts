// Drag and drop for Svelte 5: `@bevelo/dnd`'s `createDnd` coordinator behind rune helpers.
//
// `useDnd` returns the coordinator handle; pass it to `useDropZone`, `useDragItem` and
// `useDragOverlay` explicitly (no context). Elements register through `{@attach}`; drag
// state reaches the template through getters backed by `$state`, and only the slice a helper
// selects re-renders, so a pointer move repaints nothing the engine does not write itself.
// Options are getters: each helper calls the engine's `update` in an `$effect` whenever what
// the getter reads changes, after the DOM update, which is what a zone's commit signal needs.
// Call the helpers while a component initializes. Nothing subscribes during a server render.
// Strategies (`clonePreview`, `overlayPreview`, `animateSettle`, `springSettle`, `expandAfter`)
// and the tree maths (`outline`) come from `@bevelo/dnd`.
//
// @experimental — may change in any minor release.

import { untrack } from "svelte";
import type { Attachment } from "svelte/attachments";
import { createDnd } from "@bevelo/dnd/dom";
import type { Dnd, DndItemOptions, DndOptions, DndPlugins, OperationsOf, ZoneSpecBase, ZoneSpecOf } from "@bevelo/dnd/dom";
import { handleAttributes } from "@bevelo/dnd/a11y";
import { idle, isDragged, placeholderOf } from "@bevelo/dnd/state";
import type { DragSource, DragState, Operation, Placeholder } from "@bevelo/dnd/state";
import { fromStore } from "./engine-state.svelte.js";
import type { Current } from "./engine-state.svelte.js";

export type { Current } from "./engine-state.svelte.js";
export type { Dnd, DndOptions, DndPlugin, DndPlugins, DndZone, PreviewStrategy, SettleStrategy, ZoneSpec } from "@bevelo/dnd/dom";
export type { DragSource, DragState, DropPolicy, DropResult, Operation, Placeholder, Placement } from "@bevelo/dnd/state";

/** What `useDropZone` returns. Every field but `attach` is reactive. */
export interface DropZoneState<Op extends Operation = Operation> {
  /** `{@attach zone.attach}` on the element whose box is the zone and whose content holds the items. */
  readonly attach: Attachment<HTMLElement>;
  /** The preview is over this zone. */
  readonly over: boolean;
  /** The operation a drop here would get; null when not over or refused. */
  readonly operation: Op | null;
  /** The opened gap in this zone, in content coordinates; null when none opens here. */
  readonly placeholder: Placeholder | null;
}

/** What `useDragItem` returns. `attrs` and `dragging` are reactive. */
export interface DragItemState {
  /** `{@attach item.attach}` on the item element. It is also the handle unless `handle` is attached. */
  readonly attach: Attachment<HTMLElement>;
  /** `{@attach item.handle}` on the one element that starts drags of this item. */
  readonly handle: Attachment<HTMLElement>;
  /** Spread on the handle (or the item when it has none): role, tabindex, aria-describedby, aria-pressed. */
  readonly attrs: Readonly<Record<string, string>>;
  /** The item travels with the drag, from lift until its drop settles. */
  readonly dragging: boolean;
}

/** What `useDragOverlay` returns. `source` and `operation` are reactive. */
export interface DragOverlayState<Op extends Operation = Operation> {
  /** `{@attach overlay.attach}` on the element `overlayPreview` moves. */
  readonly attach: Attachment<HTMLElement>;
  /** The drag's source while a drag runs or settles; null at rest. */
  readonly source: DragSource | null;
  readonly operation: Op | null;
}

/** Options of `useDragItem`. */
export type DragItemOptions = DndItemOptions;

/**
 * Creates the coordinator for this component's lifetime. `options` is read again, and passed to
 * `update`, whenever what it reads changes; the handle disposes on unmount.
 */
export function useDnd<const P extends DndPlugins = []>(
  options: () => DndOptions<OperationsOf<P>, P>,
): Dnd<OperationsOf<P>, ZoneSpecOf<P>> {
  const dnd = createDnd<P>(untrack(options));
  $effect(() => dnd.update(options()));
  $effect(() => () => dnd.dispose());
  return dnd;
}

/** A slice of the drag state; `current` changes only when `equal` says the slice did. */
export function useDragState<Op extends Operation, T>(
  dnd: Dnd<Op>,
  select: (state: DragState<Op>) => T,
  equal?: (a: T, b: T) => boolean,
): Current<T> {
  return fromStore(dnd.state, select, equal);
}

type ZoneView<Op extends Operation> = { readonly over: boolean; readonly operation: Op | null; readonly placeholder: Placeholder | null };

const samePlaceholder = (a: Placeholder | null, b: Placeholder | null): boolean =>
  a === b ||
  (a !== null && b !== null && a.zoneId === b.zoneId && a.index === b.index && a.depth === b.depth && a.start === b.start && a.size === b.size);

const sameZoneView = <Op extends Operation>(a: ZoneView<Op>, b: ZoneView<Op>): boolean =>
  a.over === b.over && a.operation === b.operation && samePlaceholder(a.placeholder, b.placeholder);

/**
 * Registers a drop zone. `spec` is passed to `zone.update` after every DOM update that changes
 * what it reads: changed `items` after a drop is the signal that the app committed.
 */
export function useDropZone<Op extends Operation, Spec extends ZoneSpecBase>(dnd: Dnd<Op, Spec>, spec: () => Spec): DropZoneState<Op> {
  const zone = dnd.zone(untrack(spec));
  $effect(() => zone.update(spec()));
  $effect(() => () => zone.dispose());
  const id = $derived(spec().id);
  const view = fromStore<DragState<Op>, ZoneView<Op>>(
    dnd.state,
    (state) => {
      const over = state.phase === "dragging" && state.hit?.zoneId === id;
      const placeholder = placeholderOf(state);
      return {
        over,
        operation: over && state.phase === "dragging" ? state.operation : null,
        placeholder: placeholder?.zoneId === id ? placeholder : null,
      };
    },
    sameZoneView,
  );
  return {
    attach: (el) => zone.attach(el),
    get over() {
      return view.current.over;
    },
    get operation() {
      return view.current.operation;
    },
    get placeholder() {
      return view.current.placeholder;
    },
  };
}

/**
 * Registers an item by key. The attachment re-registers when `key` or `disabled` changes; a
 * keyed `{#each}` keeps the element, and so the registration, across reorders.
 */
export function useDragItem<Op extends Operation>(
  dnd: Dnd<Op>,
  key: () => string,
  options?: () => DragItemOptions,
): DragItemState {
  const phase = fromStore(dnd.state, (state) => (isDragged(state, key()) ? state.phase : "idle"));
  const attrs = $derived({
    ...handleAttributes(idle, key(), dnd.instructionsId),
    "aria-pressed": String(phase.current === "dragging"),
  });
  return {
    attach: (el) => {
      const itemOptions = options?.();
      const entityType = itemOptions?.entity?.type;
      const entityScope = itemOptions?.entity?.scope;
      return dnd.item(key(), el, {
        disabled: itemOptions?.disabled === true,
        ...(entityType === undefined ? {} : { entity: { type: entityType, ...(entityScope === undefined ? {} : { scope: entityScope }) } }),
      });
    },
    handle: (el) => dnd.handle(key(), el),
    get attrs() {
      return attrs;
    },
    get dragging() {
      return phase.current !== "idle";
    },
  };
}

/** The element `overlayPreview` moves, and what it shows. */
export function useDragOverlay<Op extends Operation>(dnd: Dnd<Op>): DragOverlayState<Op> {
  const source = fromStore(dnd.state, (state) => (state.phase === "idle" ? null : state.source));
  const operation = fromStore(dnd.state, (state) => (state.phase === "dragging" ? state.operation : null));
  return {
    attach: (el) => dnd.overlay(el),
    get source() {
      return source.current;
    },
    get operation() {
      return operation.current;
    },
  };
}
