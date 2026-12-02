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
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { createContext, createElement, useContext } from "react";
import type { ReactNode } from "react";
import type { PrimitiveOptions } from "@bevelo/core";
import { alertDialogPrimitive } from "@bevelo/core/primitives/dialog";
import { DialogSurfaceView, dialogSurfaceOptionsFromRecord } from "./dialog-view";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessRootPropsOf } from "./headless";
import { renderElement } from "./primitive";
import type { RenderProp } from "./primitive";

/** Props for the composition root: the whole component's props, plus children. */
export type AlertDialogRootProps = HeadlessRootPropsOf<typeof alertDialogPrimitive>;

const AlertDialogContext = createContext<
  HeadlessHandle<PrimitiveOptions, unknown, unknown> | null
>(null);

const optionNames = new Set<string>(alertDialogPrimitive.optionNames);

function rootHandle(name: string): HeadlessHandle<PrimitiveOptions, unknown, unknown> {
  const handle = useContext(AlertDialogContext);
  if (handle === null) {
    throw new Error(`<${name}> must be rendered inside <AlertDialogRoot>.`);
  }
  return handle;
}

/**
 * The composition root: it creates the instance and renders the panel the
 * primitive describes, with the host's children inside it.
 */
export function AlertDialogRoot(props: AlertDialogRootProps): ReactNode {
  const { children, render, handle: _handle, ...rest } = props as AlertDialogRootProps & {
    render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
    handle?: unknown;
  };
  const options: Record<string, unknown> = {};
  const element: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rest)) {
    if (optionNames.has(key)) {
      options[key] = value;
    } else {
      element[key] = value;
    }
  }
  const handle = usePrimitive(alertDialogPrimitive, options);
  const panel = createElement(DialogSurfaceView, {
    alert: true,
    handle: handle as never,
    options: dialogSurfaceOptionsFromRecord(options, true),
    children:
      typeof children === "function" ? children(handle.state as Record<string, unknown>) : children,
    element,
    render: render as never,
    composed: true,
  });
  return createElement(AlertDialogContext.Provider, { value: handle }, panel);
}
AlertDialogRoot.displayName = "AlertDialogRoot";

/** One part whose content falls back to the primitive's own label. */
function labelledPart(
  name: string,
  props: Record<string, unknown>,
): ReactNode {
  const handle = rootHandle(name === "cancel" ? "AlertDialogCancel" : "AlertDialogConfirm");
  const { children, render, ...rest } = props as {
    children?: ReactNode;
    render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  };
  const view = handle.instance.part(name);
  const content = children ?? (view?.state as { label?: string } | undefined)?.label;
  const part = usePart(handle, name, { ...rest, children: content }, render as never);
  if (part !== null && part !== undefined) {
    return part;
  }
  const fallback = { ...rest, children: content } as Record<string, unknown>;
  return renderElement("button", fallback as never, render as never, handle.state as never);
}

/** The `title` part: the decision's headline, which names the panel. */
export function AlertDialogTitle(props: Record<string, unknown>): ReactNode {
  const handle = rootHandle("AlertDialogTitle");
  const { children, render, ...rest } = props as {
    children?: ReactNode;
    render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  };
  const part = usePart(handle, "title", { ...rest, children }, render as never);
  if (part !== null && part !== undefined) {
    return part;
  }
  const fallback = { ...rest, children } as Record<string, unknown>;
  return renderElement("h2", fallback as never, render as never, handle.state as never);
}
AlertDialogTitle.displayName = "AlertDialogTitle";

/** The `description` part: the supporting paragraph, wired through aria-describedby. */
export function AlertDialogDescription(props: Record<string, unknown>): ReactNode {
  const handle = rootHandle("AlertDialogDescription");
  const { children, render, ...rest } = props as {
    children?: ReactNode;
    render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  };
  const part = usePart(handle, "description", { ...rest, children }, render as never);
  if (part !== null && part !== undefined) {
    return part;
  }
  const fallback = { ...rest, children } as Record<string, unknown>;
  return renderElement("p", fallback as never, render as never, handle.state as never);
}
AlertDialogDescription.displayName = "AlertDialogDescription";

/** The `actions` part: the decision's row. */
export function AlertDialogActions(props: Record<string, unknown>): ReactNode {
  const handle = rootHandle("AlertDialogActions");
  const { children, render, ...rest } = props as {
    children?: ReactNode;
    render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  };
  const part = usePart(handle, "actions", { ...rest, children }, render as never);
  if (part !== null && part !== undefined) {
    return part;
  }
  const fallback = { ...rest, children } as Record<string, unknown>;
  return renderElement("div", fallback as never, render as never, handle.state as never);
}
AlertDialogActions.displayName = "AlertDialogActions";

/** The `cancel` part: the negative answer, which closes with close-press. */
export function AlertDialogCancel(props: Record<string, unknown>): ReactNode {
  return labelledPart("cancel", props);
}
AlertDialogCancel.displayName = "AlertDialogCancel";

/** The `confirm` part: the affirmative answer, which closes and reports. */
export function AlertDialogConfirm(props: Record<string, unknown>): ReactNode {
  return labelledPart("confirm", props);
}
AlertDialogConfirm.displayName = "AlertDialogConfirm";
