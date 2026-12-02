// The composition surface for `Item`: a root that publishes the instance and one
// component per part the primitive describes. A host that wants the kit's whole
// element uses `Item` from its wrapper; this file is for the host that places
// the pieces itself.
//
// The swipe parts exist only while the row has an action list, and the behaviour
// binds through the wrapper's own ref seam; a composed row is static markup with
// the same attributes, which is what the view-based composition surface offered
// as well.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { itemPrimitive } from "@bevelo/core/primitives/item";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type ItemRootPartProps = HeadlessRootPropsOf<typeof itemPrimitive>;

const parts = createParts(itemPrimitive, {
  leading: {},
  content: {},
  title: {},
  description: {},
  trailing: {},
  meta: {},
  "swipe-row": {},
  "swipe-actions": {},
  "swipe-content": {},
});

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export const ItemRootPart = Object.assign(parts.Root, { displayName: "ItemRootPart" });

/** The `leading` part. */
export const ItemLeadingPart = parts.Leading;

/** The `content` part: the region the title and description live in. */
export const ItemContentPart = parts.Content;

/** The `title` part. */
export const ItemTitlePart = parts.Title;

/** The `description` part. */
export const ItemDescriptionPart = parts.Description;

/** The `trailing` part. */
export const ItemTrailingPart = parts.Trailing;

/** The `meta` part. */
export const ItemMetaPart = parts.Meta;

/** The `swipe-row` part. */
export const ItemSwipeRowPart = parts.SwipeRow;

/** The `swipe-actions` part; give it `scope="start"` or `scope="end"`. */
export const ItemSwipeActionsPart = parts.SwipeActions;

/** The `swipe-content` part: the frame that slides over the trays. */
export const ItemSwipeContentPart = parts.SwipeContent;
