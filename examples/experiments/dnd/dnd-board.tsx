import { useLayoutEffect, useRef, useState, type JSX } from "react";
import { applyBoardDrop } from "@bevelo/dnd/apply";
import { autoscroll, boardZones, clonePreview, createDnd, operations } from "@bevelo/dnd/dom";
import type { Dnd, DndOptions, DndZone } from "@bevelo/dnd/dom";
import { animateSettle } from "@bevelo/dnd/animate-settle";
import type { Experiment } from "../types";

// A two-column board on the createDnd coordinator, wired by hand: each column is a zone
// whose `items` is the rendered order, each card is an item, and onDrop applies the
// key-based result. Shifts, the clone, autoscroll, announcements and the animation that
// settles every moved card come from the engine.

type Op = "move" | "copy";
type Columns = Record<"todo" | "done", string[]>;

const SEED: Columns = {
  todo: ["Write spec", "Sketch board", "Pick colours", "Review copy", "Book room", "Ship notes", "Plan launch", "Tidy backlog"],
  done: ["Set up repo", "Name it"],
};

const SETTLE = animateSettle();
// Two zones, Alt to copy, and the page scrolling under a card held near its edge.
const PLUGINS = [boardZones(), operations(["move", "copy"]), autoscroll()] as const;

function Board(): JSX.Element {
  const [columns, setColumns] = useState(SEED);
  const options: DndOptions<Op, typeof PLUGINS> = {
    plugins: PLUGINS,
    label: (card) => card,
    // Columns clip their overflow, so the item itself cannot follow the pointer out of one.
    preview: clonePreview,
    settle: SETTLE,
    onDrop: (result) =>
      setColumns((current) => applyBoardDrop(current, result, { key: (card) => card, copy: (card) => card + " copy" })),
  };
  const [dnd] = useState(() => createDnd<typeof PLUGINS>(options));
  useLayoutEffect(() => dnd.update(options));
  useLayoutEffect(() => () => dnd.cancel(), [dnd]);
  return (
    <div className="dnd-board" data-example="dnd-board" data-slot="board">
      {(Object.keys(columns) as (keyof Columns)[]).map((id) => (
        <Column key={id} dnd={dnd} id={id} cards={columns[id]} />
      ))}
    </div>
  );
}

function Column({ dnd, id, cards }: { dnd: Dnd<Op>; id: string; cards: readonly string[] }): JSX.Element {
  const el = useRef<HTMLUListElement | null>(null);
  const zone = useRef<DndZone | null>(null);
  useLayoutEffect(() => {
    const created = dnd.zone({ id, items: cards });
    if (el.current !== null) created.attach(el.current);
    zone.current = created;
    return () => created.dispose();
    // The zone lives as long as the column; `items` reaches it through update below.
  }, [dnd, id]);
  useLayoutEffect(() => zone.current?.update({ id, items: cards }));
  return (
    <section data-slot="column">
      <h3>{id}</h3>
      <ul ref={el} data-slot="cards">
        {cards.map((card) => (
          <Card key={card} dnd={dnd} card={card} />
        ))}
      </ul>
    </section>
  );
}

function Card({ dnd, card }: { dnd: Dnd<Op>; card: string }): JSX.Element {
  const el = useRef<HTMLLIElement | null>(null);
  useLayoutEffect(() => (el.current === null ? undefined : dnd.item(card, el.current)), [dnd, card]);
  return (
    <li ref={el} data-slot="card" role="button" tabIndex={0} aria-roledescription="draggable" aria-describedby={dnd.instructionsId}>
      {card}
    </li>
  );
}

export const experiment: Experiment = {
  id: "dnd-board",
  group: "dnd",
  title: "Board on createDnd",
  blurb: "Cards slide apart under a clone that no column clips, then glide into place; Alt turns the move into a copy.",
  tryThis: ["Drag a card to the other column", "Hold Alt while dragging", "Focus a card, press Space, the arrows, then Space"],
  uses: ["createDnd", "applyBoardDrop", "animateSettle"],
  Component: Board,
};
