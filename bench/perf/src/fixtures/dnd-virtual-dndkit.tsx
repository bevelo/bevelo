// A virtualized sortable column on dnd-kit and @tanstack/react-virtual: SortableContext holds
// every id, only the windowed rows call useSortable.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useVirtualizer } from "@tanstack/react-virtual";
import { bench } from "../harness";
import type { Fixture } from "../harness";
import { ROW, int, keys } from "../data";

function Row({ id, start, index }: { id: string; start: number; index: number }): JSX.Element {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      data-index={index}
      data-row={id}
      style={{ top: start, height: ROW, transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
    >
      {id}
    </div>
  );
}

function Column({ initial }: { initial: string[] }): JSX.Element {
  const [items, setItems] = useState(initial);
  const scroller = useRef<HTMLDivElement>(null);
  const list = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller.current,
    getItemKey: (i) => items[i]!,
    estimateSize: () => ROW,
    overscan: 5,
  });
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
        <div ref={scroller} className="scroller">
          <div style={{ height: list.getTotalSize(), position: "relative" }}>
            {list.getVirtualItems().map((item) => (
              <Row key={item.key} id={String(item.key)} index={item.index} start={item.start} />
            ))}
          </div>
        </div>
      </SortableContext>
    </DndContext>
  );
}

export const mount: Fixture = (root, params) => {
  createRoot(root).render(<Column initial={keys(int(params, "n", 10000))} />);
  return {};
};
