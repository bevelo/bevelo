// <bevelo-image> — strict custom element: the primitive tracks the load status
// and shows the fallback while the image is loading or broken. A
// `slot="fallback"` child is the fallback; otherwise the alt text is.
//
// @experimental — the distribution's shape may change in any minor release.

import { imagePrimitive } from "@bevelo/core/primitives/image";
import { defineStrictElement } from "../strict/element";

export const UiImageElement = defineStrictElement(imagePrimitive, {
  tag: "bevelo-image",
  events: {
    onStatusChange: "bevelo-status-change",
  },
  compose: ({ part, slotted, options }) => {
    const alt = typeof options.alt === "string" ? options.alt : "";
    const fallback = slotted("fallback");
    return [part("root", [part("image"), part("fallback", fallback.length > 0 ? fallback : alt === "" ? [] : [alt])])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-image": InstanceType<typeof UiImageElement>;
  }
}
