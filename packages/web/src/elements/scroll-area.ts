// <bevelo-scroll-area> — strict custom element: a scrolling viewport with custom
// horizontal and vertical scrollbars. Light-DOM children are the content. The
// `type` attribute (hover, scroll, auto, always) is the stylesheet's
// visibility hook; `api` adds the edge answers and `scrollToStart`.
//
// @stable — follows semver.

import { scrollAreaPrimitive } from "@bevelo/core/primitives/scroll-area";
import type { PrimitiveScrollAreaApi } from "@bevelo/core/primitives/scroll-area";
import { scrollAreaControllerMethods } from "@bevelo/core";
import type { ScrollAreaControllerMethods, ScrollAreaExtent } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";
import { withMethods } from "../strict/extend-api";
import type { WithApi } from "../strict/extend-api";

const ScrollAreaElement = defineStrictElement(scrollAreaPrimitive, {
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
  extendApi: (api: PrimitiveScrollAreaApi, host) =>
    withMethods(
      api,
      scrollAreaControllerMethods(api, () =>
        (host as unknown as { instance: { get(): unknown } }).instance.get() as ScrollAreaExtent,
      ),
    ),
});

/** The element: the scroll area with the edge answers and `scrollToStart` on its `api`. */
export const UiScrollAreaElement = ScrollAreaElement as WithApi<typeof ScrollAreaElement, ScrollAreaControllerMethods>;

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-scroll-area": InstanceType<typeof UiScrollAreaElement>;
  }
}
