// The composition surface for `Card` on Solid: `CardRootPart` creates the instance
// and provides it; each part renders the element the primitive describes for its
// role.
//
// The primitive's own rows are not rendered for the host — a slot carries no
// content — so the parts are the host's to place inside `CardRootPart`.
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
export const CardRootPart = parts.Root;

/** The `action` part: the header's trailing row. */
export const CardActionPart = parts.Action;

/** The `title` part: the heading the root is labelled by. */
export const CardTitlePart = parts.Title;

/** The `description` part: the second line under the heading. */
export const CardDescriptionPart = parts.Description;

/** The `footer` part: the card's own footer row. */
export const CardFooterPart = parts.Footer;

/** The `content` part: the body. */
export const CardContentPart = parts.Content;
