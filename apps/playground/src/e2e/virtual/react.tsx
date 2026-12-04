import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useVirtualizer } from "@bevelo/react/virtual";
import { HEADER, ROW_ESTIMATE, ROWS, rowKey, rowSize } from "../shared";

const ALIGNS = ["start", "center", "end"] as const;
const STICKY = [0];

function List() {
  const scroller = useRef<HTMLDivElement | null>(null);
  const [tall, setTall] = useState(false);
  const list = useVirtualizer({
    scroller: () => scroller.current,
    count: ROWS + 1,
    key: rowKey,
    estimate: ROW_ESTIMATE,
    sticky: STICKY,
    padding: { start: HEADER },
  });
  return (
    <>
      <div>
        {ALIGNS.map((align) => (
          <button key={align} type="button" data-scroll-to="5000" data-align={align} onClick={() => list.scrollToIndex(5000, { align })}>
            5000 {align}
          </button>
        ))}
        <button type="button" data-action="grow" onClick={() => setTall((value) => !value)}>
          Grow row 2
        </button>
      </div>
      <div ref={scroller} data-scroller="" className="e2e-viewport" tabIndex={0}>
        <div className="e2e-spacer" style={{ height: list.total }}>
          {list.items.map((row) => (
            <div
              key={row.key}
              ref={list.measure}
              data-key={row.key}
              data-index={row.index}
              data-size={rowSize(row.index)}
              data-tall={row.index === 2 && tall ? "" : undefined}
              className="e2e-vrow"
              style={row.sticky ? undefined : { top: row.start }}
            >
              {row.key}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<List />);
}
