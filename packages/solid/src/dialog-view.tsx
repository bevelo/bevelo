/**
 * Shared markup for Dialog and AlertDialog.
 *
 * Internal: not exported from any public subpath.
 */
import { Show, createEffect, onCleanup } from "solid-js";
import type { JSX } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { Child, DialogInitialFocus, PrimitiveOptions } from "@bevelo/core";
import { alertDialogPrimitive, dialogPrimitive } from "@bevelo/core/primitives/dialog";
import type {
  PrimitiveDialogApi,
  PrimitiveDialogChangeDetails,
  PrimitiveDialogDismissAttemptDetails,
  PrimitiveDialogOptions,
  PrimitiveDialogPartState,
  PrimitiveDialogState,
} from "@bevelo/core/primitives/dialog";
import { descriptionNodes, hostProps } from "./headless-props";
import { descriptionChannel, isDescriptionShaped } from "./description-content";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";

export type DialogRenderState = PrimitiveDialogPartState;

export interface DialogHandle {
  readonly api: PrimitiveDialogApi;
  readonly element: HTMLElement | null;
}

export interface DialogSurfaceOptions {
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  modal: boolean;
  dismissible: boolean;
  initialFocus: DialogInitialFocus;
  label: string;
  id: string;
  description: string;
  onOpenChange?: ((open: boolean, details: PrimitiveDialogChangeDetails) => void) | undefined;
  onDismissAttempt?: ((details: PrimitiveDialogDismissAttemptDetails) => void) | undefined;
  confirmLabel?: string | undefined;
  cancelLabel?: string | undefined;
  onConfirm?: (() => void) | undefined;
  onCancel?: (() => void) | undefined;
}

export interface DialogSurfaceProps {
  readonly alert: boolean;
  readonly options: () => DialogSurfaceOptions;
  readonly children: () => JSX.Element | readonly Child[] | undefined;
  readonly host: () => Record<string, unknown>;
  readonly render?: HeadlessPartRender<DialogRenderState> | undefined;
  readonly ref?: ((handle: DialogHandle | null) => void) | undefined;
}

type DialogPrimitiveHandle = HeadlessHandle<
  PrimitiveDialogOptions,
  PrimitiveDialogState,
  PrimitiveDialogApi
>;

export interface DialogSurfaceViewProps extends DialogSurfaceProps {
  readonly handle: DialogPrimitiveHandle;
  readonly composed?: boolean | undefined;
}

export function dialogSurfaceOptionsFromRecord(
  source: Record<string, unknown>,
  alert: boolean,
): DialogSurfaceOptions {
  const initialFocus = source["initialFocus"];
  return {
    open: source["open"] as boolean | undefined,
    defaultOpen: source["defaultOpen"] as boolean | undefined,
    modal: source["modal"] !== false,
    dismissible: alert ? source["dismissible"] === true : source["dismissible"] !== false,
    initialFocus:
      initialFocus === "panel" || initialFocus === "none" ? initialFocus : "first",
    label: typeof source["label"] === "string" ? source["label"] : alert ? "Alert" : "Dialog",
    id: typeof source["id"] === "string" ? source["id"] : "",
    description: typeof source["description"] === "string" ? source["description"] : "",
    onOpenChange: source["onOpenChange"] as DialogSurfaceOptions["onOpenChange"],
    onDismissAttempt: source["onDismissAttempt"] as DialogSurfaceOptions["onDismissAttempt"],
    confirmLabel: source["confirmLabel"] as string | undefined,
    cancelLabel: source["cancelLabel"] as string | undefined,
    onConfirm: source["onConfirm"] as (() => void) | undefined,
    onCancel: source["onCancel"] as (() => void) | undefined,
  };
}

/** Picks the primitive's option props without evaluating JSX `children`. */
export function pickOptionProps(
  props: Record<string, unknown>,
  optionNames: ReadonlySet<string>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of optionNames) {
    if (key === "children" || !(key in props)) continue;
    out[key] = props[key];
  }
  return out;
}

/** Renders a dialog composition part with fallback element when the slot is absent. */
export function DialogFallbackPart(props: {
  readonly handle: HeadlessHandle<PrimitiveOptions, unknown, unknown>;
  readonly partName: string;
  readonly hostProps: Record<string, unknown>;
  readonly fallbackTag: string;
  readonly content: () => JSX.Element | string | undefined;
  readonly render?: HeadlessPartRender<Record<string, unknown>> | undefined;
}): JSX.Element {
  const part = usePart(
    props.handle,
    props.partName,
    () => ({ ...hostProps(props.hostProps, ["render"]), children: props.content() }),
    props.render,
  );
  const fallback = (): JSX.Element => (
    <Dynamic component={props.fallbackTag} {...hostProps(props.hostProps, ["render"])}>
      {props.content()}
    </Dynamic>
  );
  return (
    <Show when={props.handle.instance.part(props.partName)} fallback={fallback()}>
      {part}
    </Show>
  );
}

export function DialogSurface(props: DialogSurfaceProps): JSX.Element {
  const handle = usePrimitive(
    props.alert ? alertDialogPrimitive : dialogPrimitive,
    props.options,
  );
  return <DialogSurfaceView {...props} handle={handle} />;
}

export function DialogSurfaceView(props: DialogSurfaceViewProps): JSX.Element {
  const handle = props.handle;
  const api = handle.api;
  let panelNode: HTMLElement | null = null;

  createEffect(() => {
    handle.revision();
    if (panelNode !== null) {
      props.ref?.({ api, element: panelNode });
    }
  });

  onCleanup(() => {
    props.ref?.(null);
  });

  const hostChildren = (): JSX.Element | readonly Child[] | undefined => props.children();
  const descriptionList = (): readonly Child[] | undefined => {
    const children = hostChildren();
    return isDescriptionShaped(children) ? descriptionChannel(children) : undefined;
  };
  const contentChildren = (): JSX.Element | undefined =>
    descriptionList() === undefined ? (hostChildren() as JSX.Element | undefined) : undefined;
  const descriptionContent = (): JSX.Element =>
    descriptionNodes(descriptionList() ?? []);

  const content = usePart(handle, "content", () => ({ children: contentChildren() }));
  const panelBody = usePart(handle, "panel");
  const title = usePart(handle, "title", () => ({ children: props.options().label }));
  const description = usePart(handle, "description", () => ({
    children: props.options().description,
  }));
  const cancel = usePart(handle, "cancel", () => ({
    children: props.options().cancelLabel ?? "Cancel",
  }));
  const confirm = usePart(handle, "confirm", () => ({
    children: props.options().confirmLabel ?? "Confirm",
  }));
  const actions = usePart(handle, "actions", () => ({
    children: (
      <>
        {cancel}
        {confirm}
      </>
    ),
  }));
  const backdropNode = usePart(handle, "backdrop", () => ({}), undefined, { portal: true });

  const root = usePart(
    handle,
    "root",
    () => ({
      ...props.host(),
      ref: (node: HTMLElement | null) => {
        panelNode = node;
        if (node !== null) {
          props.ref?.({ api, element: node });
        }
      },
      children: (
        <>
          {content}
          {panelBody}
          {props.composed === true ? null : title}
          {props.composed === true ? null : description}
          {descriptionContent()}
          {props.composed === true ? null : <Show when={props.alert}>{actions}</Show>}
        </>
      ),
    }),
    props.render as HeadlessPartRender<Record<string, unknown>> | undefined,
    { portal: true },
  );

  return (
    <>
      {backdropNode}
      {root}
    </>
  );
}
