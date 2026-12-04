import { useCallback, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { autoscroll, virtualZones } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { useVirtualizer } from "@bevelo/react/virtual";
import { applyList, label, listText, VIRTUAL_KEYS, VIRTUAL_ROW } from "../shared";

const PLUGINS = [virtualZones(), autoscroll()] as const;

function Row({ dnd, id, top, measure }: { readonly dnd: Dnd<"move">; readonly id: string; readonly top: number; readonly measure: (el: Element | null) => void }) {
  const item = useDragItem(dnd, id);
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      measure(el);
      return item.ref(el);
    },
    [measure, item.ref],
  );
  return (
    <div
      ref={ref}
      {...item.attrs}
      data-key={id}
      className="e2e-drag-row"
      style={{ top }}
    >
      {id}
    </div>
  );
}

function Column() {
  const [items, setItems] = useState<readonly string[]>(VIRTUAL_KEYS);
  const scroller = useRef<HTMLDivElement | null>(null);
  const list = useVirtualizer({
    scroller: () => scroller.current,
    count: items.length,
    key: (index) => items[index] ?? String(index),
    estimate: VIRTUAL_ROW,
    overscan: 4,
  });
  const dnd = useDnd({ plugins: PLUGINS, label, onDrop: (result) => setItems((current) => applyList(current, result)) });
  const zone = useDropZone(dnd, { id: "column", source: list.source });
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      scroller.current = el;
      return zone.ref(el);
    },
    [zone.ref],
  );
  return (
    <>
      <div
        ref={ref}
        data-zone="column"
        className="e2e-viewport"
      >
        <div className="e2e-spacer" style={{ height: list.total }}>
          {list.items.map((row) => {
            const id = items[row.index];
            return id === undefined ? null : <Row key={id} dnd={dnd} id={id} top={row.start} measure={list.measure} />;
          })}
        </div>
      </div>
      <output data-state-text="">{listText(items.slice(0, 20))}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<Column />);
}
