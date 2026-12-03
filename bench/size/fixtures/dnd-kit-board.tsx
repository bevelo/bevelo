// A two-column board on dnd-kit the way a production app builds one: droppable columns, sortable cards,
// a DragOverlay clone, pointer and keyboard sensors, autoscroll and cross-column moves.

import { useState } from "react";
import type { JSX } from "react";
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
import { restrictToWindowEdges } from "@dnd-kit/modifiers";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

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
      <ul ref={setNodeRef} data-over={isOver || undefined}>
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

export function Board({ initial }: { initial: Columns }): JSX.Element {
  const [columns, setColumns] = useState(initial);
  const [active, setActive] = useState<Card | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragStart({ active: start }: DragStartEvent): void {
    const from = columnOf(columns, String(start.id));
    setActive(from === undefined ? null : columns[from]!.find((card) => card.id === start.id) ?? null);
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
      return {
        ...current,
        [from]: current[from]!.filter((item) => item.id !== moving.id),
        [to]: [...target.slice(0, index < 0 ? target.length : index), card, ...target.slice(index < 0 ? target.length : index)],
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

  return (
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
      <DragOverlay modifiers={[restrictToWindowEdges]}>{active === null ? null : <li>{active.title}</li>}</DragOverlay>
    </DndContext>
  );
}
