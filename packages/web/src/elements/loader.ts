// <bevelo-loader> — strict custom element: the primitive owns the show delay and
// the minimum visible duration; the element renders the spinner and the label
// inside the status region.
//
// @experimental — the distribution's shape may change in any minor release.

import { loaderPrimitive } from "@bevelo/core/primitives/loader";
import { defineStrictElement } from "../strict/element";

export const UiLoaderElement = defineStrictElement(loaderPrimitive, {
  tag: "bevelo-loader",
  events: {
    onVisibleChange: "bevelo-visible-change",
  },
  compose: ({ part, options }) => {
    const label = typeof options.label === "string" ? options.label : "";
    return [part("root", [part("status", [part("spinner"), part("label", [label])])])];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-loader": InstanceType<typeof UiLoaderElement>;
  }
}
