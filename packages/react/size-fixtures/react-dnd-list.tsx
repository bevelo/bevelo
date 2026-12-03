// A sortable list on the React dnd hooks: what an app ships for pointer and keyboard reorder.

import { useState } from "react";
import type { JSX } from "react";
import { applyListDrop } from "@bevelo/dnd/apply";
import { useDnd, useDragItem, useDropZone } from "@bevelo/react/dnd";
import type { Dnd } from "@bevelo/react/dnd";

function Row({ dnd, id }: { dnd: Dnd<"move">; id: string }): JSX.Element {
  const item = useDragItem(dnd, id);
  return (
    <li ref={item.ref} {...item.attrs} data-dragging={item.dragging || undefined}>
      {id}
    </li>
  );
}

export function SortableList({ initial }: { initial: string[] }): JSX.Element {
  const [items, setItems] = useState(initial);
  const dnd = useDnd({
    operations: ["move"],
    onDrop: (result) => setItems((current) => applyListDrop(current, result, { key: (id) => id })),
  });
  const zone = useDropZone(dnd, { id: "list", items });
  return (
    <ul ref={zone.ref}>
      {items.map((id) => (
        <Row key={id} dnd={dnd} id={id} />
      ))}
    </ul>
  );
}
