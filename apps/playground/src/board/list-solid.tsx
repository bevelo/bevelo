import { createSignal, For } from "solid-js";
import { render } from "solid-js/web";
import {
  SortableStrictAnnouncer,
  SortableStrictInstructions,
  SortableStrictItem,
  SortableStrictRoot,
} from "../../../../packages/solid/src/sortable-strict";

function List() {
  const [items, setItems] = createSignal(Array.from({ length: 8 }, (_, index) => "sl-" + String(index + 1)));
  return (
    <SortableStrictRoot items={items()} onSortChange={setItems} label="Solid list" settleDurationMs={160} autoScroll class="board-column" data-list="solid">
      <For each={items()}>
        {(id, index) => <SortableStrictItem index={index()} class="board-card">{id}</SortableStrictItem>}
      </For>
      <SortableStrictInstructions />
      <SortableStrictAnnouncer data-announcer="solid-list" />
    </SortableStrictRoot>
  );
}

export function mountSolidList(root: HTMLElement): void {
  render(() => <List />, root);
}
