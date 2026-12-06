// The composition surface for `AlertDialog`: a root that publishes the headless
// instance and one component per part the primitive describes.
//
// A host that wants the kit's whole element uses `AlertDialog` from its wrapper;
// this file is for the host that places the decision's pieces itself. `Root`
// creates the instance and renders the panel (portalled into the layer root);
// `Actions`, `Cancel` and `Confirm` borrow the primitive's own attributes and
// listeners onto the host's element, so the row closes the dialog exactly as the
// component's own row does.
//
// @experimental — may change in any minor release.

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type { PrimitiveOptions } from "@bevelo/core";
import { alertDialogPrimitive } from "@bevelo/core/primitives/dialog";
import { requireScope } from "./compound-helpers";
import { renderDialogPart, renderDialogRootPart } from "./dialog-view";
import type { HeadlessHandle, HeadlessRootPropsOf } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export type AlertDialogRootPartProps = HeadlessRootPropsOf<typeof alertDialogPrimitive>;

const AlertDialogContext = createContext<
  HeadlessHandle<PrimitiveOptions, unknown, unknown> | null
>(null);

const optionNames = new Set<string>(alertDialogPrimitive.optionNames);

function partHandle(part: string): HeadlessHandle<PrimitiveOptions, unknown, unknown> {
  return requireScope(useContext(AlertDialogContext), part, "AlertDialogRootPart");
}

/**
 * The composition root: it creates the instance and renders the panel the
 * primitive describes, with the host's children inside it.
 */
export function AlertDialogRootPart(props: AlertDialogRootPartProps): ReactNode {
  return renderDialogRootPart(
    AlertDialogContext,
    alertDialogPrimitive,
    optionNames,
    true,
    props as Record<string, unknown>,
  );
}
AlertDialogRootPart.displayName = "AlertDialogRootPart";

/** The `title` part: the decision's headline, which names the panel. */
export function AlertDialogTitlePart(props: Record<string, unknown>): ReactNode {
  return renderDialogPart(partHandle("AlertDialogTitlePart"), "title", "h2", props);
}
AlertDialogTitlePart.displayName = "AlertDialogTitlePart";

/** The `description` part: the supporting paragraph, wired through aria-describedby. */
export function AlertDialogDescriptionPart(props: Record<string, unknown>): ReactNode {
  return renderDialogPart(partHandle("AlertDialogDescriptionPart"), "description", "p", props);
}
AlertDialogDescriptionPart.displayName = "AlertDialogDescriptionPart";

/** The `actions` part: the decision's row. */
export function AlertDialogActionsPart(props: Record<string, unknown>): ReactNode {
  return renderDialogPart(partHandle("AlertDialogActionsPart"), "actions", "div", props);
}
AlertDialogActionsPart.displayName = "AlertDialogActionsPart";

/** The `cancel` part: the negative answer, which closes with close-press. */
export function AlertDialogCancelPart(props: Record<string, unknown>): ReactNode {
  return renderDialogPart(partHandle("AlertDialogCancelPart"), "cancel", "button", props, "label");
}
AlertDialogCancelPart.displayName = "AlertDialogCancelPart";

/** The `confirm` part: the affirmative answer, which closes and reports. */
export function AlertDialogConfirmPart(props: Record<string, unknown>): ReactNode {
  return renderDialogPart(partHandle("AlertDialogConfirmPart"), "confirm", "button", props, "label");
}
AlertDialogConfirmPart.displayName = "AlertDialogConfirmPart";
