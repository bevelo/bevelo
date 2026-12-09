import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { boardZones, clonePreview } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { applyBoard, boardText, label, type Columns } from "../shared";

const INITIAL: Columns = {
  outer: ["outer-1"],
  inner: ["inner-1"],
};

function Card({ dnd, id }: { readonly dnd: Dnd<"move">; readonly id: string }) {
  const item = useDragItem(dnd, id);
  return (
    <div ref={item.ref} data-key={id} className="e2e-row">
      <span ref={item.handleRef} {...item.attrs} data-handle="" className="e2e-handle" aria-label={"Move " + id}>
        ⠿
      </span>
      <span>{id}</span>
    </div>
  );
}

function InnerDropZone({ dnd, cards }: { readonly dnd: Dnd<"move">; readonly cards: readonly string[] }) {
  const zone = useDropZone(dnd, { id: "inner", items: cards });
  return (
    <div ref={zone.ref} data-zone="inner" data-operation={zone.operation ?? undefined} className="e2e-zone e2e-nested-inner" aria-label="inner">
      {cards.map((card) => (
        <Card key={card} dnd={dnd} id={card} />
      ))}
    </div>
  );
}

function OuterDropZone({ dnd, columns }: { readonly dnd: Dnd<"move">; readonly columns: Columns }) {
  const zone = useDropZone(dnd, { id: "outer", items: columns.outer ?? [] });
  return (
    <div ref={zone.ref} data-zone="outer" data-operation={zone.operation ?? undefined} className="e2e-zone e2e-nested-outer" aria-label="outer">
      {(columns.outer ?? []).map((card) => (
        <Card key={card} dnd={dnd} id={card} />
      ))}
      <InnerDropZone dnd={dnd} cards={columns.inner ?? []} />
    </div>
  );
}

function NestedBoard() {
  const [columns, setColumns] = useState<Columns>(INITIAL);
  const plugins = useMemo(() => [boardZones()] as const, []);
  const dnd = useDnd({
    plugins,
    label,
    preview: clonePreview,
    onDrop: (result) => setColumns((current) => applyBoard(current, result)),
  });
  return (
    <>
      <OuterDropZone dnd={dnd} columns={columns} />
      <output data-state-text="">{boardText(columns)}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<NestedBoard />);
}
