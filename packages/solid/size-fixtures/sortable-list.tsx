// A sortable list on the Solid dnd primitives: what an app ships for pointer and keyboard
// reorder. The same scope as the React list and the dnd-kit list it is compared with.

import { applyListDrop } from "@bevelo/dnd/apply";
import { For, createSignal } from "solid-js";
import { createDragDrop, createDragItem, createDropZone } from "../src/dnd";

export default function SortableList(props: { initial: readonly string[] }) {
  const [items, setItems] = createSignal(props.initial);
  const dnd = createDragDrop(() => ({
    operations: ["move"],
    onDrop: (result) => setItems((current) => applyListDrop(current, result, { key: (id) => id })),
  }));
  const zone = createDropZone(dnd, () => ({ id: "list", items: items() }));
  return (
    <ul ref={zone.ref}>
      <For each={items()}>
        {(id) => {
          const item = createDragItem(dnd, () => id);
          return (
            <li ref={item.ref} {...item.attrs()} data-dragging={item.dragging() ? "" : undefined}>
              {id}
            </li>
          );
        }}
      </For>
    </ul>
  );
}
