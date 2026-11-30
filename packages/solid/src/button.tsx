// The Solid button, on the headless kernel.
//
// The component's element and behaviour are the same as every other adapter's:
// `buttonPrimitive` owns the press machine, the pending state and the form type,
// and this file places the element. Solid owns every node — there is no adapter
// container any more, so the component's `<button>` is the root the host's tree
// sees, with `[data-slot=content]` inside it for host children.
//
// `children` keeps the two channels the component has always had: Solid nodes go
// into the content slot, and a `Child[]` description renders beside it (through
// ./description). Description children win over `label`, and `label` is the text
// when the host passes neither.
//
// @stable — follows semver.

import { onCleanup } from "solid-js";
import type { JSX } from "solid-js";
import { buttonPrimitive } from "@ui-kit/core";
import type { Child, PressDetails } from "@ui-kit/core";
import { childNodes, isDescriptionList } from "./description-content";
import { usePart, usePrimitive } from "./headless";

/** The press handler both names take: the native event, then how it arrived. */
export interface HostPressDetails {
  readonly event: Event | undefined;
  readonly source: PressDetails["source"];
}

type ButtonPressHandler = (
  event: Event | undefined,
  details: HostPressDetails,
) => unknown;

function primitivePressHandler(handler: ButtonPressHandler) {
  return (event: unknown, details: unknown) => {
    // The adapter owns the DOM reading of the opaque transport: the host in
    // DOM land sees the native event in both positions.
    const native = event instanceof Event ? event : undefined;
    return handler(native, { ...(details as PressDetails), event: native });
  };
}

export type ButtonProps = {
  disabled?: boolean;
  /** Keeps a disabled button focusable and announced via aria-disabled. */
  focusableWhenDisabled?: boolean;
  /** What a native button does in a form. Defaults to "button". */
  type?: "button" | "submit" | "reset";
  /** The material: five neutral key faces plus two flat styles. */
  variant?: "primary" | "secondary" | "tertiary" | "ghost" | "text";
  /** Text when the host passes no children. */
  label?: string;
  children?: JSX.Element | readonly Child[];
  onClick?: ButtonPressHandler;
  onPress?: ButtonPressHandler;
  /**
   * Replace the element. Additive on Solid: the headless adapter supports it, so
   * the wrapper publishes it even though the generated wrapper did not.
   */
  render?: (props: Record<string, unknown>, state: Record<string, unknown>) => unknown;
};

export function Button(props: ButtonProps): JSX.Element {
  // A Solid `on:` listener stays on the node after disposal (the adapter's
  // known limit); the guard makes a disposed button inert, which is the
  // behaviour the component had when core owned the listener.
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  const press: ButtonPressHandler = (event, details) => {
    if (disposed) {
      return;
    }
    // The kernel folds the alias, so the canonical name is the one handler. It
    // has to resolve both host names itself because only this function is
    // passed.
    (props.onClick ?? props.onPress)?.(event, details);
  };
  const handle = usePrimitive(buttonPrimitive, () => ({
    disabled: props.disabled,
    focusableWhenDisabled: props.focusableWhenDisabled,
    type: props.type,
    variant: props.variant,
    label: props.label,
    onClick: primitivePressHandler(press),
  }));

  // Host nodes land in the component's content slot; a description list is not
  // host markup and is rendered beside the slot below.
  const content = usePart(handle as never, "content", () => ({
    children: isDescriptionList(props.children) ? undefined : props.children,
  }));

  const children = (): unknown => {
    const given = props.children;
    // Description children win over the label; host nodes live in the slot, so
    // the label still renders beside them (as it did through the old adapter).
    if (isDescriptionList(given)) {
      return [content, childNodes(given)];
    }
    return [content, props.label === undefined || props.label === "" ? undefined : props.label];
  };

  return usePart(
    handle as never,
    "root",
    () => ({ children: children() }),
    props.render as never,
  );
}

Button.displayName = "button";
