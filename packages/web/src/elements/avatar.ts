// <bevelo-avatar> — strict custom element: the image part with the initials
// fallback, status reported as a DOM event. A `slot="fallback"` child replaces
// the initials.
//
// @stable — follows semver.

import { avatarPrimitive } from "@bevelo/core/primitives/avatar";
import { defineStrictElement } from "../strict/element";

export const UiAvatarElement = defineStrictElement(avatarPrimitive, {
  tag: "bevelo-avatar",
  bindings: {
    src: "text",
    alt: "text",
    name: "text",
    size: "text",
    status: "text",
    loading: "boolean",
    parts: "boolean",
  },
  events: {
    onStatusChange: "bevelo-status-change",
  },
  compose: ({ part, slotted, instance }) => {
    const initials = (instance.api as { initials?: string }).initials ?? "";
    const fallback = slotted("fallback");
    return [part("root", [part("image"), part("initials", fallback.length > 0 ? fallback : [initials])])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-avatar": InstanceType<typeof UiAvatarElement>;
  }
}
