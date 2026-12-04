import { useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { boardZones, clonePreview, operations, selection } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { altCopies, applyBoard, BOARD, boardText, label, type Columns } from "../shared";

type Op = "move" | "copy";

function Card({ dnd, id, selected, toggle }: { readonly dnd: Dnd<Op>; readonly id: string; readonly selected: boolean; readonly toggle: (id: string) => void }) {
  const item = useDragItem(dnd, id);
  return (
    <li ref={item.ref} data-key={id} data-selected={selected ? "" : undefined} className="e2e-row" onClick={() => toggle(id)}>
      <span ref={item.handleRef} {...item.attrs} data-handle="" className="e2e-handle" aria-label={"Move " + id}>
        ⠿
      </span>
      <span>{id}</span>
    </li>
  );
}

function Column({ dnd, id, cards, selected, toggle }: { readonly dnd: Dnd<Op>; readonly id: string; readonly cards: readonly string[]; readonly selected: ReadonlySet<string>; readonly toggle: (id: string) => void }) {
  const zone = useDropZone(dnd, { id, items: cards });
  return (
    <ul ref={zone.ref} data-zone={id} data-operation={zone.operation ?? undefined} className="e2e-zone e2e-column" aria-label={id}>
      {cards.map((card) => (
        <Card key={card} dnd={dnd} id={card} selected={selected.has(card)} toggle={toggle} />
      ))}
    </ul>
  );
}

function Board() {
  const [columns, setColumns] = useState<Columns>(BOARD);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const chosen = useRef(selected);
  chosen.current = selected;
  const plugins = useMemo(() => [boardZones(), operations<Op>(["move", "copy"]), selection(() => chosen.current)] as const, []);
  const dnd = useDnd({
    plugins,
    label,
    preview: clonePreview,
    policy: altCopies,
    onDrop: (result) => {
      setColumns((current) => applyBoard(current, result));
      setSelected(new Set());
    },
  });
  const toggle = (id: string): void =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <>
      {Object.entries(columns).map(([id, cards]) => (
        <Column key={id} dnd={dnd} id={id} cards={cards} selected={selected} toggle={toggle} />
      ))}
      <output data-state-text="">{boardText(columns)}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<Board />);
}
