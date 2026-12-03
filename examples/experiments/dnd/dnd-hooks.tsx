import { useState, type JSX } from "react";
import { animateSettle } from "@bevelo/dnd/animate-settle";
import { applyBoardDrop } from "@bevelo/dnd/apply";
import { autoscroll, boardZones, clonePreview, operations } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import type { Experiment } from "../types";

// The same two-column board as dnd-board, on the React hooks: useDnd owns the coordinator,
// each column is a useDropZone, each card a useDragItem with a grip as its handle. Alt
// copies through the policy, and the column under the preview shows the operation.

type Op = "move" | "copy";
type Columns = Record<"today" | "later", string[]>;

const SEED: Columns = {
  today: ["Reply to Ana", "Fix the flaky test", "Draft release notes", "Water the plants", "Book the venue"],
  later: ["Read the RFC", "Clean the inbox"],
};

const SETTLE = animateSettle();
const PLUGINS = [boardZones(), operations(["move", "copy"]), autoscroll()] as const;

function Board(): JSX.Element {
  const [columns, setColumns] = useState(SEED);
  const dnd = useDnd({
    plugins: PLUGINS,
    preview: clonePreview,
    settle: SETTLE,
    label: (card) => card,
    policy: ({ modifiers }) => (modifiers.alt ? "copy" : "move"),
    onDrop: (result) =>
      setColumns((current) => applyBoardDrop(current, result, { key: (card) => card, copy: (card) => card + " (copy)" })),
  });
  return (
    <div className="dnd-board" data-example="dnd-hooks" data-slot="board">
      {(Object.keys(columns) as (keyof Columns)[]).map((id) => (
        <Column key={id} dnd={dnd} id={id} cards={columns[id]} />
      ))}
    </div>
  );
}

function Column({ dnd, id, cards }: { dnd: Dnd<Op>; id: string; cards: readonly string[] }): JSX.Element {
  const zone = useDropZone(dnd, { id, items: cards });
  return (
    <section data-slot="column">
      <h3>
        {id}
        {zone.operation === "copy" ? " · copy" : ""}
      </h3>
      <ul ref={zone.ref} data-slot="cards">
        {cards.map((card) => (
          <Card key={card} dnd={dnd} card={card} />
        ))}
      </ul>
    </section>
  );
}

function Card({ dnd, card }: { dnd: Dnd<Op>; card: string }): JSX.Element {
  const item = useDragItem(dnd, card);
  return (
    <li ref={item.ref} data-slot="card" data-dragging={item.dragging || undefined}>
      <span ref={item.handleRef} {...item.attrs} aria-label={"Move " + card} data-slot="grip">
        ⠿
      </span>{" "}
      {card}
    </li>
  );
}

export const experiment: Experiment = {
  id: "dnd-hooks",
  group: "dnd",
  title: "Board on the React hooks",
  blurb: "The board again, wired with useDnd, useDropZone and useDragItem: only the grip starts a drag, and a column says when the drop would copy.",
  tryThis: ["Drag a card by its grip to the other column", "Hold Alt while dragging", "Focus a grip, press Space, the arrows, then Space"],
  uses: ["useDnd", "useDropZone", "useDragItem", "applyBoardDrop", "animateSettle"],
  Component: Board,
};
