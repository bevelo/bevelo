import "./board.css";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { createVirtualizer, type Virtualizer, type VirtualizerOptions, type VirtualSnapshot } from "@bevelo/virtual";
import { springSettle } from "@bevelo/dnd";
import { demoFlags } from "./flags";
import {
  SortableBoardAnnouncer,
  SortableBoardContainer,
  SortableBoardEmpty,
  SortableBoardInstructions,
  SortableBoardItem,
  SortableBoardRoot,
} from "@bevelo/react/sortable";

type Board = readonly { readonly id: string; readonly items: readonly string[] }[];

const ROW = 44;

const INITIAL: Board = [
  { id: "backlog", items: Array.from({ length: 10_000 }, (_, index) => "b-" + String(index)) },
  { id: "sprint", items: Array.from({ length: 10_000 }, (_, index) => "s-" + String(index)) },
  { id: "shipped", items: [] },
];

const EMPTY: VirtualSnapshot = {
  items: [],
  range: { start: 0, end: 0, offset: 0, size: 0, total: 0 },
  total: 0,
  scrolling: false,
  atEnd: true,
};

/** One engine per mount; the layout effect owns it, so a remount gets a fresh one. */
function useVirtualList(options: VirtualizerOptions): VirtualSnapshot & { readonly list: Virtualizer | null } {
  const latest = useRef(options);
  latest.current = options;
  const [list, setList] = useState<Virtualizer | null>(null);
  useLayoutEffect(() => {
    const created = createVirtualizer(latest.current);
    setList(created);
    return () => created.dispose();
  }, []);
  useLayoutEffect(() => list?.update(options));
  const snapshot = useSyncExternalStore(
    (listener) => list?.subscribe(listener) ?? (() => {}),
    () => list?.get() ?? EMPTY,
    () => EMPTY,
  );
  return { ...snapshot, list };
}

/** Each column's virtualizer, the source its drop zone reads every row from. */
const sources = new Map<string, Virtualizer>();

function VirtualColumn({ id, items }: { readonly id: string; readonly items: readonly string[] }) {
  const scroller = useRef<HTMLElement | null>(null);
  const virtualizer = useVirtualList({
    scroller: () => scroller.current,
    count: items.length,
    key: (index) => items[index] ?? String(index),
    estimate: ROW,
    overscan: 4,
  });
  if (virtualizer.list !== null) sources.set(id, virtualizer.list);
  return (
    <SortableBoardContainer
      containerId={id}
      ref={scroller}
      className="board-column board-virtual"
      aria-label={id}
      data-count={items.length}
    >
      <SortableBoardEmpty containerId={id} className="board-empty">Drop here</SortableBoardEmpty>
      <div style={{ height: virtualizer.total + ROW, position: "relative", flex: "none" }}>
        {virtualizer.items.map((row) => {
          const item = items[row.index];
          if (item === undefined) return null;
          return (
            <SortableBoardItem
              key={item}
              containerId={id}
              index={row.index}
              className="board-card"
              style={{ position: "absolute", top: row.start, left: 0, right: 0, height: ROW - 8, boxSizing: "border-box" }}
            >
              {item}
            </SortableBoardItem>
          );
        })}
      </div>
    </SortableBoardContainer>
  );
}

const FEEL = demoFlags().motion;
const MOTION = FEEL === undefined ? undefined : springSettle();

function VirtualBoard() {
  const [board, setBoard] = useState<Board>(INITIAL);
  const [log, setLog] = useState("");
  return (
    <div>
      <SortableBoardRoot
        containers={board}
        label="Virtual board"
        {...(MOTION === undefined ? { settleDurationMs: 150 } : { motion: MOTION })}
        autoScroll
        className="board"
        data-board="virtual"
        sourceFor={(id: string) => sources.get(id)?.source}
        onBoardChange={(next: Board) => {
          setBoard(next);
          setLog(next.map((column) => column.id + ":" + String(column.items.length)).join(" "));
        }}
      >
        {board.map((column) => (
          <VirtualColumn key={column.id} id={column.id} items={column.items} />
        ))}
        <SortableBoardInstructions />
        <SortableBoardAnnouncer data-announcer="virtual" />
      </SortableBoardRoot>
      <pre className="board-log" data-log="virtual">{log}</pre>
    </div>
  );
}

export function mountVirtualBoard(root: HTMLElement): void {
  createRoot(root).render(<VirtualBoard />);
}
