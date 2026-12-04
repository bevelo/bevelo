import { createSignal, For } from "solid-js";
import { render } from "solid-js/web";
import {
  SortableBoardStrictAnnouncer,
  SortableBoardStrictContainer,
  SortableBoardStrictInstructions,
  SortableBoardStrictItem,
  SortableBoardStrictRoot,
} from "@bevelo/solid/sortable-board-strict";
import { BOARD_COMPONENT, type BoardColumns } from "../shared";

function Board() {
  const [columns, setColumns] = createSignal<BoardColumns>(BOARD_COMPONENT);
  return (
    <SortableBoardStrictRoot containers={columns()} label="Solid board" class="board" settleDurationMs={120} onBoardChange={(next: BoardColumns) => setColumns(next)}>
      <For each={columns()}>
        {(column) => (
          <SortableBoardStrictContainer containerId={column.id} class="board-column" aria-label={column.id}>
            <For each={column.items}>
              {(id, index) => (
                <SortableBoardStrictItem containerId={column.id} index={index()} class="board-card">
                  {id}
                </SortableBoardStrictItem>
              )}
            </For>
          </SortableBoardStrictContainer>
        )}
      </For>
      <SortableBoardStrictInstructions />
      <SortableBoardStrictAnnouncer />
    </SortableBoardStrictRoot>
  );
}

export function mount(root: HTMLElement): void {
  render(() => <Board />, root);
}
