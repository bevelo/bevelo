// <bevelo-resizable> — strict custom element: panels separated by draggable,
// keyboard-operable handles. Each light-DOM child element fills the panel at
// its position in `panels`; `bevelo-resize` reports the new sizes, and
// `bevelo-layout-change` / `bevelo-layout-commit` report the same layout with
// `{ reason }` as their second detail entry.
//
// @stable — follows semver.

import { resizablePrimitive } from "@bevelo/core/primitives/resizable";
import { resizableController } from "@bevelo/core";
import type { PrimitiveResizableApi, ResizableController, ResizablePanel } from "@bevelo/core";
import { reportEvent } from "../runtime/index";
import { defineStrictElement } from "../strict/element";
import { withMethods } from "../strict/extend-api";
import type { WithApi } from "../strict/extend-api";
import type { StrictTreeChild } from "../strict/element";

/** The `detail` of `bevelo-layout-change` and `bevelo-layout-commit`: the layout and why it changed. */
export type ResizableLayoutDetail = [layout: number[], details: { readonly reason: string }];

const ResizableElement = defineStrictElement(resizablePrimitive, {
  tag: "bevelo-resizable",
  events: {
    onResize: "bevelo-resize",
  },
  compose: ({ part, slot, options }) => {
    const panels = (options.panels ?? []) as readonly ResizablePanel[];
    const contents = slot.filter((node) => node.nodeType === 1);
    const children: StrictTreeChild[] = [];
    panels.forEach((panel, index) => {
      if (index > 0) children.push(part("handle", [], { key: `separator:${index - 1}` }, { index: index - 1 }));
      const content = contents[index];
      children.push(part("panel", content === undefined ? [] : [content], { key: `panel:${panel.id}` }, { index }));
    });
    return [part("root", children)];
  },
  // The primitive reports a committed layout once; the layout events are the
  // same report under the names and payload the other adapters use.
  bind: (host) => {
    const relay = (event: Event): void => {
      const layout = (event as CustomEvent<number[]>).detail;
      reportEvent(host, "bevelo-layout-change", [layout, { reason: "drag" }]);
      reportEvent(host, "bevelo-layout-commit", [layout, { reason: "drag" }]);
    };
    host.addEventListener("bevelo-resize", relay);
    return () => host.removeEventListener("bevelo-resize", relay);
  },
  extendApi: (api: PrimitiveResizableApi, host) =>
    withMethods(
      api,
      resizableController(api, () => ((host as { panels?: unknown }).panels ?? []) as readonly ResizablePanel[]),
    ),
});

/** The element's `api`: the primitive's methods plus the layout controller the other adapters offer. */
export const UiResizableElement = ResizableElement as WithApi<typeof ResizableElement, ResizableController>;

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-resizable": InstanceType<typeof UiResizableElement>;
  }
}
