import { createSignal, For } from "solid-js";
import { render } from "solid-js/web";
import { createVirtualItems } from "@bevelo/solid/virtual";
import { HEADER, ROW_ESTIMATE, ROWS, rowKey, rowSize } from "../shared";

const ALIGNS = ["start", "center", "end"] as const;
const STICKY = [0];

function List() {
  const [scroller, setScroller] = createSignal<HTMLElement | null>(null);
  const [tall, setTall] = createSignal(false);
  const list = createVirtualItems(() => ({
    scroller: () => scroller(),
    count: ROWS + 1,
    key: rowKey,
    estimate: ROW_ESTIMATE,
    sticky: STICKY,
    padding: { start: HEADER },
  }));
  return (
    <>
      <div>
        <For each={ALIGNS}>
          {(align) => (
            <button type="button" data-scroll-to="5000" data-align={align} onClick={() => list.scrollToIndex(5000, { align })}>
              5000 {align}
            </button>
          )}
        </For>
        <button type="button" data-action="grow" onClick={() => setTall((value) => !value)}>
          Grow row 2
        </button>
      </div>
      <div ref={setScroller} data-scroller="" class="e2e-viewport" tabIndex={0}>
        <div class="e2e-spacer" style={{ height: list.total() + "px" }}>
          <For each={list.rows()}>
            {(row) => (
              <div
                ref={list.measure}
                data-key={row.key}
                data-index={row.index()}
                data-size={rowSize(row.index())}
                data-tall={row.index() === 2 && tall() ? "" : undefined}
                class="e2e-vrow"
                style={row.sticky() ? undefined : { top: row.start() + "px" }}
              >
                {row.key}
              </div>
            )}
          </For>
        </div>
      </div>
    </>
  );
}

export function mount(root: HTMLElement): void {
  render(() => <List />, root);
}
