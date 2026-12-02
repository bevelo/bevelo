// The composition surface for `Dialog` on Solid: a root that publishes the
// headless instance and one component per part the primitive describes.
//
// `Root` creates the instance and provides it; `Title` and `Description` borrow
// the primitive's own attributes and listeners for that name onto the host's
// element.
// The part reads the primitive's slot directly, so it has the component's
// attributes before any DOM exists.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { Show, createContext, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { PrimitiveOptions } from "@bevelo/core";
import { dialogPrimitive } from "@bevelo/core/primitives/dialog";
import { DialogSurfaceView, dialogSurfaceOptionsFromRecord } from "./dialog-view";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, HeadlessRootPropsOf } from "./headless";
import { hostProps } from "./headless-props";

/** Props for the composition root: the whole component's props, plus children. */
export type DialogRootPartProps = HeadlessRootPropsOf<typeof dialogPrimitive>;

const DialogContext = createContext<HeadlessHandle<PrimitiveOptions, unknown, unknown>>();

const optionNames = new Set<string>(dialogPrimitive.optionNames);

/** The option half of the host's props, read reactively. */
function optionProps(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of optionNames) {
    // `children` is the host's markup, never an option: reading it here would
    // create the host's parts before the provider below exists.
    if (key === "children" || !(key in props)) {
      continue;
    }
    out[key] = props[key];
  }
  return out;
}

function rootHandle(name: string): HeadlessHandle<PrimitiveOptions, unknown, unknown> {
  const handle = useContext(DialogContext);
  if (handle === undefined) {
    throw new Error(`<${name}> must be rendered inside <DialogRootPart>.`);
  }
  return handle;
}

/**
 * The composition root: it creates the instance and provides it to the parts.
 *
 * Unlike the React surface, the Solid composition root does not render the
 * panel: its host writes the parts where it wants them, and a portalled root
 * has no element to project. A host that wants the kit's whole element uses
 * `Dialog` from the wrapper.

 */
export function DialogRootPart(props: DialogRootPartProps): JSX.Element {
  const handle = usePrimitive(dialogPrimitive, () => optionProps(props as Record<string, unknown>));
  return (
    <DialogContext.Provider value={handle}>
      <DialogSurfaceView
        alert={false}
        handle={handle as never}
        options={() => dialogSurfaceOptionsFromRecord(optionProps(props as Record<string, unknown>), false)}
        children={() => props.children as JSX.Element}
        host={() => hostProps(props as Record<string, unknown>, [...optionNames, "ref"])}
        render={props["render"] as never}
        composed={true}
      />
    </DialogContext.Provider>
  );
}

function titleContent(
  handle: HeadlessHandle<PrimitiveOptions, unknown, unknown>,
  children: JSX.Element | undefined,
): JSX.Element | string | undefined {
  if (children !== undefined) {
    return children;
  }
  return (handle.instance.part("title")?.state as { label?: string } | undefined)?.label;
}

/** The `title` part: a heading the host places, with the primitive's hooks. */
export function DialogTitlePart(props: Record<string, unknown>): JSX.Element {
  const handle = rootHandle("DialogTitlePart");
  const render = props["render"] as HeadlessPartRender<Record<string, unknown>> | undefined;
  const content = (): JSX.Element | string | undefined =>
    titleContent(handle, props["children"] as JSX.Element | undefined);
  // A dialog leaves its heading to the host, so the primitive publishes no
  // `title` part; the host's own element is what renders (as it did before).
  const part = usePart(
    handle,
    "title",
    () => ({ ...hostProps(props, ["render"]), children: content() }),
    render,
  );
  const fallback = (): JSX.Element => (
    <Dynamic component="div" {...hostProps(props, ["render"])}>
      {content()}
    </Dynamic>
  );
  return (
    <Show when={handle.instance.part("title")} fallback={fallback()}>
      {part}
    </Show>
  );
}

/** The `description` part: the supporting paragraph, wired by the primitive. */
export function DialogDescriptionPart(props: Record<string, unknown>): JSX.Element {
  const handle = rootHandle("DialogDescriptionPart");
  const render = props["render"] as HeadlessPartRender<Record<string, unknown>> | undefined;
  const content = (): JSX.Element | string | undefined => {
    const given = props["children"] as JSX.Element | undefined;
    if (given !== undefined) {
      return given;
    }
    return (handle.instance.part("description")?.state as { text?: string } | undefined)?.text;
  };
  const part = usePart(
    handle,
    "description",
    () => ({ ...hostProps(props, ["render"]), children: content() }),
    render,
  );
  const fallback = (): JSX.Element => (
    <Dynamic component="div" {...hostProps(props, ["render"])}>
      {content()}
    </Dynamic>
  );
  return (
    <Show when={handle.instance.part("description")} fallback={fallback()}>
      {part}
    </Show>
  );
}
