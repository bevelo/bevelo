// The composition surface for `Card`: a root that publishes the instance and one
// component per part the primitive describes. A host that wants the kit's whole
// element uses `Card` from its wrapper; this file is for the host that places the
// pieces itself.
//
// A host composes: `<CardRootPart title="…"><CardHeader><CardTitlePart/></CardHeader>
// <CardContentPart/></CardRootPart>`. The primitive's own rows are not rendered for the
// host — SlotDefinition carries no content (plan W1-14) — so the parts are the
// host's to place, and a `title`/`description` prop placed on the root is an
// option that only names the surface.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { cardPrimitive } from "@bevelo/core";
import { createParts } from "./headless";
import type { HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type CardRootPartProps = HeadlessRootPropsOf<typeof cardPrimitive>;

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
export const CardRootPart = Object.assign(parts.Root, { displayName: "CardRootPart" });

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
