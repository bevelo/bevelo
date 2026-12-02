// The composition surface for `Card` on Solid: `CardRoot` creates the instance
// and provides it; each part renders the element the primitive describes for its
// role.
//
// The primitive's own rows are not rendered for the host — a slot carries no
// content (plan W1-14) — so the parts are the host's to place inside `CardRoot`.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { cardPrimitive } from "@bevelo/core";
import { createParts } from "./headless";

const parts = createParts(cardPrimitive, {
  action: {},
  title: {},
  description: {},
  footer: {},
  content: {},
});

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export const CardRoot = parts.Root;

/** The `action` part: the header's trailing row. */
export const CardAction = parts.Action;

/** The `title` part: the heading the root is labelled by. */
export const CardTitle = parts.Title;

/** The `description` part: the second line under the heading. */
export const CardDescription = parts.Description;

/** The `footer` part: the card's own footer row. */
export const CardFooter = parts.Footer;

/** The `content` part: the body. */
export const CardContent = parts.Content;
