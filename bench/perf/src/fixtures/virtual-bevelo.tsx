// A windowed list on the React virtualizer hook. `variable=1` gives rows of measured, varying height.

import { useLayoutEffect, useRef } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import { useVirtualizer } from "@bevelo/react/virtual";
import { bench } from "../harness";
import type { Fixture } from "../harness";
import { ROW, heightOf, int, keys } from "../data";

function List({ rows, variable }: { rows: readonly string[]; variable: boolean }): JSX.Element {
  const scroller = useRef<HTMLDivElement>(null);
  const list = useVirtualizer({
    scroller: () => scroller.current,
    count: rows.length,
    key: (i) => rows[i]!,
    estimate: variable ? 60 : ROW,
    overscan: 5,
  });
  useLayoutEffect(() => bench.commit(), []);
  return (
    <div ref={scroller} className="scroller">
      <div style={{ height: list.total, position: "relative" }}>
        {list.items.map((item) => (
          <div
            key={item.key}
            data-key={item.key}
            data-row={item.key}
            ref={variable ? list.measure : undefined}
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
