// A windowed list on @tanstack/react-virtual the way a production app builds one: measured rows of
// varying height keyed by id.

import { useRef } from "react";
import type { JSX } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

export function List({ rows }: { rows: readonly { id: string; text: string }[] }): JSX.Element {
  const scroller = useRef<HTMLDivElement>(null);
  const list = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    getItemKey: (i) => rows[i]!.id,
    estimateSize: () => 32,
    overscan: 6,
    initialRect: { width: 600, height: 400 },
  });
  return (
    <div ref={scroller} style={{ overflow: "auto", overflowAnchor: "none", height: 400 }}>
      <div style={{ height: list.getTotalSize(), position: "relative" }}>
        {list.getVirtualItems().map((item) => (
          <div
            key={item.key}
            data-index={item.index}
            ref={list.measureElement}
            style={{ position: "absolute", insetInline: 0, transform: `translateY(${item.start}px)` }}
          >
            {rows[item.index]!.text}
          </div>
        ))}
      </div>
    </div>
  );
}
