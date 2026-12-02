// A toggle on the headless primitive.
//
// One native button, `aria-pressed`, and the native activation path: Enter and
// Space already produce the click, so there is no key handler to double-toggle.
// `onChange` is the canonical event name; the older `onPressedChange` is folded
// by the kernel, so a host writes either and gets one call per gesture.
//
// The icon is content, not behaviour: it is placed in the primitive's icon part
// when given, and `aria-hidden` is set by the primitive whenever something else
// names the button.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { Show, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import { togglePrimitive } from "@bevelo/core";
import type { Child, PrimitiveToggleOptions } from "@bevelo/core";
import { isDescriptionContent, renderDescriptionChildren } from "./description-content";
import { usePart, usePrimitive } from "./headless";

/** The props a toggle takes. */
export type ToggleProps = {
  /** The host's value. A present value makes the toggle controlled. */
  pressed?: boolean;
  /** What is pressed when the host does not control it. */
  defaultPressed?: boolean;
  /** Refuses every press. */
  disabled?: boolean;
  /** The button's visible text, and its accessible name. */
  label?: string;
  /** An accessible name for an icon-only toggle. */
  ariaLabel?: string;
  /** Names the toggle from another element, for a label owned by the host. */
  labelledBy?: string;
  /** An icon before the label: Solid content, or the kit's description list. */
  icon?: JSX.Element | readonly Child[];
  /** Reports the next value; the host owns what follows. */
  onChange?: (pressed: boolean) => void;
  /** Older name for `onChange`; core folds the pair. */
  onPressedChange?: (pressed: boolean) => void;
  ref?: (element: Element) => void;
};

const OPTION_NAMES = [
  "pressed",
  "defaultPressed",
  "disabled",
  "label",
  "ariaLabel",
  "labelledBy",
  "onChange",
  "onPressedChange",
] as const;

/** Whether the toggle was given an icon at all. */
function hasIcon(icon: ToggleProps["icon"]): boolean {
  if (icon === undefined || icon === null || icon === false) {
    return false;
  }
  return Array.isArray(icon) ? icon.length > 0 : true;
}

/** The icon as Solid markup, from either channel. */
function iconContent(icon: ToggleProps["icon"]): JSX.Element {
  if (icon === undefined || icon === null || icon === false) {
    return null;
  }
  return isDescriptionContent(icon)
    ? renderDescriptionChildren(icon)
    : (icon as JSX.Element);
}

/**
 * A button that stays pressed, for a formatting or view mode that applies
 * immediately. It is a native button with `aria-pressed`, so it needs no key
 * handling of its own.
 */
export function Toggle(props: ToggleProps): JSX.Element {
  const [options, host] = splitProps(props, [...OPTION_NAMES]);
  const handle = usePrimitive(togglePrimitive, () => options as PrimitiveToggleOptions);
  const icon = (): ToggleProps["icon"] => (host as Record<string, unknown>)["icon"] as ToggleProps["icon"];
  const iconPart = usePart(handle as never, "icon", () => ({ children: iconContent(icon()) }));
  const ref = (): unknown => (host as Record<string, unknown>)["ref"];
  return usePart(handle as never, "root", () => ({
    ...(ref() === undefined ? {} : { ref: ref() }),
    children: (
      <>
        <Show when={hasIcon(icon())}>{iconPart}</Show>
        {options.label ?? ""}
      </>
    ),
  })) as JSX.Element;
}

export { ToggleRoot, ToggleSurface, ToggleIcon } from "./toggle-parts";
export type { ToggleRootProps } from "./toggle-parts";
