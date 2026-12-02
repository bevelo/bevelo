import { useState, type JSX } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  SortableContext,
  useSensor,
  useSensors,
  useSortable,
  type DndDragEvent,
} from "@bevelo/react-compat/dnd-kit";
import type { Experiment } from "../types";

// dnd-kit's shapes over this engine's one controller.
//
// A dnd-kit host writes `useSortable({ id })`, spreads `attributes` and `listeners` on the
// row, and applies `transform` with `transition` itself. That is exactly what this example
// does — and the value it applies is the engine's plan entry, not a sorting-strategy
// function. The dnd-kit fact a reader should notice is the one the bridge documents: the
// active row's `transform` is the drag delta while the drag is live, and null again the
// moment the drop commits, because the settling phase belongs to the overlay's flight.
//
// The DragOverlay is the reference's own pattern: the source row dims through `isDragging`
// (which stays true for the whole drop AND return flight), and the portalled ghost is the
// visual that flies to the committed home on drop — or back to its origin on Escape.
// pointercancel (a touch scrolling away, a system gesture) takes the same return flight;
// there is no button for it because there is no honest one.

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

/** The ghost the overlay portals: the same row, lifted. */
function Ghost({ label }: { label: string }): JSX.Element {
  return (
    <div data-slot="c-ghost">
      <span data-slot="c-grip" aria-hidden="true">
        ⠿
      </span>
      {label}
    </div>
  );
}

function Demo(): JSX.Element {
  const [items, setItems] = useState(["one", "two", "three", "four", "five"]);
  const [over, setOver] = useState<string | undefined>(undefined);
  // The overlay's children outlive the drag on purpose: onDragEnd fires before the
  // drop flight lands, so clearing this there would fly an empty box home. The
  // overlay only paints while a drag or a flight is live, so the stale id costs nothing.
  const [activeId, setActiveId] = useState<string | null>(null);

  const onDragEnd = (event: DndDragEvent): void => {
    // The engine reports the order it would produce; a sortable host adopts it.
    // dnd-kit hosts recompute this from over.id and arrayMove — order is this
    // bridge's one addition over the reference's event shape (GAPS.22).
    if (event.order.length > 0) setItems([...event.order]);
    setOver(undefined);
  };

  const activeLabel = items.find((item) => item === activeId);
  // The sensors list a dnd-kit host writes: the pointer sensor carries the
  // activation constraint, the keyboard sensor rides beside it (GAPS.14).
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 3 } }),
    useSensor(KeyboardSensor),
  );

  return (
    <div data-example="compat-dndkit-shape">
      <DndContext
        collisionDetection="closestCenter"
        sensors={sensors}
        onDragStart={(event) => setActiveId(event.active.id)}
        onDragOver={(event) => setOver(event.over?.id)}
        onDragEnd={onDragEnd}
        onDragCancel={() => setOver(undefined)}
      >
        <SortableContext items={items}>
          <ul data-slot="c-list">
            {items.map((id) => (
              <Row key={id} id={id} label={id} />
            ))}
          </ul>
        </SortableContext>
        <DragOverlay>
          {activeLabel === undefined ? null : <Ghost label={activeLabel} />}
        </DragOverlay>
      </DndContext>
      <p className="muted" data-slot="c-readout">
        order: {items.join(" · ")} {over === undefined ? "" : `— over ${over}`}
      </p>
      <p className="muted" data-slot="c-hint">
        Focus a row and press Space to lift it — arrows move, Space drops, Escape flies it home.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-dndkit-shape",
  group: "compat",
  title: "dnd-kit props, this engine",
  blurb:
    "DndContext + SortableContext + useSortable + DragOverlay, with the host applying the transform the way a dnd-kit list does — including the drop and cancel flights.",
  tryThis: [
    "Drag a row by its grip and let go: the ghost flies to its new slot",
    "Focus a row, Space to lift, arrows to move, Space to drop — the same flight",
    "Escape during a keyboard lift flies the ghost back to its origin",
    "Watch the order readout while you drag",
  ],
  uses: [
    "DndContext",
    "SortableContext",
    "useSortable",
    "DragOverlay",
    "PointerSensor",
    "KeyboardSensor",
    "useSensor",
    "useSensors",
  ],
  Component: Demo,
};
