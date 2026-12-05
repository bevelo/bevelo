// A button-like part rendered as an element of the host's choosing. A native
// button keeps its own behaviour, a link stays a link, and anything else is
// given a button's role, tab stop and keys.
//
// The kernel never sees the element, so the kind is learned when the part binds
// and kept on the instance's state. Until then, which is all a server renders,
// the part is treated as a native button.
//
// Internal module: not a public subpath.

import { inputKey, preventInputDefault } from "../kernel/input";
import type { AttrValue } from "../description";

/** What a button-like part is rendered as. */
export type ButtonElement = "button" | "link" | "other";

export function buttonElementOf(el: Element): ButtonElement {
  if (el.tagName === "BUTTON") {
    return "button";
  }
  if (el.matches("a[href]")) {
    return "link";
  }
  return "other";
}

/**
 * The attributes a native button's render becomes on another element: no
 * `type` and no native `disabled`, `aria-disabled` instead, `role=button` on
 * anything but a link, and a tab stop unless the part leaves the tab order.
 */
export function buttonElementAttrs(
  attrs: Record<string, AttrValue>,
  element: ButtonElement,
  flags: { readonly disabled: boolean; readonly focusable?: boolean },
): Record<string, AttrValue> {
  if (element === "button") {
    return attrs;
  }
  const out: Record<string, AttrValue> = { ...attrs, type: undefined, disabled: undefined };
  if (element === "other") {
    out["role"] = "button";
  }
  if (flags.disabled) {
    out["aria-disabled"] = "true";
  }
  if (out["tabindex"] === undefined) {
    out["tabindex"] =
      flags.disabled && flags.focusable !== true ? -1 : element === "other" ? 0 : undefined;
  }
  return out;
}

/**
 * Enter and Space on a part that is neither a button nor a link, which the
 * browser does not activate: both run `activate`, and Space never scrolls the
 * page. Reports whether the key was handled.
 */
export function activateOtherButton(
  event: unknown,
  element: ButtonElement,
  activate: () => void,
): boolean {
  if (element !== "other") {
    return false;
  }
  const key = inputKey(event);
  if (key !== "Enter" && key !== " ") {
    return false;
  }
  preventInputDefault(event);
  if ((event as { repeat?: unknown }).repeat !== true) {
    activate();
  }
  return true;
}
