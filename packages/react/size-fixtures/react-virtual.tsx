// A windowed list on the React virtualizer hook.

import { useRef } from "react";
import type { JSX } from "react";
import { useVirtualizer } from "@bevelo/react/virtual";

export function List({ rows }: { rows: readonly { id: string; text: string }[] }): JSX.Element {
  const scroller = useRef<HTMLDivElement>(null);
  const list = useVirtualizer({
    scroller: () => scroller.current,
    count: rows.length,
    key: (i) => rows[i]!.id,
    estimate: 32,
    initialRect: { width: 600, height: 400 },
  });
  return (
    <div ref={scroller} style={{ overflow: "auto", overflowAnchor: "none", height: 400 }}>
      <div style={{ height: list.total, position: "relative" }}>
        {list.items.map((item) => (
          <div
            key={item.key}
            data-key={item.key}
            ref={list.measure}
            style={{ position: "absolute", insetInline: 0, transform: `translateY(${item.start}px)` }}
          >
            {rows[item.index]!.text}
          </div>
        ))}
      </div>
    </div>
  );
}
