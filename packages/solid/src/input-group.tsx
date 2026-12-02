// An input group, on the Solid headless adapter.
//
// New in this batch: Solid had the parts surface but no whole-component wrapper
// for the input group. The structure is `inputGroupPrimitive`'s and the trailing
// button is a second instance of the real button primitive, so its press,
// pending state and form type are the button's own; `onButtonClick` is that
// button's `onClick`, not a second event path.
//
// `children` is the host's control: Solid nodes go into the group's content part
// (inside the control region that takes no box), and a `Child[]` description
// renders beside it.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { onCleanup } from "solid-js";
import type { JSX } from "solid-js";
import { buttonPrimitive } from "@bevelo/core";
import { inputGroupPrimitive } from "@bevelo/core/primitives/button";
import type { Child } from "@bevelo/core";
import { childNodes, isDescriptionList } from "./description-content";
import { usePart, usePrimitive } from "./headless";

export type InputGroupProps = {
  /** Text before the control (a currency sign, a scheme). */
  addonStart?: string;
  /** Text after the control and before the button. */
  addonEnd?: string;
  /** The trailing button's words; no button is rendered when empty. */
  buttonLabel?: string;
  buttonDisabled?: boolean;
  /** The group's accessible name, when the control inside has none. */
  label?: string;
  disabled?: boolean;
  invalid?: boolean;
  /** The host's control, placed in the content part. */
  children?: JSX.Element | readonly Child[];
  /** The trailing button's press. */
  onButtonClick?: (event: Event | undefined) => void;
};

export function InputGroup(props: InputGroupProps): JSX.Element {
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  const pressButton = (event: Event | undefined): void => {
    if (disposed) {
      return;
    }
    props.onButtonClick?.(event);
  };
  const handle = usePrimitive(inputGroupPrimitive, () => ({
    addonStart: props.addonStart,
    addonEnd: props.addonEnd,
    buttonLabel: props.buttonLabel,
    buttonDisabled: props.buttonDisabled,
    label: props.label,
    disabled: props.disabled,
    invalid: props.invalid,
  }));
  const buttonHandle = usePrimitive(buttonPrimitive, () => ({
    disabled: props.buttonDisabled === true || props.disabled === true,
    label: props.buttonLabel,
    contentSlot: false,
    onClick: (event: unknown) => pressButton(event instanceof Event ? event : undefined),
  }));

  const content = usePart(handle as never, "content", () => ({
    children: isDescriptionList(props.children) ? undefined : props.children,
  }));
  const control = usePart(handle as never, "control", () => ({
    children: isDescriptionList(props.children)
      ? [content, childNodes(props.children)]
      : [content],
  }));
  const addonStartPart = usePart(handle as never, "addon-start", () => ({
    children: props.addonStart,
  }));
  const addonEndPart = usePart(handle as never, "addon-end", () => ({
    children: props.addonEnd,
  }));
  const button = usePart(buttonHandle as never, "root", () => ({
    children:
      props.buttonLabel === undefined || props.buttonLabel === ""
        ? undefined
        : props.buttonLabel,
  }));
  const buttonMount = usePart(handle as never, "button", () => ({ children: button }));

  return usePart(handle as never, "root", () => ({
    children: [addonStartPart, control, addonEndPart, buttonMount],
  }));
}

Object.defineProperty(InputGroup, "displayName", {
  value: "input-group",
  configurable: true,
});
