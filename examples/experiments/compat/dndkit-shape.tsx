import { useState, type JSX } from "react";
import { DndContext, SortableContext, useSortable, type DndDragEvent } from "@ui-kit/react/compat";
import type { Experiment } from "../types";

// dnd-kit's shapes over this engine's one controller.
//
// A dnd-kit host writes `useSortable({ id })`, spreads `attributes` and `listeners` on the
// row, and applies `transform` with `transition` itself. That is exactly what this example
// does — and the value it applies is the engine's plan entry, not a sorting-strategy
// function. The dnd-kit fact a reader should notice is the one the bridge documents: the
// active row's `transform` is null (the pointer owns it), so the row under the finger is
// the one thing the plan deliberately does not move.

function Row({ id, label }: { id: string; label: string }): JSX.Element {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const offset = transform === null ? undefined : `translate3d(${transform.x}px, ${transform.y}px, 0)`;
  return (
    <li
      ref={setNodeRef}
      data-slot="c-row"
      data-dragging={isDragging ? "" : undefined}
      style={{ transform: offset, transition }}
      {...attributes}
      {...listeners}
    >
      <span data-slot="c-grip" aria-hidden="true">
        ⠿
      </span>
      {label}
    </li>
  );
}

function Demo(): JSX.Element {
  const [items, setItems] = useState(["one", "two", "three", "four", "five"]);
  const [over, setOver] = useState<string | undefined>(undefined);

  const onDragEnd = (event: DndDragEvent): void => {
    // The engine reports the order it would produce; a sortable host adopts it. That
    // adopt step is the same one a dnd-kit host writes with arrayMove.
    const { order } = event as unknown as { order?: readonly string[] };
    if (order !== undefined) setItems([...order]);
    setOver(undefined);
  };

  return (
    <div data-example="compat-dndkit-shape">
      <DndContext
        collisionDetection="closestCenter"
        activation={{ distance: 3 }}
        onDragOver={(event) => setOver((event as unknown as { overId?: string }).overId)}
        onDragEnd={onDragEnd}
      >
        <SortableContext items={items}>
          <ul data-slot="c-list">
            {items.map((id) => (
              <Row key={id} id={id} label={id} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      <p className="muted" data-slot="c-readout">
        order: {items.join(" · ")} {over === undefined ? "" : `— over ${over}`}
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-dndkit-shape",
  group: "compat",
  title: "dnd-kit props, this engine",
  blurb:
    "DndContext + SortableContext + useSortable, with the host applying the transform the way a dnd-kit list does.",
  tryThis: [
    "Drag a row by its grip",
    "Watch the order readout while you drag",
    "Try dragging the row that is already in the pointer's place — the active row has no plan entry",
  ],
  uses: ["DndContext", "SortableContext", "useSortable", "createDragController"],
  Component: Demo,
};
