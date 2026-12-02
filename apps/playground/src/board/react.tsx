import "./board.css";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  SortableBoardStrictAnnouncer,
  SortableBoardStrictContainer,
  SortableBoardStrictEmpty,
  SortableBoardStrictInstructions,
  SortableBoardStrictItem,
  SortableBoardStrictRoot,
} from "@bevelo/react/sortable-board-strict";
import { createDragMotion } from "@bevelo/motion";
import { demoFlags } from "./flags";

type Board = readonly { readonly id: string; readonly items: readonly string[] }[];

const INITIAL: Board = [
  { id: "todo", items: Array.from({ length: 8 }, (_, index) => "r-task-" + String(index + 1)) },
  { id: "doing", items: [] },
  { id: "done", items: ["r-ship", "r-review"] },
];

function Columns({ board, generation }: { readonly board: Board; readonly generation: number }) {
  return (
    <>
      {board.map((column) => (
        <SortableBoardStrictContainer key={column.id + ":" + String(generation)} containerId={column.id} className="board-column" aria-label={column.id}>
          <SortableBoardStrictEmpty containerId={column.id} className="board-empty">Drop here</SortableBoardStrictEmpty>
          {column.items.map((item, index) => (
            <SortableBoardStrictItem key={item} containerId={column.id} index={index} className="board-card">
              {item}
            </SortableBoardStrictItem>
          ))}
        </SortableBoardStrictContainer>
      ))}
    </>
  );
}

function Board() {
  const flags = demoFlags();
  const [log, setLog] = useState<string>("");
  const [board, setBoard] = useState<Board>(INITIAL);
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    if (!flags.remount) return;
    const timer = setInterval(() => setGeneration((value) => value + 1), 400);
    return () => clearInterval(timer);
  }, [flags.remount]);
  const change = (next: Board): void => {
    setLog(JSON.stringify(next));
    if (flags.controlled && !flags.frozen) setBoard(next);
  };
  const motion = flags.motion === undefined ? undefined : createDragMotion({ feel: flags.motion });
  const shared = {
    ...(motion === undefined ? {} : { motion }),
    ...(flags.reduced ? { reducedMotion: true } : {}),
    label: "React board",
    ...(motion === undefined ? { settleDurationMs: 180 } : {}),
    autoScroll: true,
    className: "board",
    dir: flags.rtl ? "rtl" : undefined,
    "data-board": "react",
    onBoardChange: change,
    ...(flags.delay > 0 ? { activationDelayMs: flags.delay, activationDelayTolerance: 6 } : {}),
  };
  return (
    <div>
      {flags.controlled ? (
        <SortableBoardStrictRoot {...shared} containers={board}>
          <Columns board={board} generation={generation} />
          <SortableBoardStrictInstructions />
          <SortableBoardStrictAnnouncer data-announcer="react" />
        </SortableBoardStrictRoot>
      ) : (
        <SortableBoardStrictRoot {...shared} defaultContainers={INITIAL}>
          {(state: Record<string, unknown>) => (
            <>
              <Columns board={state["value"] as Board} generation={generation} />
              <SortableBoardStrictInstructions />
              <SortableBoardStrictAnnouncer data-announcer="react" />
            </>
          )}
        </SortableBoardStrictRoot>
      )}
      <pre className="board-log" data-log="react">{log}</pre>
    </div>
  );
}

export function mountReactBoard(root: HTMLElement): void {
  createRoot(root).render(<Board />);
}
