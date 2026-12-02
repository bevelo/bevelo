import { useCallback, useState, type JSX } from "react";
import { DndContext, SortableContext, useSortable } from "@bevelo/react-compat/dnd-kit";
import type { DndDragEvent, SortableState } from "@bevelo/react-compat/dnd-kit";
import type { Experiment } from "../types";

// A board built out of the dnd-kit-shaped surface, with the engine animating the gaps.
//
// The interesting part is what is NOT here: no controller, no plan, no rect maths, no stage.
// `DndContext` owns the one controller and the frame loop; `useSortable` gives each card its
// transform; `animateLayoutChanges` is what makes a displaced card travel on the engine's
// tween instead of jumping. The host reads `transform` and writes it, which is the same
// contract a dnd-kit board already has — only the movement underneath changed.
//
// What the combination buys, and why the two halves are not interchangeable:
//
// - The drag needs collision, ordering and a plan, which is `@bevelo/dnd`.
// - The movement needs a clock, a curve and interruptible segments, which is `@bevelo/motion`.
// - `animateLayoutChanges` is the seam: it hands the plan's offset to a segment on the
//   context's own frame loop, so the displaced cards and any `motion.*` element on the same
//   page sample on one loop and nothing paints twice.
//
// Rejected alternative: the CSS transition this surface writes by default. It is fine for a
// row that moves one slot; it is not fine when a card crosses two, because CSS gives one
// constant velocity where the engine gives a spring that arrives.

interface Card {
  readonly id: string;
  readonly label: string;
}

interface Column {
  readonly id: string;
  readonly title: string;
  readonly cards: readonly Card[];
}

const SEED: readonly Column[] = [
  {
    id: "backlog",
    title: "Backlog",
    cards: [
      { id: "c1", label: "Session model" },
      { id: "c2", label: "Empty states" },
      { id: "c3", label: "Board layout" },
    ],
  },
  {
    id: "progress",
    title: "In progress",
    cards: [
      { id: "c4", label: "Plan builder" },
      { id: "c5", label: "Keyboard sensor" },
    ],
  },
  {
    id: "done",
    title: "Done",
    cards: [
      { id: "c6", label: "Registry" },
      { id: "c7", label: "Controller" },
    ],
  },
];

/** One card, in dnd-kit's shape: the hook returns the transform and the host writes it. */
function BoardCard({ card, animate }: { card: Card; animate: boolean }): JSX.Element {
  const sortable: SortableState = useSortable({
    id: card.id,
    animateLayoutChanges: animate,
    gapPolicy: { type: "spring", stiffness: 520, damping: 38 },
  });
  const transform = sortable.transform;
  return (
    <div
      ref={sortable.setNodeRef}
      data-slot="kanban-card"
      data-card={card.id}
      data-dragging={sortable.isDragging ? "" : undefined}
      style={{
        // The engine's tween writes its own transform; CSS is the fallback the hook returns
        // when the host did not opt in. Never both.
        transform: transform === null
          ? undefined
          : "translate3d(" + String(transform.x) + "px, " + String(transform.y) + "px, 0)",
        transition: sortable.transition,
        cursor: sortable.isDragging ? "grabbing" : "grab",
      }}
    >
      {card.label}
    </div>
  );
}

/** A column: a droppable zone the cards are sorted in. */
function BoardColumn({ column, animate }: { column: Column; animate: boolean }): JSX.Element {
  return (
    <section data-slot="kanban-column" data-column={column.id}>
      <h3>{column.title}</h3>
      <SortableContext items={column.cards.map((card) => card.id)}>
        <div data-slot="kanban-stack">
          {column.cards.map((card) => (
            <BoardCard key={card.id} card={card} animate={animate} />
          ))}
        </div>
      </SortableContext>
    </section>
  );
}

/** Moves one card between columns, or refuses when it would land on itself. */
function moveCard(columns: readonly Column[], id: string, into: string): readonly Column[] {
  const from = columns.find((column) => column.cards.some((card) => card.id === id));
  const card = from?.cards.find((entry) => entry.id === id);
  if (from === undefined || card === undefined || from.id === into) {
    return columns;
  }
  return columns.map((column) => {
    if (column.id === from.id) {
      return { ...column, cards: column.cards.filter((entry) => entry.id !== id) };
    }
    if (column.id === into) {
      return { ...column, cards: [...column.cards, card] };
    }
    return column;
  });
}

function Demo(): JSX.Element {
  const [columns, setColumns] = useState<readonly Column[]>(SEED);
  const [animate, setAnimate] = useState(true);
  const [log, setLog] = useState("drag a card to another column");

  const onDragEnd = useCallback(
    (event: DndDragEvent) => {
      const over = event.over?.id;
      if (over === undefined) {
        setLog("dropped on nothing");
        return;
      }
      // The over id is a card or a column: a card means "into its column", a column means the
      // column itself. The board's own membership rule is the host's, which is the point —
      // the engine answered where, and this decides what.
      const target = columns.find(
        (column) => column.id === over || column.cards.some((card) => card.id === over),
      );
      if (target === undefined) {
        setLog("dropped outside a column");
        return;
      }
      setColumns((current) => moveCard(current, event.active.id, target.id));
      setLog(event.active.id + " → " + target.title);
    },
    [columns],
  );

  return (
    <div data-example="dnd-animated-kanban">
      <div data-slot="kanban-controls">
        <label>
          <input
            type="checkbox"
            checked={animate}
            onChange={(event) => setAnimate(event.currentTarget.checked)}
          />
          animate the gaps on the engine
        </label>
        <output>{log}</output>
      </div>
      <DndContext onDragEnd={onDragEnd} collisionDetection="closestCenter">
        <div data-slot="kanban-board">
          {columns.map((column) => (
            <BoardColumn key={column.id} column={column} animate={animate} />
          ))}
        </div>
      </DndContext>
    </div>
  );
}

export const experiment: Experiment = {
  id: "dnd-animated-kanban",
  group: "dnd",
  title: "Animated board",
  blurb:
    "A kanban on the dnd-kit-shaped surface, with displaced cards travelling on the engine's spring instead of a CSS transition.",
  tryThis: [
    "Drag a card across two slots and watch it travel rather than jump.",
    "Turn the toggle off and drag the same distance: the difference is CSS one velocity against a spring that arrives.",
    "Drop a card outside every column: nothing moves, and the log says so.",
  ],
  uses: ["DndContext", "SortableContext", "useSortable", "animateLayoutChanges", "gapPolicy"],
  Component: Demo,
};
