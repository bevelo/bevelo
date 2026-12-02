// <bevelo-toast> — strict custom element: the region portals into the layer root,
// per-item enter/exit watchers run in afterRender against the keyed nodes —
// patching preserves them, so a toast's transition is never restarted by a
// sibling arriving.
//
// @experimental — the distribution's shape may change in any minor release.

import { toastPrimitive, toastStatusGlyph } from "@bevelo/core/primitives/toast";
import type { Child } from "@bevelo/core";
import { defineStrictElement } from "../strict/element";

function portalled(child: Child): Child {
  if (child !== null && typeof child === "object") {
    (child as { portal?: boolean }).portal = true;
  }
  return child;
}

interface ToastItem {
  id: string;
  phase?: string;
  status?: string;
  message: { title: string; description?: string; action?: { label: string } };
}

export const UiToastElement = defineStrictElement(toastPrimitive, {
  tag: "bevelo-toast",
  bindings: {
    label: "text",
    dismissLabel: "text",
    position: "text",
  },
  events: {
    onDismiss: "bevelo-dismiss",
    onAction: "bevelo-action",
  },
  compose: ({ part, instance }) => {
    // The item list is the root part's computed state, not instance state:
    // messages are an option, and the primitive derives open/closing rows from it.
    const rootState = (instance.part("root") as { state?: { items?: readonly ToastItem[] } } | undefined)?.state;
    const items = (rootState?.items ?? []) as readonly ToastItem[];
    const rendered = items.map((item, index) => {
      const address = { index };
      const glyph = toastStatusGlyph((item.status ?? "info") as never) as unknown as string;
      const icon = part("icon", [glyph], {}, address);
      const title = part("title", [icon, item.message.title], {}, address);
      const description = part("description", item.message.description === undefined ? [] : [item.message.description], {}, address);
      const ringFill = part("timer-ring-fill", [], {
        cx: "8", cy: "8", r: "7", fill: "none", stroke: "currentColor",
        "stroke-width": "2", "stroke-linecap": "round", "path-length": "100",
      }, address);
      const svg = {
        tag: "svg",
        key: `${item.id}-svg`,
        attrs: { viewBox: "0 0 16 16", width: "16", height: "16", focusable: "false" },
        children: [
          {
            tag: "circle",
            key: `${item.id}-ringbase`,
            attrs: {
              cx: "8", cy: "8", r: "7", fill: "none", stroke: "currentColor",
              "stroke-width": "2", opacity: "0.25",
            },
            children: [],
          },
          ringFill,
        ] as unknown as Child[],
      } as unknown as Child;
      const ring = part("timer-ring", [svg], {}, address);
      const action = part("action", item.message.action?.label === undefined ? [] : [item.message.action.label], {}, address);
      const actions = part("actions", [ring, action], {}, address);
      const progress = part("progress", [part("progress-fill", [], {}, address)], {}, address);
      const footer = part("footer", [actions, progress], {}, address);
      const close = part("close", ["×"], {}, address);
      return part("toast", [title, description, footer, close], { key: item.id }, address);
    });
    return [portalled(part("root", rendered))];
  },
});

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-toast": InstanceType<typeof UiToastElement>;
  }
}
