import { createApp, defineComponent, h, shallowRef } from "vue";
import { useVirtualizer } from "@bevelo/vue/virtual";
import { HEADER, ROW_ESTIMATE, ROWS, rowKey, rowSize } from "../shared";

const ALIGNS = ["start", "center", "end"] as const;
const STICKY = [0];

const List = defineComponent({
  setup() {
    const scroller = shallowRef<HTMLElement | null>(null);
    const tall = shallowRef(false);
    const list = useVirtualizer(() => ({
      scroller: scroller.value,
      count: ROWS + 1,
      key: rowKey,
      estimate: ROW_ESTIMATE,
      sticky: STICKY,
      padding: { start: HEADER },
    }));
    return () => [
      h("div", [
        ...ALIGNS.map((align) =>
          h("button", { type: "button", "data-scroll-to": "5000", "data-align": align, onClick: () => list.scrollToIndex(5000, { align }) }, "5000 " + align),
        ),
        h("button", { type: "button", "data-action": "grow", onClick: () => (tall.value = !tall.value) }, "Grow row 2"),
      ]),
      h("div", { ref: scroller, "data-scroller": "", class: "e2e-viewport", tabindex: 0 }, [
        h(
          "div",
          { class: "e2e-spacer", style: { height: list.total.value + "px" } },
          list.items.value.map((row) =>
            h(
              "div",
              {
                key: row.key,
                ref: list.measure,
                "data-key": row.key,
                "data-index": row.index,
                "data-size": rowSize(row.index),
                "data-tall": row.index === 2 && tall.value ? "" : undefined,
                class: "e2e-vrow",
                style: row.sticky ? undefined : { top: row.start + "px" },
              },
              row.key,
            ),
          ),
        ),
      ]),
    ];
  },
});

export function mount(root: HTMLElement): void {
  createApp(List).mount(root);
}
