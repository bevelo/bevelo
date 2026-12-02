// The composition surface for `Item` on Solid: `ItemRoot` creates the instance
// and provides it; each part borrows the instance's attributes onto the host's
// element through `createParts`.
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
export type ItemRootProps = HeadlessRootPropsOf<typeof itemPrimitive>;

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
export const ItemRoot = parts.Root;

/** The `leading` part. */
export const ItemLeading = parts.Leading;

/** The `content` part: the region the title and description live in. */
export const ItemContent = parts.Content;

/** The `title` part. */
export const ItemTitle = parts.Title;

/** The `description` part. */
export const ItemDescription = parts.Description;

/** The `trailing` part. */
export const ItemTrailing = parts.Trailing;

/** The `meta` part. */
export const ItemMeta = parts.Meta;

/** The `swipe-row` part. */
export const ItemSwipeRow = parts.SwipeRow;

/** The `swipe-actions` part; give it `scope="start"` or `scope="end"`. */
export const ItemSwipeActions = parts.SwipeActions;

/** The `swipe-content` part: the frame that slides over the trays. */
export const ItemSwipeContent = parts.SwipeContent;
