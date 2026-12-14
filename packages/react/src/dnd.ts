// React hooks over the drag-and-drop coordinator. `useDnd` owns one `createDnd` per mount and
// hands back its handle; the zone, item and overlay hooks take that handle as an argument,
// so a drag spans whatever subtree the host passes it to, with no provider. Every hook
// pushes its latest options after each commit, so callbacks are never stale, and reads the
// drag through a selector, so a pointer move renders nothing.
//
// @experimental — may change in any minor release.

import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import type { RefCallback } from "react";
import { createDnd } from "@bevelo/dnd/dom";
import type { Dnd, DndItemOptions, DndOptions, DndPlugins, DndZone, OperationsOf, ZoneSpecBase, ZoneSpecOf } from "@bevelo/dnd/dom";
import { isDragged, placeholderOf, zoneFlags } from "@bevelo/dnd/state";
import type { DragState, Operation, Placeholder } from "@bevelo/dnd/state";
import { useEngine, useSelected } from "./engine";

export type { Dnd, DndOptions, DndPlugin, DndPlugins, ZoneSpec } from "@bevelo/dnd/dom";

/**
 * Creates the coordinator once and passes it the latest options after every commit. The
 * handle's identity never changes; pass it to {@link useDropZone}, {@link useDragItem} and
 * {@link useDragOverlay}. `options.plugins` add what one list does
 * not do (`boardZones()`, `treeZones(outline)`, `virtualZones()`, `selection()`, `operations()`,
 * `autoscroll()` from `@bevelo/dnd/dom`), and type the result and the zone specs.
 */
export function useDnd<const P extends DndPlugins = []>(
  options: DndOptions<OperationsOf<P>, P>,
): Dnd<OperationsOf<P>, ZoneSpecOf<P>> {
  const dnd = useEngine(() => createDnd<P>(options));
  useLayoutEffect(() => dnd.update(options));
  return dnd;
}

/** A slice of the drag state. The component renders when `equal` says the slice changed. */
export function useDragState<Op extends Operation, T>(
  dnd: Dnd<Op>,
  select: (state: DragState<Op>) => T,
  equal?: (a: T, b: T) => boolean,
): T {
  return useSelected(dnd.state, select, equal);
}

/** What {@link useDropZone} returns. */
export interface DropZone<Op extends Operation = Operation> {
  /** Put on the zone element: its box is the zone and its content holds the items. */
  readonly ref: RefCallback<HTMLElement>;
  /** The preview is over this zone. */
  readonly over: boolean;
  /** The operation a drop here would get; null when not over it or the policy refuses. */
  readonly operation: Op | null;
  /** The opened gap in this zone, in content coordinates; null when the gap is elsewhere. */
  readonly placeholder: Placeholder | null;
}

interface ZoneView {
  readonly over: boolean;
  readonly operation: Operation | null;
  readonly placeholder: Placeholder | null;
}

const OVER = 1;
const OPERATION = 2;
const PLACEHOLDER = 4;

const samePlaceholder = (a: Placeholder | null, b: Placeholder | null): boolean =>
  a === b || (a !== null && b !== null && a.index === b.index && a.depth === b.depth && a.start === b.start && a.size === b.size);

function zoneView(state: DragState, id: string): ZoneView {
  const { over, operation } = zoneFlags(state, id);
  const placeholder = placeholderOf(state);
  return { over, operation, placeholder: placeholder?.zoneId === id ? placeholder : null };
}

/**
 * Registers a drop zone while its element is mounted. `spec` reaches the zone after every
 * commit, so a changed `items` after a drop is the commit signal the drop animation waits for.
 * The component renders only when a field it has read changes, so a list that reads none of
 * `over`, `operation` and `placeholder` does not render while the gap moves.
 */
export function useDropZone<Op extends Operation, Spec extends ZoneSpecBase>(dnd: Dnd<Op, Spec>, spec: Spec): DropZone<Op> {
  const latest = useRef(spec);
  const zone = useRef<DndZone<Spec> | null>(null);
  const ref = useCallback<RefCallback<HTMLElement>>(
    (el) => {
      if (el === null) return;
      const created = dnd.zone(latest.current);
      created.attach(el);
      zone.current = created;
      return () => {
        created.dispose();
        if (zone.current === created) zone.current = null;
      };
    },
    [dnd],
  );
  useLayoutEffect(() => {
    latest.current = spec;
    zone.current?.update(spec);
  });
  const { id } = spec;
  const read = useRef(0);
  const same = useCallback((a: ZoneView, b: ZoneView): boolean => {
    const fields = read.current;
    return (
      ((fields & OVER) === 0 || a.over === b.over) &&
      ((fields & OPERATION) === 0 || a.operation === b.operation) &&
      ((fields & PLACEHOLDER) === 0 || samePlaceholder(a.placeholder, b.placeholder))
    );
  }, []);
  const view = useSelected(dnd.state, (state) => zoneView(state, id), same);
  return useMemo(() => {
    // A field read for the first time may have changed while nothing tracked it, so every read
    // comes from the store; `view` only decides when the component renders and when the
    // returned object changes identity.
    let cachedState: DragState | undefined;
    let cachedView: ZoneView | undefined;
    const field = <K extends keyof ZoneView>(bit: number, key: K): ZoneView[K] => {
      read.current |= bit;
      const state = dnd.state.get();
      if (state !== cachedState || cachedView === undefined) {
        cachedState = state;
        cachedView = zoneView(state, id);
      }
      return cachedView[key];
    };
    return Object.defineProperties({ ref } as DropZone<Op>, {
      over: { enumerable: true, get: () => field(OVER, "over") },
      operation: { enumerable: true, get: () => field(OPERATION, "operation") },
      placeholder: { enumerable: true, get: () => field(PLACEHOLDER, "placeholder") },
    });
  }, [ref, view, dnd, id]);
}

/** The attributes a drag handle needs; spread them on the handle, or on the item without one. */
export interface DragHandleAttributes {
  readonly role: "button";
  readonly tabIndex: 0;
  readonly "aria-roledescription": "draggable";
  readonly "aria-describedby": string;
  readonly "aria-pressed": boolean;
  readonly "aria-disabled"?: true;
}

/** What {@link useDragItem} returns. */
export interface DragItem {
  /** Put on the item element. It is the handle too, unless `handleRef` is attached. */
  readonly ref: RefCallback<HTMLElement>;
  /** Put on a grip to make it the only element that starts drags of this item. */
  readonly handleRef: RefCallback<HTMLElement>;
  readonly attrs: DragHandleAttributes;
  /** The item travels with a drag, until it settles. */
  readonly dragging: boolean;
}

const RESTING = 0;
const SETTLING = 1;
const LIFTED = 2;

/** Registers an item while its element is mounted. Renders only when this item's flags change. */
export function useDragItem<Op extends Operation>(dnd: Dnd<Op>, key: string, options?: DndItemOptions): DragItem {
  const disabled = options?.disabled === true;
  const entityType = options?.entity?.type;
  const entityScope = options?.entity?.scope;
  const ref = useCallback<RefCallback<HTMLElement>>(
    (el) =>
      el === null
        ? undefined
        : dnd.item(key, el, {
            disabled,
            ...(entityType === undefined ? {} : { entity: { type: entityType, ...(entityScope === undefined ? {} : { scope: entityScope }) } }),
          }),
    [dnd, key, disabled, entityType, entityScope],
  );
  const handleRef = useCallback<RefCallback<HTMLElement>>((el) => (el === null ? undefined : dnd.handle(key, el)), [dnd, key]);
  const flag = useSelected(dnd.state, (state) => (!isDragged(state, key) ? RESTING : state.phase === "dragging" ? LIFTED : SETTLING));
  const { instructionsId } = dnd;
  return useMemo(() => {
    const attrs: DragHandleAttributes = {
      role: "button",
      tabIndex: 0,
      "aria-roledescription": "draggable",
      "aria-describedby": instructionsId,
      "aria-pressed": flag === LIFTED,
      ...(disabled ? { "aria-disabled": true } : {}),
    };
    return { ref, handleRef, attrs, dragging: flag !== RESTING };
  }, [ref, handleRef, instructionsId, flag, disabled]);
}

/** What {@link useDragOverlay} returns. */
export interface DragOverlay<Op extends Operation = Operation> {
  /** Put on the element `overlayPreview` moves. */
  readonly ref: RefCallback<HTMLElement>;
  /** The running drag's source, until it settles; render the overlay's content from it. */
  readonly source: Exclude<DragState<Op>, { readonly phase: "idle" }>["source"] | null;
  /** The operation the drop would get now. */
  readonly operation: Op | null;
}

/** Registers the overlay element `overlayPreview` moves, and reads what it should show. */
export function useDragOverlay<Op extends Operation>(dnd: Dnd<Op>): DragOverlay<Op> {
  const ref = useCallback<RefCallback<HTMLElement>>((el) => (el === null ? undefined : dnd.overlay(el)), [dnd]);
  const source = useSelected(dnd.state, (state) => (state.phase === "idle" ? null : state.source));
  const operation = useSelected(dnd.state, (state) => (state.phase === "dragging" ? state.operation : null));
  return useMemo(() => ({ ref, source, operation }), [ref, source, operation]);
}
