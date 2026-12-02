// The composition surface for `AlertDialog` on Solid: a root that publishes the
// headless instance and one component per part the primitive describes.
//
// `Root` creates the instance and provides it; `Actions`, `Cancel` and `Confirm`
// borrow the primitive's own attributes and listeners onto the host's element,
// so the row closes the dialog exactly as the component's own row does.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { Show, createContext, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { PrimitiveOptions } from "@bevelo/core";
import { alertDialogPrimitive } from "@bevelo/core/primitives/dialog";
import { DialogSurfaceView, dialogSurfaceOptionsFromRecord } from "./dialog-view";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, HeadlessRootPropsOf } from "./headless";
import { hostProps } from "./headless-props";

/** Props for the composition root: the whole component's props, plus children. */
export type AlertDialogRootPartProps = HeadlessRootPropsOf<typeof alertDialogPrimitive>;

const AlertDialogContext = createContext<
  HeadlessHandle<PrimitiveOptions, unknown, unknown>
>();

const optionNames = new Set<string>(alertDialogPrimitive.optionNames);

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
  const handle = useContext(AlertDialogContext);
  if (handle === undefined) {
    throw new Error(`<${name}> must be rendered inside <AlertDialogRootPart>.`);
  }
  return handle;
}

/**
 * The composition root: it creates the instance and provides it to the parts.
 *
 * Unlike the React surface, the Solid composition root does not render the
 * panel: the host writes the decision's parts where it wants them (the legacy
 * Solid surface's contract for a portalled root). A host that wants the kit's
 * whole element uses `AlertDialog` from the wrapper.
 */
export function AlertDialogRootPart(props: AlertDialogRootPartProps): JSX.Element {
  const handle = usePrimitive(
    alertDialogPrimitive,
    () => optionProps(props as Record<string, unknown>),
  );
  return (
    <AlertDialogContext.Provider value={handle}>
      <DialogSurfaceView
        alert={true}
        handle={handle as never}
        options={() => dialogSurfaceOptionsFromRecord(optionProps(props as Record<string, unknown>), true)}
        children={() => props.children as JSX.Element}
        host={() => hostProps(props as Record<string, unknown>, [...optionNames, "ref"])}
        render={props["render"] as never}
        composed={true}
      />
    </AlertDialogContext.Provider>
  );
}

/** One part whose content falls back to the primitive's own label. */
function labelledPart(name: string, partName: string, props: Record<string, unknown>): JSX.Element {
  const handle = rootHandle(name);
  const render = props["render"] as HeadlessPartRender<Record<string, unknown>> | undefined;
  const content = (): JSX.Element | string | undefined =>
    (props["children"] as JSX.Element | undefined) ??
    (handle.instance.part(partName)?.state as { label?: string } | undefined)?.label;
  const part = usePart(
    handle,
    partName,
    () => ({ ...hostProps(props, ["render"]), children: content() }),
    render,
  );
  const fallback = (): JSX.Element => (
    <Dynamic component="button" {...hostProps(props, ["render"])}>
      {content()}
    </Dynamic>
  );
  return (
    <Show when={handle.instance.part(partName)} fallback={fallback()}>
      {part}
    </Show>
  );
}

/** The `title` part: the decision's headline, which names the panel. */
export function AlertDialogTitlePart(props: Record<string, unknown>): JSX.Element {
  const handle = rootHandle("AlertDialogTitlePart");
  const render = props["render"] as HeadlessPartRender<Record<string, unknown>> | undefined;
  const part = usePart(
    handle,
    "title",
    () => ({ ...hostProps(props, ["render"]), children: props["children"] as JSX.Element }),
    render,
  );
  const fallback = (): JSX.Element => (
    <Dynamic component="h2" {...hostProps(props, ["render"])}>
      {props["children"] as JSX.Element}
    </Dynamic>
  );
  return (
    <Show when={handle.instance.part("title")} fallback={fallback()}>
      {part}
    </Show>
  );
}

/** The `description` part: the supporting paragraph, wired through aria-describedby. */
export function AlertDialogDescriptionPart(props: Record<string, unknown>): JSX.Element {
  const handle = rootHandle("AlertDialogDescriptionPart");
  const render = props["render"] as HeadlessPartRender<Record<string, unknown>> | undefined;
  const part = usePart(
    handle,
    "description",
    () => ({ ...hostProps(props, ["render"]), children: props["children"] as JSX.Element }),
    render,
  );
  const fallback = (): JSX.Element => (
    <Dynamic component="p" {...hostProps(props, ["render"])}>
      {props["children"] as JSX.Element}
    </Dynamic>
  );
  return (
    <Show when={handle.instance.part("description")} fallback={fallback()}>
      {part}
    </Show>
  );
}

/** The `actions` part: the decision's row. */
export function AlertDialogActionsPart(props: Record<string, unknown>): JSX.Element {
  const handle = rootHandle("AlertDialogActionsPart");
  const render = props["render"] as HeadlessPartRender<Record<string, unknown>> | undefined;
  const part = usePart(
    handle,
    "actions",
    () => ({ ...hostProps(props, ["render"]), children: props["children"] as JSX.Element }),
    render,
  );
  const fallback = (): JSX.Element => (
    <Dynamic component="div" {...hostProps(props, ["render"])}>
      {props["children"] as JSX.Element}
    </Dynamic>
  );
  return (
    <Show when={handle.instance.part("actions")} fallback={fallback()}>
      {part}
    </Show>
  );
}

/** The `cancel` part: the negative answer, which closes with close-press. */
export function AlertDialogCancelPart(props: Record<string, unknown>): JSX.Element {
  return labelledPart("AlertDialogCancelPart", "cancel", props);
}

/** The `confirm` part: the affirmative answer, which closes and reports. */
export function AlertDialogConfirmPart(props: Record<string, unknown>): JSX.Element {
  return labelledPart("AlertDialogConfirmPart", "confirm", props);
}
