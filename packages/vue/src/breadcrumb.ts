// The Vue adapter for `Breadcrumb` on the headless path: the primitive derives the
// visible entries (truncation and gap marker) and reports them on root state; Vue
// renders the `<nav>`, `<ol>`, items, and separators.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent } from "vue";
import { breadcrumbPrimitive } from "@bevelo/core";
import type { BreadcrumbEntry, BreadcrumbItem } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";

const EMPTY_ENTRIES: readonly BreadcrumbEntry[] = [];
const BREADCRUMB_STRIP = ["onNavigate"] as const;

function stripOwnedAttrs(attrs: Record<string, unknown>, owned: readonly string[]): Record<string, unknown> {
  const host: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (owned.includes(key)) continue;
    host[key] = value;
  }
  return host;
}

export const Breadcrumb = defineComponent({
  name: "Breadcrumb",
  inheritAttrs: false,
  props: {
    items: { type: Array, required: false },
    maxItems: { type: Number, required: false },
    separator: { type: String, required: false },
    label: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(breadcrumbPrimitive, () => {
      const options: Record<string, unknown> = {};
      if (props.items !== undefined) options["items"] = props.items;
      if (props.maxItems !== undefined) options["maxItems"] = props.maxItems;
      if (props.separator !== undefined) options["separator"] = props.separator;
      if (props.label !== undefined) options["label"] = props.label;
      if (typeof attrs["onNavigate"] === "function") {
        const handler = attrs["onNavigate"] as (item: BreadcrumbItem, event: Event) => void;
        options["onNavigate"] = (item: BreadcrumbItem, event: unknown) => handler(item, event as Event);
      }
      return options;
    });

    return () => {
      const state = handle.state as {
        entries?: readonly BreadcrumbEntry[];
        lastIndex?: number;
        separator?: string;
      };
      const entries = state.entries ?? EMPTY_ENTRIES;
      const lastIndex = state.lastIndex ?? -1;
      const separator = state.separator ?? "/";

      const trail = entries.map((entry, position) => {
        if (entry.kind === "gap") {
          return renderPart(
            handle as never,
            "ellipsis",
            { key: `gap:${position}` },
            "\u2026",
            { index: position },
          );
        }
        const current = entry.index === lastIndex;
        const href = entry.item.href;
        const contentName = current ? "page" : href === undefined ? "text" : "link";
        const contentPart = renderPart(
          handle as never,
          contentName,
          { key: "content" },
          entry.item.label,
          { index: position },
        );
        const separatorPart = renderPart(
          handle as never,
          "separator",
          { key: "separator" },
          separator,
          { index: position },
        );
        return renderPart(
          handle as never,
          "item",
          { key: `item:${position}` },
          [contentPart, separatorPart] as never,
          { index: position },
        );
      });

      const list = renderPart(handle as never, "list", { key: "list" }, trail as never);
      return renderPart(handle as never, "root", stripOwnedAttrs(attrs, BREADCRUMB_STRIP), list);
    };
  },
});

/** Props for `Breadcrumb`. */
export type BreadcrumbProps = InstanceType<typeof Breadcrumb>["$props"];
