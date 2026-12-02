/**
 * @stable
 */
import type { JSX } from "solid-js";
import type { Child, DialogInitialFocus } from "@bevelo/core";
import { dialogPrimitive } from "@bevelo/core/primitives/dialog";
import type {
  PrimitiveDialogChangeDetails,
  PrimitiveDialogDismissAttemptDetails,
  PrimitiveDialogReason,
} from "@bevelo/core/primitives/dialog";
import { DialogSurfaceView } from "./dialog-view";
import type { DialogHandle, DialogRenderState, DialogSurfaceOptions } from "./dialog-view";
import { usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";
import { hostProps } from "./headless-props";
import { createOverlayController, overlayContent, useOverlay } from "./overlay-controller";
import type { OverlayChildren, OverlayController } from "./overlay-controller";

const OWNED = [
  "open",
  "defaultOpen",
  "modal",
  "dismissible",
  "initialFocus",
  "label",
  "id",
  "description",
  "onOpenChange",
  "controller",
  "ref",
] as const;

export interface DialogProps {
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  modal?: boolean | undefined;
  dismissible?: boolean | undefined;
  initialFocus?: DialogInitialFocus | undefined;
  label?: string | undefined;
  id?: string | undefined;
  description?: string | undefined;
  onOpenChange?: ((open: boolean, details: PrimitiveDialogChangeDetails) => void) | undefined;
  onDismissAttempt?: ((details: PrimitiveDialogDismissAttemptDetails) => void) | undefined;
  /** The panel's content, a description list, or a function of `{ payload, close }`. */
  children?: OverlayChildren<readonly Child[]> | undefined;
  /** Opens the dialog from anywhere, with a payload; `open()` resolves with the value it closed with. */
  controller?: OverlayController<any, any> | undefined;
  render?: HeadlessPartRender<DialogRenderState> | undefined;
  class?: string | undefined;
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  ref?: ((handle: DialogHandle | null) => void) | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

/** A controller for `Dialog`'s `controller` prop and its `overlayTrigger` triggers. */
export const createDialogController = createOverlayController;

/**
 * A dialog: one modal panel over the page, with its backdrop, focus trap,
 * dismissal policy, and open graph handled by Core's `dialogPrimitive`.
 */
export function Dialog(props: DialogProps): JSX.Element {
  let api: { isOpen(): boolean; open(reason?: PrimitiveDialogReason): void; close(reason?: PrimitiveDialogReason): boolean } | undefined;
  const overlay = useOverlay(props.controller, {
    isOpen: () => api?.isOpen() ?? false,
    request: (open, reason) => {
      if (open) api?.open(reason as PrimitiveDialogReason);
      else api?.close(reason as PrimitiveDialogReason);
    },
  });
  const options = (): DialogSurfaceOptions => ({
    open: props.open,
    defaultOpen: props.defaultOpen,
    modal: props.modal ?? true,
    dismissible: props.dismissible ?? true,
    initialFocus: props.initialFocus ?? "first",
    label: props.label ?? "Dialog",
    id: props.id ?? "",
    description: props.description ?? "",
    onOpenChange: (open, details) => {
      props.onOpenChange?.(open, details);
      if (!details.canceled) overlay.connection.report(open, details.reason);
    },
    onDismissAttempt: props.onDismissAttempt,
  });
  const handle = usePrimitive(dialogPrimitive, options);
  api = handle.api;
  overlay.connection.attach();
  return (
    <DialogSurfaceView
      alert={false}
      handle={handle}
      options={options}
      children={() => overlayContent(props.children, overlay.scope()) as JSX.Element | readonly Child[] | undefined}
      host={() => hostProps(props as unknown as Record<string, unknown>, OWNED)}
      render={props.render}
      ref={props.ref}
    />
  );
}

Object.defineProperty(Dialog, "name", { value: "dialog", configurable: true });

export { DialogRootPart, DialogTitlePart, DialogDescriptionPart } from "./dialog-parts";
export type { DialogRootPartProps } from "./dialog-parts";
