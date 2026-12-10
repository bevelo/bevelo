// A sortable list with the opt-in axis-overlap projection, beside the strict list fixture.

import { useEffect, useLayoutEffect, useState } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import { applyListDrop } from "@bevelo/dnd/apply";
import { axisOverlap } from "@bevelo/dnd/axis-overlap";
import { useDnd, useDragItem, useDropZone } from "@bevelo/react/dnd";
import type { Dnd } from "@bevelo/react/dnd";
import { bench } from "../harness";
import type { Fixture } from "../harness";
import { int, keys } from "../data";

const PLUGINS = [axisOverlap()] as const;

function Row({ dnd, id }: { dnd: Dnd<"move">; id: string }): JSX.Element {
  const item = useDragItem(dnd, id);
  return (
    <li ref={item.ref} {...item.attrs} data-row={id} data-dragging={item.dragging || undefined}>
      {id}
    </li>
  );
}

function SortableList({ initial }: { initial: string[] }): JSX.Element {
  const [items, setItems] = useState(initial);
  const dnd = useDnd({
    plugins: PLUGINS,
    onDrop: (result) => setItems((current) => applyListDrop(current, result, { key: (id) => id })),
  });
  const zone = useDropZone(dnd, { id: "list", items });
  useLayoutEffect(() => bench.commit(), []);
  useEffect(() => bench.publish({ list: items }), [items]);
  return (
    <ul ref={zone.ref} className="list">
      {items.map((id) => (
        <Row key={id} dnd={dnd} id={id} />
      ))}
    </ul>
  );
}

export const mount: Fixture = (root, params) => {
  createRoot(root).render(<SortableList initial={keys(int(params, "n", 1000))} />);
  return {};
};
