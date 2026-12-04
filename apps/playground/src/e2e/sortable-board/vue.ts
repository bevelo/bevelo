import { createApp, defineComponent, h, shallowRef } from "vue";
import { StrictSortableBoard } from "@bevelo/vue/sortable-board-strict";
import { BOARD_COMPONENT, type BoardColumns } from "../shared";

const Board = defineComponent({
  setup() {
    const columns = shallowRef<BoardColumns>(BOARD_COMPONENT);
    return () =>
      h(
        StrictSortableBoard,
        { containers: columns.value, label: "Vue board", class: "board", settleDurationMs: 120, onBoardChange: (next: BoardColumns) => (columns.value = next) },
        {
          default: () =>
            columns.value.map((column) =>
              h(
                "section",
                { key: column.id, "data-container-id": column.id, class: "board-column", "aria-label": column.id },
                column.items.map((id) => h("div", { key: id, "data-id": id, class: "board-card" }, id)),
              ),
            ),
        },
      );
  },
});

export function mount(root: HTMLElement): void {
  createApp(Board).mount(root);
}
