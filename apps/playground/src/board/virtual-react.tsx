import "./board.css";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useVirtualizer } from "@ui-kit/react";
import { createDragMotion } from "@ui-kit/motion";
import { demoFlags } from "./flags";
import {
  SortableBoardStrictAnnouncer,
  SortableBoardStrictContainer,
  SortableBoardStrictEmpty,
  SortableBoardStrictInstructions,
  SortableBoardStrictItem,
  SortableBoardStrictRoot,
} from "@ui-kit/react/sortable-board-strict";

type Board = readonly { readonly id: string; readonly items: readonly string[] }[];

const ROW = 44;

const INITIAL: Board = [
  { id: "backlog", items: Array.from({ length: 10_000 }, (_, index) => "b-" + String(index)) },
  { id: "sprint", items: Array.from({ length: 10_000 }, (_, index) => "s-" + String(index)) },
  { id: "shipped", items: [] },
];

const revealers = new Map<string, (index: number) => void>();

function VirtualColumn({ id, items }: { readonly id: string; readonly items: readonly string[] }) {
  const scroller = useRef<HTMLElement | null>(null);
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW,
    overscan: 4,
    getItemKey: (index: number) => items[index] ?? index,
  });
  revealers.set(id, (index) => {
    const element = scroller.current;
    if (index >= items.length && element !== null) element.scrollTop = element.scrollHeight;
    else virtualizer.scrollToIndex(index);
  });
  return (
    <SortableBoardStrictContainer
      containerId={id}
      ref={scroller}
      className="board-column board-virtual"
      aria-label={id}
      data-count={items.length}
    >
      <SortableBoardStrictEmpty containerId={id} className="board-empty">Drop here</SortableBoardStrictEmpty>
      <div style={{ height: virtualizer.getTotalSize() + ROW, position: "relative", flex: "none" }}>
        {virtualizer.getVirtualItems().map((row) => {
          const item = items[row.index];
          if (item === undefined) return null;
          return (
            <SortableBoardStrictItem
              key={item}
              containerId={id}
              index={row.index}
              className="board-card"
              style={{ position: "absolute", top: row.start, left: 0, right: 0, height: ROW - 8, boxSizing: "border-box" }}
            >
              {item}
            </SortableBoardStrictItem>
          );
        })}
      </div>
    </SortableBoardStrictContainer>
  );
}

const FEEL = demoFlags().motion;
const MOTION = FEEL === undefined ? undefined : createDragMotion({ feel: FEEL });

function VirtualBoard() {
  const [board, setBoard] = useState<Board>(INITIAL);
  const [log, setLog] = useState("");
  return (
    <div>
      <SortableBoardStrictRoot
        containers={board}
        label="Virtual board"
        {...(MOTION === undefined ? { settleDurationMs: 150 } : { motion: MOTION })}
        autoScroll
        className="board"
        data-board="virtual"
        onRevealItem={(target: { containerId: string; index: number }) => revealers.get(target.containerId)?.(target.index)}
        onBoardChange={(next: Board) => {
          setBoard(next);
          setLog(next.map((column) => column.id + ":" + String(column.items.length)).join(" "));
        }}
      >
        {board.map((column) => (
          <VirtualColumn key={column.id} id={column.id} items={column.items} />
        ))}
        <SortableBoardStrictInstructions />
        <SortableBoardStrictAnnouncer data-announcer="virtual" />
      </SortableBoardStrictRoot>
      <pre className="board-log" data-log="virtual">{log}</pre>
    </div>
  );
}

export function mountVirtualBoard(root: HTMLElement): void {
  createRoot(root).render(<VirtualBoard />);
}
