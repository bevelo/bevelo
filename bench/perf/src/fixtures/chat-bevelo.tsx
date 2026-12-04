// A chat transcript on the React virtualizer hook: starts at the end, and `prepend` loads older
// history above the view. The virtualizer anchors the view on a key, so the app does nothing else.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { useVirtualizer } from "@bevelo/react/virtual";
import { bench } from "../harness";
import type { Fixture } from "../harness";
import { int, messages } from "../data";
import type { Message } from "../data";

let prepend: () => void = () => {};

function Chat({ initial, page }: { initial: Message[]; page: number }): JSX.Element {
  const [rows, setRows] = useState(initial);
  const scroller = useRef<HTMLDivElement>(null);
  const list = useVirtualizer({
    scroller: () => scroller.current,
    count: rows.length,
    key: (i) => rows[i]!.id,
    estimate: 60,
    overscan: 5,
    anchor: "end",
  });
  prepend = () => flushSync(() => setRows((current) => [...messages(Number(current[0]!.id.slice(1)) - page, Number(current[0]!.id.slice(1))), ...current]));
  useLayoutEffect(() => bench.commit(), []);
  useEffect(() => bench.publish({ count: rows.length }), [rows]);
  return (
    <div ref={scroller} className="scroller">
      <div style={{ height: list.total, position: "relative" }}>
        {list.items.map((item) => (
          <div key={item.key} data-key={item.key} data-row={item.key} ref={list.measure} style={{ transform: `translateY(${item.start}px)`, height: rows[item.index]!.height }}>
            {item.key}
          </div>
        ))}
      </div>
    </div>
  );
}

export const mount: Fixture = (root, params) => {
  createRoot(root).render(<Chat initial={messages(0, int(params, "n", 200))} page={int(params, "page", 50)} />);
  return { prepend: () => prepend() };
};
