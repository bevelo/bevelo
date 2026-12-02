// The composition surface for `Sortable` on Vue: it delegates to the strict
// facade primitive, the same shape the React surface keeps. `SortableRootPart`
// creates the primitive instance and provides it; `SortableInstructionsPart`
// renders the a11y-instructions part.
//
// This file is hand-written rather than generated: sortable has no same-named
// primitive, so the generator cannot resolve one — the strict facade is the
// primitive this surface projects.
//
// @experimental — the composition surface follows the primitive; it becomes
// @stable when the primitive does.

import { sortableStrictPrimitive } from "@bevelo/core/primitives/sortable-strict";
import { createVuePart, createVuePartsRoot } from "./parts";

/**
 * The composition root: it creates the instance and renders the root part's
 * element with the host's attrs and slot children inside it.
 */
export const SortableRootPart = createVuePartsRoot(sortableStrictPrimitive);

/** The `instructions` part. */
export const SortableInstructionsPart = createVuePart(sortableStrictPrimitive, "instructions");
