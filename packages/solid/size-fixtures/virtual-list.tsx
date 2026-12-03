import { For, createSignal } from "solid-js";
import { createVirtualItems } from "../src/virtual";

interface Message {
  readonly id: string;
  readonly text: string;
}

export default function VirtualList(props: { messages: readonly Message[] }) {
  const [scroller, setScroller] = createSignal<HTMLDivElement>();
  const list = createVirtualItems(() => ({
    scroller: () => scroller() ?? null,
    count: props.messages.length,
    key: (index) => props.messages[index]!.id,
    estimate: 48,
    anchor: "end",
  }));
  return (
    <div ref={setScroller} style={{ overflow: "auto", "overflow-anchor": "none", height: "100%" }}>
      <div style={{ position: "relative", height: `${list.total()}px` }}>
        <For each={list.rows()}>
          {(row) => (
            <div
              ref={list.measure}
              data-key={row.key}
              style={{ position: "absolute", width: "100%", transform: `translateY(${row.start()}px)` }}
            >
              {props.messages[row.index()]?.text}
            </div>
          )}
        </For>
      </div>
    </div>
  );
}
