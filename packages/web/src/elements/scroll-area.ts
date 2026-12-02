// <bevelo-scroll-area> — strict custom element: a scrolling viewport with custom
// horizontal and vertical scrollbars. Light-DOM children are the content.
//
// @experimental — the distribution's shape may change in any minor release.

import { scrollAreaPrimitive } from "@bevelo/core/primitives/scroll-area";
import { defineStrictElement } from "../strict/element";

export const UiScrollAreaElement = defineStrictElement(scrollAreaPrimitive, {
  tag: "bevelo-scroll-area",
  events: {
    onScroll: "bevelo-scroll",
  },
  compose: ({ part, slot }) => [
    part("root", [
      part("viewport", [part("content", slot)]),
      part("scrollbar", [part("thumb", [], {}, { scope: "x" })], { key: "scrollbar-x" }, { scope: "x" }),
      part("scrollbar", [part("thumb", [], {}, { scope: "y" })], { key: "scrollbar-y" }, { scope: "y" }),
      part("corner"),
    ]),
  ],
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-scroll-area": InstanceType<typeof UiScrollAreaElement>;
  }
}
