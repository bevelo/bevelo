/**
 * @experimental — internal shared markup helper for Solid Dialog and AlertDialog.
 */
import { Show, createEffect, onCleanup } from "solid-js";
import type { JSX } from "solid-js";
import type { Child, DialogInitialFocus } from "@ui-kit/core";
import { alertDialogPrimitive, dialogPrimitive } from "@ui-kit/core/primitives/dialog";
import type {
  PrimitiveDialogApi,
  PrimitiveDialogChangeDetails,
  PrimitiveDialogDismissAttemptDetails,
  PrimitiveDialogOptions,
  PrimitiveDialogPartState,
  PrimitiveDialogState,
} from "@ui-kit/core/primitives/dialog";
import { descriptionNodes } from "./headless-props";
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

function isDescriptionShaped(value: unknown): boolean {
  if (value === null || value === undefined || typeof value === "boolean") {
    return true;
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
    return true;
  }
  if (Array.isArray(value)) {
    return value.every(isDescriptionShaped);
  }
  return typeof value === "object" && "tag" in (value as Record<string, unknown>);
}

function descriptionChannel(children: unknown): readonly Child[] | undefined {
  if (children === undefined || children === null || children === false) {
    return undefined;
  }
  if (!isDescriptionShaped(children)) {
    return undefined;
  }
  return Array.isArray(children) ? (children as readonly Child[]) : [children as Child];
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
