// A sortable list on dnd-kit, as bench/size/fixtures/dnd-kit-sortable-list.tsx builds it, minus
// the modifiers package.

import { useEffect, useLayoutEffect, useState } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { bench } from "../harness";
import type { Fixture } from "../harness";
import { int, keys } from "../data";

function Row({ id }: { id: string }): JSX.Element {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-row={id}
      data-dragging={isDragging || undefined}
      {...attributes}
      {...listeners}
    >
      {id}
    </li>
  );
}

function SortableList({ initial }: { initial: string[] }): JSX.Element {
  const [items, setItems] = useState(initial);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  function onDragEnd({ active, over }: DragEndEvent): void {
    if (over === null || active.id === over.id) return;
    setItems((current) => arrayMove(current, current.indexOf(String(active.id)), current.indexOf(String(over.id))));
  }
  useLayoutEffect(() => bench.commit(), []);
  useEffect(() => bench.publish({ list: items }), [items]);
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={items} strategy={verticalListSortingStrategy}>
        <ul className="list">
          {items.map((id) => (
            <Row key={id} id={id} />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

export const mount: Fixture = (root, params) => {
  createRoot(root).render(<SortableList initial={keys(int(params, "n", 1000))} />);
  return {};
};
