// A virtualized sortable column: useVirtualizer windows the rows and virtualZones() lets the drag
// target rows that are not mounted.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import { applyListDrop } from "@bevelo/dnd/apply";
import { virtualZones } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone } from "@bevelo/react/dnd";
import type { Dnd } from "@bevelo/react/dnd";
import { useVirtualizer } from "@bevelo/react/virtual";
import { bench } from "../harness";
import type { Fixture } from "../harness";
import { ROW, int, keys } from "../data";

const plugins = [virtualZones()] as const;

function Row({ dnd, id, start }: { dnd: Dnd<"move">; id: string; start: number }): JSX.Element {
  const item = useDragItem(dnd, id);
  return (
    <div ref={item.ref} {...item.attrs} data-key={id} data-row={id} style={{ top: start, height: ROW }}>
      {id}
    </div>
  );
}

function Column({ initial }: { initial: string[] }): JSX.Element {
  const [items, setItems] = useState(initial);
  const scroller = useRef<HTMLDivElement>(null);
  const list = useVirtualizer({ scroller: () => scroller.current, count: items.length, key: (i) => items[i]!, estimate: ROW, overscan: 5 });
  const dnd = useDnd({
    plugins,
    onDrop: (result) => setItems((current) => applyListDrop(current, result, { key: (id) => id })),
  });
  const zone = useDropZone(dnd, { id: "rows", source: list.source });
  useLayoutEffect(() => bench.commit(), []);
  useEffect(() => bench.publish({ list: items }), [items]);
  return (
    <div ref={scroller} className="scroller">
      <div ref={zone.ref} style={{ height: list.total, position: "relative" }}>
        {list.items.map((item) => (
          <Row key={item.key} dnd={dnd} id={item.key} start={item.start} />
        ))}
      </div>
    </div>
  );
}

export const mount: Fixture = (root, params) => {
  createRoot(root).render(<Column initial={keys(int(params, "n", 10000))} />);
  return {};
};
