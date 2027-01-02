import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useVirtualizer } from "@bevelo/react/virtual";

const ROW = 54;
const INITIAL: readonly string[] = Array.from({ length: 200 }, (_, index) => "row-" + String(index));

function Page() {
  const scroller = useRef<HTMLDivElement | null>(null);
  const element = useRef<HTMLDivElement | null>(null);
  const [keys, setKeys] = useState(INITIAL);
  const list = useVirtualizer({
    scroller: () => scroller.current,
    element: () => element.current,
    count: keys.length,
    key: (index) => keys[index] ?? String(index),
    estimate: ROW,
  });
  return (
    <>
      <button type="button" data-action="prepend" onClick={() => setKeys((now) => ["new-" + String(now.length), ...now])}>
        Add a row on top
      </button>
      <div ref={scroller} data-scroller="" className="e2e-viewport">
        <div data-page-header="" style={{ height: 120 }}>Header</div>
        <div ref={element} className="e2e-spacer" style={{ height: list.total }}>
          {list.items.map((row) => (
            <div key={row.key} ref={list.measure} data-key={row.key} className="e2e-vrow" style={{ top: row.start, height: ROW }}>
              {row.key}
            </div>
          ))}
        </div>
      </div>
      <output data-state-text="">{String(keys.length)}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<Page />);
}
