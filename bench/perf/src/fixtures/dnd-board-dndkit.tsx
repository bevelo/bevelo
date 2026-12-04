// A board on dnd-kit, as bench/size/fixtures/dnd-kit-board.tsx builds it (the MultipleContainers
// pattern: cards move between columns in onDragOver), minus the modifiers package.

import { useEffect, useLayoutEffect, useState } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { DragEndEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { bench } from "../harness";
import type { Fixture } from "../harness";
import { board, int } from "../data";

interface Card {
  readonly id: string;
  readonly title: string;
}
type Columns = Record<string, Card[]>;

function CardView({ card }: { card: Card }): JSX.Element {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      data-row={card.id}
      {...attributes}
      {...listeners}
    >
      {card.title}
    </li>
  );
}

function Column({ id, cards }: { id: string; cards: readonly Card[] }): JSX.Element {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <SortableContext id={id} items={cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
      <ul ref={setNodeRef} data-zone={id} data-over={isOver || undefined}>
        {cards.map((card) => (
          <CardView key={card.id} card={card} />
        ))}
      </ul>
    </SortableContext>
  );
}

function columnOf(columns: Columns, id: string): string | undefined {
  if (id in columns) return id;
  return Object.keys(columns).find((key) => columns[key]!.some((card) => card.id === id));
}

function Board({ initial }: { initial: Columns }): JSX.Element {
  const [columns, setColumns] = useState(initial);
  const [active, setActive] = useState<Card | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragStart({ active: start }: DragStartEvent): void {
    const from = columnOf(columns, String(start.id));
    setActive(from === undefined ? null : (columns[from]!.find((card) => card.id === start.id) ?? null));
  }

  function onDragOver({ active: moving, over }: DragOverEvent): void {
    if (over === null) return;
    const from = columnOf(columns, String(moving.id));
    const to = columnOf(columns, String(over.id));
    if (from === undefined || to === undefined || from === to) return;
    setColumns((current) => {
      const card = current[from]!.find((item) => item.id === moving.id)!;
      const target = current[to]!;
      const index = target.findIndex((item) => item.id === over.id);
      const at = index < 0 ? target.length : index;
      return {
        ...current,
        [from]: current[from]!.filter((item) => item.id !== moving.id),
        [to]: [...target.slice(0, at), card, ...target.slice(at)],
      };
    });
  }

  function onDragEnd({ active: moved, over }: DragEndEvent): void {
    setActive(null);
    if (over === null) return;
    const column = columnOf(columns, String(moved.id));
    if (column === undefined || column !== columnOf(columns, String(over.id))) return;
    setColumns((current) => {
      const cards = current[column]!;
      const from = cards.findIndex((card) => card.id === moved.id);
      const to = cards.findIndex((card) => card.id === over.id);
      return from === to || to < 0 ? current : { ...current, [column]: arrayMove(cards, from, to) };
    });
  }

  useLayoutEffect(() => bench.commit(), []);
  useEffect(() => bench.publish(Object.fromEntries(Object.entries(columns).map(([id, cards]) => [id, cards.map((card) => card.id)]))), [columns]);
  return (
    <div className="board">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        autoScroll={{ threshold: { x: 0.1, y: 0.2 } }}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActive(null)}
      >
        {Object.entries(columns).map(([id, cards]) => (
          <Column key={id} id={id} cards={cards} />
        ))}
        <DragOverlay>{active === null ? null : <li className="overlay">{active.title}</li>}</DragOverlay>
      </DndContext>
    </div>
  );
}

export const mount: Fixture = (root, params) => {
  createRoot(root).render(<Board initial={board(int(params, "columns", 5), int(params, "cards", 200))} />);
  return {};
};
