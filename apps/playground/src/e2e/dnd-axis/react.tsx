import { useState } from "react";
import { createRoot } from "react-dom/client";
import { axisOverlap } from "@bevelo/dnd/axis-overlap";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { applyList, label, listText } from "../shared";

const ITEMS = ["row-1", "row-2", "row-3", "row-4", "row-5"];
const PLUGINS = [axisOverlap()] as const;

function Row({ dnd, id }: { readonly dnd: Dnd<"move">; readonly id: string }) {
  const item = useDragItem(dnd, id);
  return (
    <li ref={item.ref} data-key={id} className="e2e-row">
      <span ref={item.handleRef} {...item.attrs} data-handle="" className="e2e-handle" aria-label={"Move " + id}>
        ⠿
      </span>
      <span>{id}</span>
    </li>
  );
}

function List() {
  const [items, setItems] = useState<readonly string[]>(ITEMS);
  const dnd = useDnd({ plugins: PLUGINS, label, onDrop: (result) => setItems((current) => applyList(current, result)) });
  const zone = useDropZone(dnd, { id: "rows", items });
  return (
    <>
      <ul ref={zone.ref} data-zone="rows" className="e2e-zone">
        {items.map((id) => (
          <Row key={id} dnd={dnd} id={id} />
        ))}
      </ul>
      <output data-state-text="">{listText(items)}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<List />);
}
