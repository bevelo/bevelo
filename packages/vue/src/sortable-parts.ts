// The composition surface for `Sortable` on Vue: it delegates to the strict
// facade primitive, the same shape the React surface keeps. `SortableRootPart`
// creates the primitive instance and provides it; `SortableInstructionsPart`,
// `SortableAnnouncerPart`, `SortableItemPart` and `SortableHandlePart` render
// the parts where the host places them. Item and handle take the row's stable
// `itemId`; every part takes `tag` to choose its element.
//
// This file is hand-written rather than generated: sortable has no same-named
// primitive, so the generator cannot resolve one — the strict facade is the
// primitive this surface projects.
//
// @experimental — may change in any minor release.

import { sortableStrictPrimitive } from "@bevelo/core/primitives/sortable-strict";
import { createVuePart, createVuePartsRoot } from "./parts";

/**
 * The composition root: it creates the instance and renders the root part's
 * element with the host's attrs and slot children inside it.
 */
export const SortableRootPart = createVuePartsRoot(sortableStrictPrimitive);

/** The `instructions` part: the keyboard instructions text unless the host passes its own. */
export const SortableInstructionsPart = createVuePart(sortableStrictPrimitive, "instructions", {
  fallback: (state) => (typeof state["text"] === "string" ? state["text"] : ""),
});

/** The live region; the root's binding writes each announcement into it. */
export const SortableAnnouncerPart = createVuePart(sortableStrictPrimitive, "announcer");

/** One row, identified by `itemId` in `items`. */
export const SortableItemPart = createVuePart(sortableStrictPrimitive, "item");

/** A row's drag handle, identified by the row's `itemId`; with `handleOnly` only it starts a pointer drag. */
export const SortableHandlePart = createVuePart(sortableStrictPrimitive, "handle");
