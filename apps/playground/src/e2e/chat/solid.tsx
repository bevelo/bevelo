import { createSignal, For } from "solid-js";
import { render } from "solid-js/web";
import { createVirtualItems } from "@bevelo/solid/virtual";
import { appended, CHAT_INITIAL, grown, older, type Message } from "../shared";

function Chat() {
  const [scroller, setScroller] = createSignal<HTMLElement | null>(null);
  const [messages, setMessages] = createSignal<readonly Message[]>(CHAT_INITIAL);
  const list = createVirtualItems(() => {
    const current = messages();
    return {
      scroller: () => scroller(),
      count: current.length,
      key: (index: number) => current[index]?.id ?? String(index),
      estimate: 48,
      anchor: "end" as const,
    };
  });
  const textOf = (key: string): string => messages().find((entry) => entry.id === key)?.text ?? "";
  return (
    <>
      <div>
        <button type="button" data-action="older" onClick={() => setMessages(older)}>Load older</button>
        <button type="button" data-action="append" onClick={() => setMessages(appended)}>Append</button>
        <button type="button" data-action="grow" onClick={() => setMessages(grown)}>Grow last</button>
      </div>
      <div ref={setScroller} data-scroller="" data-axis-anchor="end" class="e2e-viewport">
        <div class="e2e-spacer" style={{ height: list.total() + "px" }}>
          <For each={list.rows()}>
            {(row) => (
              <div ref={list.measure} data-key={row.key} class="e2e-message" style={{ top: row.start() + "px" }}>
                {textOf(row.key)}
              </div>
            )}
          </For>
        </div>
      </div>
      <output data-state-text="">{String(messages().length)}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  render(() => <Chat />, root);
}
