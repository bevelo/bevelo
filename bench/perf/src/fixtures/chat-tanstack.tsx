// A chat transcript on @tanstack/react-virtual: starts at the end, and `prepend` loads older history
// above the view. The library has no key anchor, so the app restores the first visible row's
// offset after the prepend commits (the pattern its issue tracker recommends), and the library's
// default size-change adjustment covers rows above the view that measure off their estimate.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { JSX } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { useVirtualizer } from "@tanstack/react-virtual";
import { bench } from "../harness";
import type { Fixture } from "../harness";
import { int, messages } from "../data";
import type { Message } from "../data";

let prepend: () => void = () => {};

function Chat({ initial, page }: { initial: Message[]; page: number }): JSX.Element {
  const [rows, setRows] = useState(initial);
  const scroller = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ key: string; within: number } | null>(null);
  const list = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    getItemKey: (i) => rows[i]!.id,
    estimateSize: () => 60,
    overscan: 5,
  });
  prepend = () => {
    const offset = list.scrollOffset ?? 0;
    const first = list.getVirtualItems().find((item) => item.end > offset);
    if (first !== undefined) anchor.current = { key: String(first.key), within: offset - first.start };
    flushSync(() => setRows((current) => [...messages(Number(current[0]!.id.slice(1)) - page, Number(current[0]!.id.slice(1))), ...current]));
  };
  useLayoutEffect(() => {
    list.scrollToIndex(rows.length - 1, { align: "end" });
    bench.commit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => bench.publish({ count: rows.length }), [rows]);
  useLayoutEffect(() => {
    const kept = anchor.current;
    if (kept === null) return;
    anchor.current = null;
    const index = rows.findIndex((row) => row.id === kept.key);
    const at = list.getOffsetForIndex(index, "start");
    if (at !== undefined) list.scrollToOffset(at[0] + kept.within);
  }, [rows, list]);
  return (
    <div ref={scroller} className="scroller">
      <div style={{ height: list.getTotalSize(), position: "relative" }}>
        {list.getVirtualItems().map((item) => (
          <div
            key={item.key}
            data-index={item.index}
            data-row={item.key}
            ref={list.measureElement}
            style={{ transform: `translateY(${item.start}px)`, height: rows[item.index]!.height }}
          >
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
