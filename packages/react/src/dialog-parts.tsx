// The composition surface for `Dialog`: a root that publishes the headless
// instance and one component per part the primitive describes.
//
// A host that wants the kit's whole element uses `Dialog` from its wrapper; this
// file is for the host that places the pieces itself. `Root` creates the
// instance and renders the panel (portalled into the layer root) with the host's
// children inside it; `Title` and `Description` borrow the primitive's own
// attributes and listeners for that name onto the host's element.
//
// A part reads the primitive's slot directly, so it has the component's
// attributes before any DOM exists (a server render included).
//
// @experimental — may change in any minor release.

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type { PrimitiveOptions } from "@bevelo/core";
import { dialogPrimitive } from "@bevelo/core/primitives/dialog";
import { requireScope } from "./compound-helpers";
import { renderDialogPart, renderDialogRootPart } from "./dialog-view";
import type { HeadlessHandle, HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type DialogRootPartProps = HeadlessRootPropsOf<typeof dialogPrimitive>;

const DialogContext = createContext<HeadlessHandle<PrimitiveOptions, unknown, unknown> | null>(
  null,
);

const optionNames = new Set<string>(dialogPrimitive.optionNames);

/**
 * The composition root: it creates the instance and renders the panel the
 * primitive describes, with the host's children inside it.
 *
 * Rendering the root is what makes a composition surface usable: the panel
 * carries the role, the ids, the state hooks and the family's listeners, and a
 * host that wrote only parts would get them nowhere.
 */
export function DialogRootPart(props: DialogRootPartProps): ReactNode {
  return renderDialogRootPart(
    DialogContext,
    dialogPrimitive,
    optionNames,
    false,
    props as Record<string, unknown>,
  );
}
DialogRootPart.displayName = "DialogRootPart";

/** The `title` part: a heading the host places, with the primitive's hooks. */
export function DialogTitlePart(props: Record<string, unknown>): ReactNode {
  return renderDialogPart(
    requireScope(useContext(DialogContext), "DialogTitlePart", "DialogRootPart"),
    "title",
    "div",
    props,
    "label",
  );
}
DialogTitlePart.displayName = "DialogTitlePart";

/** The `description` part: the supporting paragraph, wired by the primitive. */
export function DialogDescriptionPart(props: Record<string, unknown>): ReactNode {
  return renderDialogPart(
    requireScope(useContext(DialogContext), "DialogDescriptionPart", "DialogRootPart"),
    "description",
    "div",
    props,
    "text",
  );
}
DialogDescriptionPart.displayName = "DialogDescriptionPart";
