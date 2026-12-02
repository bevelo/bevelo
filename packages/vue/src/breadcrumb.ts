// The Vue adapter for `Breadcrumb` on the headless path: the primitive derives the
// visible entries (truncation and gap marker) and reports them on root state; Vue
// renders the `<nav>`, `<ol>`, items, and separators.
//
// @experimental: the core primitive is new; the shape may change in any minor
// release.

import { defineComponent } from "vue";
import { breadcrumbPrimitive } from "@bevelo/core";
import type { BreadcrumbEntry } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(breadcrumbPrimitive);

const EMPTY_ENTRIES: readonly BreadcrumbEntry[] = [];

export const Breadcrumb = defineComponent({
  name: "Breadcrumb",
  inheritAttrs: false,
  props: {
    ...schema.props,
    items: { type: Array, required: false },
    maxItems: { type: Number, required: false },
    separator: { type: String, required: false },
    label: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs }) {
    const handle = usePrimitive(breadcrumbPrimitive, schema.bind(props, () => {
      const options: Record<string, unknown> = {};
      if (props.items !== undefined) options["items"] = props.items;
      if (props.maxItems !== undefined) options["maxItems"] = props.maxItems;
      if (props.separator !== undefined) options["separator"] = props.separator;
      if (props.label !== undefined) options["label"] = props.label;
      return options;
    }));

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
            handle,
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
          handle,
          contentName,
          { key: "content" },
          entry.item.label,
          { index: position },
        );
        const separatorPart = renderPart(
          handle,
          "separator",
          { key: "separator" },
          separator,
          { index: position },
        );
        return renderPart(
          handle,
          "item",
          { key: `item:${position}` },
          [contentPart, separatorPart],
          { index: position },
        );
      });

      const list = renderPart(handle, "list", { key: "list" }, trail);
      return renderPart(handle, "root", { ...attrs }, list);
    };
  },
});

/** Props for `Breadcrumb`. */
export type BreadcrumbProps = InstanceType<typeof Breadcrumb>["$props"];
