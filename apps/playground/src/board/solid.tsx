import { createSignal, For, onCleanup } from "solid-js";
import { render } from "solid-js/web";
import {
  SortableBoardStrictAnnouncer,
  SortableBoardStrictContainer,
  SortableBoardStrictEmpty,
  SortableBoardStrictInstructions,
  SortableBoardStrictItem,
  SortableBoardStrictRoot,
} from "../../../../packages/solid/src/sortable-board-strict";
import { createDragMotion } from "@bevelo/motion";
import { demoFlags } from "./flags";

type Board = readonly { readonly id: string; readonly items: readonly string[] }[];

const INITIAL: Board = [
  { id: "todo", items: Array.from({ length: 8 }, (_, index) => "s-task-" + String(index + 1)) },
  { id: "doing", items: [] },
  { id: "done", items: ["s-ship", "s-review"] },
];

function Columns(props: { readonly board: Board }) {
  return (
    <For each={props.board}>
      {(column) => (
        <SortableBoardStrictContainer containerId={column.id} class="board-column" aria-label={column.id}>
          <SortableBoardStrictEmpty containerId={column.id} class="board-empty">Drop here</SortableBoardStrictEmpty>
          <For each={column.items}>
            {(item, index) => (
              <SortableBoardStrictItem containerId={column.id} index={index()} class="board-card">
                {item}
              </SortableBoardStrictItem>
            )}
          </For>
        </SortableBoardStrictContainer>
      )}
    </For>
  );
}

function Board() {
  const flags = demoFlags();
  const [log, setLog] = createSignal("");
  const [board, setBoard] = createSignal<Board>(INITIAL);
  if (flags.remount) {
    // Fresh column objects make <For> rebuild every column, as a host refetching its data does.
    const timer = setInterval(() => setBoard((current) => current.map((column) => ({ ...column }))), 400);
    onCleanup(() => clearInterval(timer));
  }
  const change = (next: Board): void => {
    setLog(JSON.stringify(next));
    if (flags.controlled && !flags.frozen) setBoard(next);
  };
  const motion = flags.motion === undefined ? undefined : createDragMotion({ feel: flags.motion });
  const delay = {
    ...(flags.delay > 0 ? { activationDelayMs: flags.delay, activationDelayTolerance: 6 } : {}),
    ...(motion === undefined ? { settleDurationMs: 180 } : { motion }),
    ...(flags.reduced ? { reducedMotion: true } : {}),
  };
  return (
    <div>
      {flags.controlled ? (
        <SortableBoardStrictRoot
          containers={board()}
          label="Solid board"
          autoScroll
          class="board"
          dir={flags.rtl ? "rtl" : undefined}
          data-board="solid"
          onBoardChange={change}
          {...delay}
        >
          <Columns board={board()} />
          <SortableBoardStrictInstructions />
          <SortableBoardStrictAnnouncer data-announcer="solid" />
        </SortableBoardStrictRoot>
      ) : (
        <SortableBoardStrictRoot
          defaultContainers={INITIAL}
          label="Solid board"
          autoScroll
          class="board"
          dir={flags.rtl ? "rtl" : undefined}
          data-board="solid"
          onBoardChange={change}
          {...delay}
        >
          {(state: Record<string, unknown>) => (
            <>
              <Columns board={state["value"] as Board} />
              <SortableBoardStrictInstructions />
              <SortableBoardStrictAnnouncer data-announcer="solid" />
            </>
          )}
        </SortableBoardStrictRoot>
      )}
      <pre class="board-log" data-log="solid">{log()}</pre>
    </div>
  );
}

export function mountSolidBoard(root: HTMLElement): void {
  render(() => <Board />, root);
}
