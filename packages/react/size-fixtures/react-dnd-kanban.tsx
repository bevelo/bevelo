// A kanban board on the React dnd hooks: columns that clip, so a clone follows the pointer,
// and Alt copies a card through the policy.

import { useState } from "react";
import type { JSX } from "react";
import { applyBoardDrop } from "@bevelo/dnd/apply";
import { autoscroll, boardZones, clonePreview, operations } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone } from "@bevelo/react/dnd";
import type { Dnd } from "@bevelo/react/dnd";

type Op = "move" | "copy";
interface Card {
  readonly id: string;
  readonly title: string;
}

function CardView({ dnd, card }: { dnd: Dnd<Op>; card: Card }): JSX.Element {
  const item = useDragItem(dnd, card.id);
  return (
    <li ref={item.ref} {...item.attrs}>
      {card.title}
    </li>
  );
}

function Column({ dnd, id, cards }: { dnd: Dnd<Op>; id: string; cards: readonly Card[] }): JSX.Element {
  const zone = useDropZone(dnd, { id, items: cards.map((card) => card.id) });
  return (
    <ul ref={zone.ref} data-over={zone.over || undefined} data-op={zone.operation ?? undefined}>
      {cards.map((card) => (
        <CardView key={card.id} dnd={dnd} card={card} />
      ))}
    </ul>
  );
}

export function Board({ initial }: { initial: Record<string, Card[]> }): JSX.Element {
  const [columns, setColumns] = useState(initial);
  const dnd = useDnd({
    plugins: [boardZones(), operations(["move", "copy"]), autoscroll()],
    preview: clonePreview,
    policy: ({ modifiers }) => (modifiers.alt ? "copy" : "move"),
    onDrop: (result) =>
      setColumns((current) =>
        applyBoardDrop(current, result, { key: (card) => card.id, copy: (card) => ({ ...card, id: crypto.randomUUID() }) }),
      ),
  });
  return (
    <>
      {Object.entries(columns).map(([id, cards]) => (
        <Column key={id} dnd={dnd} id={id} cards={cards} />
      ))}
    </>
  );
}
