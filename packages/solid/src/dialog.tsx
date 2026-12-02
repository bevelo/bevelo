/**
 * @stable
 */
import type { JSX } from "solid-js";
import type { Child, DialogInitialFocus } from "@bevelo/core";
import type {
  PrimitiveDialogChangeDetails,
  PrimitiveDialogDismissAttemptDetails,
} from "@bevelo/core/primitives/dialog";
import { DialogSurface } from "./dialog-view";
import type { DialogHandle, DialogRenderState } from "./dialog-view";
import type { HeadlessPartRender } from "./headless";
import { hostProps } from "./headless-props";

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
  children?: JSX.Element | readonly Child[] | undefined;
  render?: HeadlessPartRender<DialogRenderState> | undefined;
  class?: string | undefined;
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  ref?: ((handle: DialogHandle | null) => void) | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

/**
 * A dialog: one modal panel over the page, with its backdrop, focus trap,
 * dismissal policy, and open graph handled by Core's `dialogPrimitive`.
 */
export function Dialog(props: DialogProps): JSX.Element {
  return (
    <DialogSurface
      alert={false}
      options={() => ({
        open: props.open,
        defaultOpen: props.defaultOpen,
        modal: props.modal ?? true,
        dismissible: props.dismissible ?? true,
        initialFocus: props.initialFocus ?? "first",
        label: props.label ?? "Dialog",
        id: props.id ?? "",
        description: props.description ?? "",
        onOpenChange: props.onOpenChange,
        onDismissAttempt: props.onDismissAttempt,
      })}
      children={() => props.children}
      host={() => hostProps(props as unknown as Record<string, unknown>, OWNED)}
      render={props.render}
      ref={props.ref}
    />
  );
}

Object.defineProperty(Dialog, "name", { value: "dialog", configurable: true });

export { DialogRootPart, DialogTitlePart, DialogDescriptionPart } from "./dialog-parts";
export type { DialogRootPartProps } from "./dialog-parts";
