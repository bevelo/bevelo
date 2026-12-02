// <ui-avatar> — strict custom element: the image part with the initials
// fallback, status reported as a DOM event.
//
// @experimental — the distribution's shape may change in any minor release.

import { avatarPrimitive } from "@bevelo/core/primitives/avatar";
import { defineStrictElement } from "../strict/element";

export const UiAvatarElement = defineStrictElement(avatarPrimitive, {
  tag: "ui-avatar",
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
    onStatusChange: "ui-status-change",
  },
  compose: ({ part, instance }) => {
    const initials = (instance.api as { initials?: string }).initials ?? "";
    return [part("root", [part("image"), part("initials", [initials])])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "ui-avatar": InstanceType<typeof UiAvatarElement>;
  }
}
