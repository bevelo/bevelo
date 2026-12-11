import { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createCellRange, type CellRangeBehaviour } from "@bevelo/core/interactions";
import { cellBounds, type CellRange } from "@bevelo/core/foundation/cells";
import { frameLoopOf, scrollerOf, startAutoscroll, type Point } from "@bevelo/runtime";
import { useVirtualizer } from "@bevelo/react/virtual";

const ROWS = 1000;
const COLUMNS = 5;
const ROW_HEIGHT = 36;
const rowKey = (index: number): string => "row-" + String(index);

function rangeText(range: CellRange | undefined): string {
  if (range === undefined) return "none";
  const box = cellBounds(range);
  return String(box.top) + ":" + String(box.left) + "-" + String(box.bottom) + ":" + String(box.right);
}

function inRange(range: CellRange | undefined, row: number, column: number): boolean {
  if (range === undefined) return false;
  const box = cellBounds(range);
  return row >= box.top && row <= box.bottom && column >= box.left && column <= box.right;
}

function Grid() {
  const scroller = useRef<HTMLDivElement | null>(null);
  const pointer = useRef<Point | null>(null);
  const behavior = useRef<CellRangeBehaviour | null>(null);
  const [selection, setSelection] = useState<CellRange | undefined>();
  const frame = frameLoopOf(document);
  const list = useVirtualizer({
    scroller: () => scroller.current,
    count: ROWS,
    key: rowKey,
    estimate: ROW_HEIGHT,
    overscan: 2,
    frame,
    initialRect: { width: 620, height: 288 },
  });

  useLayoutEffect(() => {
    const scope = scroller.current;
    if (scope === null) return;
    const range = createCellRange({ change: setSelection, frame });
    behavior.current = range;
    const releaseRange = range.bind(scope);
    const stopAutoscroll = startAutoscroll({
      frame,
      pointer: () => (behavior.current?.anchor() === undefined ? null : pointer.current),
      scrollers: () => [scrollerOf(scope)],
    });
    const trackPointer = (event: PointerEvent): void => {
      pointer.current = { x: event.clientX, y: event.clientY };
      if (behavior.current?.anchor() !== undefined) frame.request();
    };
    const clearPointer = (): void => {
      pointer.current = null;
    };
    document.addEventListener("pointermove", trackPointer, true);
    document.addEventListener("pointerup", clearPointer, true);
    document.addEventListener("pointercancel", clearPointer, true);
    return () => {
      document.removeEventListener("pointermove", trackPointer, true);
      document.removeEventListener("pointerup", clearPointer, true);
      document.removeEventListener("pointercancel", clearPointer, true);
      stopAutoscroll();
      releaseRange();
      range.dispose();
      behavior.current = null;
    };
  }, [frame]);

  return (
    <>
      <output data-cell-range-text="">{rangeText(selection)}</output>
      <div ref={scroller} data-cell-grid="" className="e2e-cell-grid" tabIndex={0}>
        <div className="e2e-cell-grid-spacer" style={{ height: list.total }}>
          {list.items.map((row) => (
            <div key={row.key} ref={list.measure} data-key={row.key} className="e2e-cell-grid-row" style={{ top: row.start }}>
              {Array.from({ length: COLUMNS }, (_, column) => (
                <div
                  key={column}
                  data-row={row.index}
                  data-col={column}
                  data-in-range={inRange(selection, row.index, column) ? "" : undefined}
                  className="e2e-cell-grid-cell"
                >
                  {"r" + String(row.index) + "c" + String(column)}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<Grid />);
}
