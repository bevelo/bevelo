// The element layer under the compound `Dialog` in ./dialog.
//
// Internal: not exported from any public subpath.
import type { CSSProperties, FormEvent, ReactNode, Ref } from "react";
import type { Child, DialogInitialFocus } from "@bevelo/core";
import type {
  PrimitiveDialogChangeDetails,
  PrimitiveDialogDismissAttemptDetails,
} from "@bevelo/core/primitives/dialog";
import { DialogSurface } from "./dialog-view";
import type { DialogRenderState } from "./dialog-view";
import type { PartElementProps, RenderProp } from "./primitive";

export type DialogProps = {
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  modal?: boolean | undefined;
  dismissible?: boolean | undefined;
  closeOnOutsidePress?: boolean | undefined;
  initialFocus?: DialogInitialFocus | undefined;
  /** The element that opens the dialog: focus returns to it when the opener is gone. */
  trigger?: (() => HTMLElement | null | undefined) | undefined;
  label?: string | undefined;
  id?: string | undefined;
  description?: string | undefined;
  onOpenChange?: ((open: boolean, details: PrimitiveDialogChangeDetails) => void) | undefined;
  onDismissAttempt?: ((details: PrimitiveDialogDismissAttemptDetails) => void) | undefined;
  children?: ReactNode | readonly Child[] | undefined;
  render?: RenderProp<PartElementProps<DialogRenderState>, DialogRenderState> | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  backdropClassName?: string | undefined;
  backdropStyle?: CSSProperties | undefined;
  backdropElement?: Record<string, unknown> | undefined;
  ref?: Ref<HTMLElement> | undefined;
  onSubmit?: ((event: FormEvent<HTMLElement>) => void) | undefined;
  /** Rendered last inside the panel, after every part of the content. */
  after?: ReactNode | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/**
 * A dialog: one modal panel over the page, with its backdrop, focus trap,
 * dismissal policy, and open graph handled by Core's `dialogPrimitive`.
 */
export function Dialog(props: DialogProps): ReactNode {
  const {
    open,
    defaultOpen,
    modal = true,
    dismissible = true,
    closeOnOutsidePress,
    initialFocus = "first",
    trigger,
    label = "Dialog",
    id = "",
    description = "",
    onOpenChange,
    onDismissAttempt,
    children,
    render,
    className,
    style,
    backdropClassName,
    backdropStyle,
    backdropElement,
    ref,
    after,
    ...element
  } = props;

  return (
    <DialogSurface
      alert={false}
      options={{
        open,
        defaultOpen,
        modal,
        dismissible,
        closeOnOutsidePress,
        initialFocus,
        trigger,
        label,
        id,
        description,
        onOpenChange,
        onDismissAttempt,
      }}
      children={children}
      element={element}
      className={className}
      style={style}
      backdropClassName={backdropClassName}
      backdropStyle={backdropStyle}
      backdropElement={backdropElement}
      render={render}
      ref={ref}
      after={after}
    />
  );
}

Dialog.displayName = "dialog";

