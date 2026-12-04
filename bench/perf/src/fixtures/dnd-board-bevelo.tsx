// A board on the React dnd hooks, as packages/react/size-fixtures/react-dnd-kanban.tsx ships it
// without the copy operation.

import { useEffect, useLayoutEffect, useState } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import { applyBoardDrop } from "@bevelo/dnd/apply";
import { autoscroll, boardZones, clonePreview } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone } from "@bevelo/react/dnd";
import type { Dnd } from "@bevelo/react/dnd";
import { bench } from "../harness";
import type { Fixture } from "../harness";
import { board, int } from "../data";

interface Card {
  readonly id: string;
  readonly title: string;
}

const plugins = [boardZones(), autoscroll()] as const;

function CardView({ dnd, card }: { dnd: Dnd<"move">; card: Card }): JSX.Element {
  const item = useDragItem(dnd, card.id);
  return (
    <li ref={item.ref} {...item.attrs} data-row={card.id}>
      {card.title}
    </li>
  );
}

function Column({ dnd, id, cards }: { dnd: Dnd<"move">; id: string; cards: readonly Card[] }): JSX.Element {
  const zone = useDropZone(dnd, { id, items: cards.map((card) => card.id) });
  return (
    <ul ref={zone.ref} data-zone={id} data-over={zone.over || undefined}>
      {cards.map((card) => (
        <CardView key={card.id} dnd={dnd} card={card} />
      ))}
    </ul>
  );
}

function Board({ initial }: { initial: Record<string, Card[]> }): JSX.Element {
  const [columns, setColumns] = useState(initial);
  const dnd = useDnd({
    plugins,
    preview: clonePreview,
    onDrop: (result) => setColumns((current) => applyBoardDrop(current, result, { key: (card) => card.id })),
  });
  useLayoutEffect(() => bench.commit(), []);
  useEffect(() => bench.publish(Object.fromEntries(Object.entries(columns).map(([id, cards]) => [id, cards.map((card) => card.id)]))), [columns]);
  return (
    <div className="board">
      {Object.entries(columns).map(([id, cards]) => (
        <Column key={id} dnd={dnd} id={id} cards={cards} />
      ))}
    </div>
  );
}

export const mount: Fixture = (root, params) => {
  createRoot(root).render(<Board initial={board(int(params, "columns", 5), int(params, "cards", 200))} />);
  return {};
};
