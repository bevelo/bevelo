// The composition surface for `Dialog`: a root that publishes the headless
// instance and one component per part the primitive describes.
//
// A host that wants the kit's whole element uses `Dialog` from its wrapper; this
// file is for the host that places the pieces itself. `Root` creates the
// instance and renders the panel (portalled into the layer root) with the host's
// children inside it; `Title` and `Description` borrow the primitive's own
// attributes and listeners for that name onto the host's element.
//
// The view-based surface handed the same contract through `presentIn` and a live
// element lookup; this one reads the primitive's slot directly, so a part has
// the component's attributes before any DOM exists (a server render included).
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { createContext, createElement, useContext } from "react";
import type { ReactNode } from "react";
import type { PrimitiveOptions } from "@bevelo/core";
import { dialogPrimitive } from "@bevelo/core/primitives/dialog";
import type { PrimitiveDialogPartState } from "@bevelo/core/primitives/dialog";
import { DialogSurfaceView, dialogSurfaceOptionsFromRecord } from "./dialog-view";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessRootPropsOf } from "./headless";
import { renderElement } from "./primitive";
import type { RenderProp } from "./primitive";

/** Props for the composition root: the whole component's props, plus children. */
export type DialogRootPartProps = HeadlessRootPropsOf<typeof dialogPrimitive>;

const DialogContext = createContext<HeadlessHandle<PrimitiveOptions, unknown, unknown> | null>(
  null,
);

const optionNames = new Set<string>(dialogPrimitive.optionNames);

function rootHandle(name: string): HeadlessHandle<PrimitiveOptions, unknown, unknown> {
  const handle = useContext(DialogContext);
  if (handle === null) {
    throw new Error(`<${name}> must be rendered inside <DialogRootPart>.`);
  }
  return handle;
}

/**
 * The composition root: it creates the instance and renders the panel the
 * primitive describes, with the host's children inside it.
 *
 * Rendering the root is what makes a composition surface usable: the panel
 * carries the role, the ids, the state hooks and the family's listeners, and a
 * host that wrote only parts would get them nowhere.
 */
export function DialogRootPart(props: DialogRootPartProps): ReactNode {
  const { children, render, handle: _handle, ...rest } = props as DialogRootPartProps & {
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
  const handle = usePrimitive(dialogPrimitive, options);
  const panel = createElement(DialogSurfaceView, {
    alert: false,
    handle: handle as never,
    options: dialogSurfaceOptionsFromRecord(options, false),
    children:
      typeof children === "function" ? children(handle.state as Record<string, unknown>) : children,
    element,
    render: render as never,
    composed: true,
  });
  return createElement(DialogContext.Provider, { value: handle }, panel);
}
DialogRootPart.displayName = "DialogRootPart";

/** The `title` part: a heading the host places, with the primitive's hooks. */
export function DialogTitlePart(props: Record<string, unknown>): ReactNode {
  const handle = rootHandle("DialogTitlePart");
  const { children, render, ...rest } = props as {
    children?: ReactNode;
    render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  };
  // A dialog leaves its heading to the host, so the primitive publishes no
  // `title` part; the host's own element is what renders (as it did before).
  const view = handle.instance.part("title");
  const content = children ?? (view?.state as { label?: string } | undefined)?.label;
  const part = usePart(handle, "title", { ...rest, children: content }, render as never);
  if (part !== null && part !== undefined) {
    return part;
  }
  const fallback = { ...rest, children: content } as Record<string, unknown>;
  return renderElement("div", fallback as never, render as never, handle.state as never);
}
DialogTitlePart.displayName = "DialogTitlePart";

/** The `description` part: the supporting paragraph, wired by the primitive. */
export function DialogDescriptionPart(props: Record<string, unknown>): ReactNode {
  const handle = rootHandle("DialogDescriptionPart");
  const { children, render, ...rest } = props as {
    children?: ReactNode;
    render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  };
  const view = handle.instance.part("description");
  const state = view?.state as PrimitiveDialogPartState & { text?: string } | undefined;
  const content = children ?? state?.text;
  const part = usePart(handle, "description", { ...rest, children: content }, render as never);
  if (part !== null && part !== undefined) {
    return part;
  }
  const fallback = { ...rest, children: content } as Record<string, unknown>;
  return renderElement("div", fallback as never, render as never, handle.state as never);
}
DialogDescriptionPart.displayName = "DialogDescriptionPart";
