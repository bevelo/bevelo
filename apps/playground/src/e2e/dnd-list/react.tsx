import { useState } from "react";
import { createRoot } from "react-dom/client";
import { autoscroll } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { applyList, label, LIST, listText } from "../shared";

const PLUGINS = [autoscroll()] as const;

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
  const [items, setItems] = useState<readonly string[]>(LIST);
  const dnd = useDnd({ plugins: PLUGINS, label, onDrop: (result) => setItems((current) => applyList(current, result)) });
  const zone = useDropZone(dnd, { id: "list", items });
  return (
    <>
      <ul ref={zone.ref} data-zone="list" className="e2e-zone e2e-scroll">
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
