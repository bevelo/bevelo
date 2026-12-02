// The Vue adapter for `Pagination`: the primitive owns
// the page machine and the roving tab stop; `paginationRange` computes the
// window; Vue owns the rows and the focus orchestration.
//
// @stable — follows semver.

import { defineComponent, h } from "vue";
import type { VNodeChild } from "vue";
import { paginationPrimitive, paginationRange } from "@bevelo/core";
import type { PrimitivePaginationApi } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(paginationPrimitive, {
  modelValue: ["page", "onChange"],
  page: ["page", "onChange"],
});

/** One `li[data-slot=pagination-item]` row. */
function row(key: string, child: unknown): ReturnType<typeof h> {
  return h("li", { key, "data-slot": "pagination-item" }, child as never);
}

export const Pagination = defineComponent({
  name: "Pagination",
  inheritAttrs: false,
  props: {
    ...schema.props,
    page: { type: Number, required: false },
    defaultPage: { type: Number, required: false },
    pageCount: { type: Number, required: false },
    siblingCount: { type: Number, required: false },
    disabled: { type: Boolean, required: false },
    label: { type: String, required: false },
    /** Total item count; with `pageSize` it derives the page count when `pageCount` is absent. */
    total: { type: Number, required: false },
    /** Items per page, read with `total`. */
    pageSize: { type: Number, default: 10 },
  },
  emits: schema.emits,
  setup(props, { attrs, slots, expose }) {
    const handle = usePrimitive(paginationPrimitive, schema.bind(props, () =>
      props.pageCount === undefined && props.total !== undefined && props.pageSize > 0
        ? { pageCount: Math.max(1, Math.ceil(props.total / props.pageSize)) }
        : {},
    ));
    const api = handle.api as unknown as PrimitivePaginationApi;
    expose({ api });

    const state = () => handle.state as unknown as {
      focusRequest: number;
      activePage: number;
      page: number;
      pageCount: number;
      siblingCount: number;
    };

    return () => {
      const now = state();
      // A slot named for the control replaces its text; the `page` slot receives
      // the page and whether it is current.
      const step = (direction: "first" | "previous" | "next" | "last", text: string): VNodeChild =>
        renderPart(handle, direction, { key: direction }, slots[direction]?.() ?? text);

      const rows: unknown[] = [
        row("first", step("first", "First")),
        row("previous", step("previous", "Previous")),
      ];
      for (const entry of paginationRange(now.page, now.pageCount, now.siblingCount)) {
        if (entry.type === "page") {
          rows.push(
            row(
              "page:" + entry.page,
              renderPart(
                handle,
                "page",
                {},
                slots["page"]?.({ page: entry.page, current: entry.page === now.page }) ?? String(entry.page),
                { scope: String(entry.page) },
              ),
            ),
          );
          continue;
        }
        // The ellipsis part is the `li` itself, so it is not wrapped in another row.
        rows.push(
          renderPart(
            handle,
            "ellipsis",
            { key: "ellipsis:" + entry.side },
            h("span", { "aria-hidden": "true", "data-ellipsis": entry.side }, slots["ellipsis"]?.() ?? "…"),
            { scope: entry.side },
          ),
        );
      }
      rows.push(row("next", step("next", "Next")), row("last", step("last", "Last")));

      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [
        h("ul", { "data-slot": "pagination-list" }, rows as never),
      ]);
    };
  },
});

/** Props for `Pagination`. */
export type PaginationProps = InstanceType<typeof Pagination>["$props"];
