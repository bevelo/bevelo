// A windowed list on @tanstack/react-virtual, as bench/size/fixtures/react-virtual-list.tsx builds it.
// `variable=1` gives rows of measured, varying height.

import { useLayoutEffect, useRef } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import { useVirtualizer } from "@tanstack/react-virtual";
import { bench } from "../harness";
import type { Fixture } from "../harness";
import { ROW, heightOf, int, keys } from "../data";

function List({ rows, variable }: { rows: readonly string[]; variable: boolean }): JSX.Element {
  const scroller = useRef<HTMLDivElement>(null);
  const list = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    getItemKey: (i) => rows[i]!,
    estimateSize: () => (variable ? 60 : ROW),
    overscan: 5,
  });
  useLayoutEffect(() => bench.commit(), []);
  return (
    <div ref={scroller} className="scroller">
      <div style={{ height: list.getTotalSize(), position: "relative" }}>
        {list.getVirtualItems().map((item) => (
          <div
            key={item.key}
            data-index={item.index}
            data-row={item.key}
            ref={variable ? list.measureElement : undefined}
            style={{ transform: `translateY(${item.start}px)`, height: variable ? heightOf(item.index) : ROW }}
          >
            {rows[item.index]}
          </div>
        ))}
      </div>
    </div>
  );
}

export const mount: Fixture = (root, params) => {
  const rows = keys(int(params, "n", 10000));
  createRoot(root).render(<List rows={rows} variable={params.get("variable") === "1"} />);
  bench.publish({ count: rows.length });
  return {};
};
