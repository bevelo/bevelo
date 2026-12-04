import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useVirtualizer } from "@bevelo/react/virtual";
import { appended, CHAT_INITIAL, grown, older, type Message } from "../shared";

function Chat() {
  const scroller = useRef<HTMLDivElement | null>(null);
  const [messages, setMessages] = useState<readonly Message[]>(CHAT_INITIAL);
  const list = useVirtualizer({
    scroller: () => scroller.current,
    count: messages.length,
    key: (index) => messages[index]?.id ?? String(index),
    estimate: 48,
    anchor: "end",
  });
  return (
    <>
      <div>
        <button type="button" data-action="older" onClick={() => setMessages(older)}>Load older</button>
        <button type="button" data-action="append" onClick={() => setMessages(appended)}>Append</button>
        <button type="button" data-action="grow" onClick={() => setMessages(grown)}>Grow last</button>
      </div>
      <div ref={scroller} data-scroller="" data-axis-anchor="end" className="e2e-viewport">
        <div className="e2e-spacer" style={{ height: list.total }}>
          {list.items.map((row) => (
            <div key={row.key} ref={list.measure} data-key={row.key} className="e2e-message" style={{ top: row.start }}>
              {messages[row.index]?.text}
            </div>
          ))}
        </div>
      </div>
      <output data-state-text="">{String(messages.length)}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<Chat />);
}
