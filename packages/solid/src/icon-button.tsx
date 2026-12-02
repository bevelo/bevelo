// An icon-only button, on the Solid headless adapter.
//
// New in this batch: Solid had the parts surface but no whole-component wrapper
// for the icon button. The element shape is the component's own — a wrapper that
// takes no box, the host span the stylesheet knows, and the real button inside —
// and the behaviour is `iconButtonPrimitive`'s, shared with the button.
//
// `children` is the glyph: Solid nodes go into the button's content slot, and a
// `Child[]` description renders beside it (./description). `label` is the
// accessible name, never visible text.
//
// @experimental — the primitive is new; the shape may change in any minor release.

import { onCleanup } from "solid-js";
import type { JSX } from "solid-js";
import { iconButtonPrimitive } from "@bevelo/core/primitives/button";
import type { Child, PressDetails } from "@bevelo/core";
import { childNodes, isDescriptionList } from "./description-content";
import { usePart, usePrimitive } from "./headless";

interface HostPressDetails {
  readonly event: Event | undefined;
  readonly source: PressDetails["source"];
}

type IconPressHandler = (event: Event | undefined, details: HostPressDetails) => unknown;

function primitivePressHandler(handler: IconPressHandler) {
  return (event: unknown, details: unknown) => {
    // The adapter owns the DOM reading of the opaque transport: the host in
    // DOM land sees the native event in both positions.
    const native = event instanceof Event ? event : undefined;
    return handler(native, { ...(details as PressDetails), event: native });
  };
}

export type IconButtonProps = {
  /** The accessible name. An icon has none of its own. */
  label?: string;
  size?: "sm" | "md" | "lg";
  variant?: "ghost" | "outline" | "secondary";
  /** Whether the button is currently pressed, for a toggle in a toolbar. */
  active?: boolean;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
  onClick?: IconPressHandler;
  onPress?: IconPressHandler;
  children?: JSX.Element | readonly Child[];
};

export function IconButton(props: IconButtonProps): JSX.Element {
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  const press: IconPressHandler = (event, details) => {
    if (disposed) {
      return;
    }
    (props.onClick ?? props.onPress)?.(event, details);
  };
  const handle = usePrimitive(iconButtonPrimitive, () => ({
    label: props.label,
    disabled: props.disabled,
    size: props.size,
    variant: props.variant,
    active: props.active,
    type: props.type,
    onClick: primitivePressHandler(press),
  }));

  const content = usePart(handle as never, "content", () => ({
    children: isDescriptionList(props.children) ? undefined : props.children,
  }));

  const children = (): unknown =>
    isDescriptionList(props.children)
      ? [content, childNodes(props.children)]
      : [content];

  const button = usePart(handle as never, "button", () => ({ children: children() }));
  const host = usePart(handle as never, "host", () => ({ children: button }));
  return usePart(handle as never, "root", () => ({ children: host }));
}

Object.defineProperty(IconButton, "displayName", {
  value: "icon-button",
  configurable: true,
});
