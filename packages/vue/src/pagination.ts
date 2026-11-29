// The Vue adapter for `Pagination` on the headless path: the primitive owns
// the page machine and the roving tab stop; `paginationRange` computes the
// window; Vue owns the rows and the focus orchestration.
//
// @stable — follows semver.

import { defineComponent, h } from "vue";
import { paginationPrimitive, paginationRange } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { useRovingFocus } from "./roving-focus";

/** One `li[data-slot=pagination-item]` row. */
function row(key: string, child: unknown): ReturnType<typeof h> {
  return h("li", { key, "data-slot": "pagination-item" }, child as never);
}

export const Pagination = defineComponent({
  name: "Pagination",
  inheritAttrs: false,
  props: {
    page: { type: Number, required: false },
    defaultPage: { type: Number, required: false },
    pageCount: { type: Number, required: false },
    siblingCount: { type: Number, required: false },
    disabled: { type: Boolean, required: false },
    label: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(paginationPrimitive, () => ({
      page: props.page,
      defaultPage: props.defaultPage,
      pageCount: props.pageCount,
      siblingCount: props.siblingCount,
      disabled: props.disabled,
      label: props.label,
      onChange: attrs["onChange"],
      onPageChange: attrs["onPageChange"],
    }));

    const state = () => handle.state as unknown as {
      focusRequest: number;
      activePage: number;
      page: number;
      pageCount: number;
      siblingCount: number;
    };
    const roving = useRovingFocus(
      () => state().focusRequest,
      () => String(state().activePage),
    );

    return () => {
      const now = state();
      const step = (direction: "first" | "previous" | "next" | "last", text: string): unknown =>
        renderPart(handle as never, direction, { key: direction }, text);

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
                handle as never,
                "page",
                { ref: roving.refFor(String(entry.page)) },
                String(entry.page),
                { scope: String(entry.page) },
              ),
            ),
          );
          continue;
        }
        // The ellipsis part is the `li` itself, so it is not wrapped in another row.
        rows.push(
          renderPart(
            handle as never,
            "ellipsis",
            { key: "ellipsis:" + entry.side },
            h("span", { "aria-hidden": "true", "data-ellipsis": entry.side }, "…") as never,
            { scope: entry.side },
          ),
        );
      }
      rows.push(row("next", step("next", "Next")), row("last", step("last", "Last")));

      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onChange" || key === "onPageChange") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h("ul", { "data-slot": "pagination-list" }, rows as never),
      ]);
    };
  },
});

/** Props for `Pagination`. */
export type PaginationProps = InstanceType<typeof Pagination>["$props"];
