// The composition surface for `Tabs` on Vue: `TabsRootPart` creates the
// primitive instance and provides it; each part renders the primitive's own
// attributes and listeners on the host's element through `renderPart`. A tab,
// panel or icon names its item by `index`, the address the primitive's
// `part()` takes.
//
// Hand-written: it carries no `@generated` marker, so scripts/generate-parts.mjs
// leaves it alone.
//
// @experimental

import { tabsPrimitive } from "@bevelo/core/primitives/tabs";
import { createVuePart, createVuePartsRoot } from "./parts";

/**
 * The composition root: it creates the instance and renders the root part's
 * element with the host's attrs and slot children inside it. Pass
 * `indicator: true` to publish the measured indicator part.
 */
export const TabsRootPart = createVuePartsRoot(tabsPrimitive);

/** The `list` part: the tablist, with the orientation and the accessible name. */
export const TabsListPart = createVuePart(tabsPrimitive, "list");

/** The `tab` part; address one with `index`. */
export const TabsTabPart = createVuePart(tabsPrimitive, "tab");

/** The `icon` part inside a tab; address one with `index`. */
export const TabsIconPart = createVuePart(tabsPrimitive, "icon");

/** The `panel` part; address one with `index`. */
export const TabsPanelPart = createVuePart(tabsPrimitive, "panel");

/** The measured active-tab indicator, present when the root has `indicator`. */
export const TabsIndicatorPart = createVuePart(tabsPrimitive, "indicator");
