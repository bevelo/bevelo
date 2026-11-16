import { useCallback, useEffect, useLayoutEffect, useRef, useState, type JSX } from "react";
import {
  applyBoardMove,
  containerAt,
  createDragController,
  createDragSpace,
  insertionFor,
} from "@ui-kit/dnd";
import type {
  BoardMove,
  BoardState,
  Container,
  DragController,
  DragLifecycleEvent,
  DragSnapshot,
  DragSpace,
  PlanEntry,
  Point,
  Rect,
} from "@ui-kit/dnd";
import { closestCenter } from "@ui-kit/dnd";
import { createStage } from "@ui-kit/motion";
import type { Stage, Track } from "@ui-kit/motion";
import { createFrameLoop } from "@ui-kit/runtime";
import type { FrameLoop } from "@ui-kit/runtime";
import type { Experiment } from "../types";

// A board: several containers, one drag.
//
// The controller owns the gesture, but its plan is a single list — it measures every card in
// registration order and answers "which card is the drag over", which is the wrong question
// for a board. The board's questions are the pure multi-container ones, and this example asks
// them of measured rects:
//
//   containerAt(containers, point)     which column the pointer's card is over
//   insertionFor(container, point, ...)  which slot inside it the card would take
//   applyBoardMove(state, move, id)     what the containers look like after the drop
//
// Nothing here re-implements those; the only board-specific maths left is the gap: which cards
// move aside while the drag is in flight, and by how much (the column's own measured pitch).

interface Column {
  readonly id: string;
  readonly title: string;
  readonly cards: readonly string[];
}

const SEED: readonly Column[] = [
  { id: "backlog", title: "Backlog", cards: ["Session model", "Empty states", "Board layout"] },
  { id: "progress", title: "In progress", cards: ["Plan builder", "Keyboard sensor"] },
  { id: "done", title: "Done", cards: ["Registry", "Controller", "Collision"] },
];

interface CardRig {
  readonly element: Element;
  readonly stage: Stage;
  readonly x: Track;
  readonly y: Track;
}

/** What the view needs of a drag: which card is up, and which column is under it. */
interface Live {
  readonly activeId: string;
  readonly fromColumn: string;
  readonly targetColumn: string | undefined;
  readonly targetIndex: number;
}

const ZERO_RECT: Rect = { x: 0, y: 0, width: 0, height: 0 };

/** The containers, as rectangles and items, measured through the same registry the drag uses. */
function containersNow(registry: DragSpace, columns: readonly Column[]): readonly Container[] {
  return columns.map((column) => ({
    id: column.id,
    rect: registry.rectOf(column.id) ?? ZERO_RECT,
    items: column.cards.map((id, index) => ({
      id,
      index,
      rect: registry.rectOf(id) ?? ZERO_RECT,
    })),
  }));
}

/** The gap between two cards in one column, read from the column's own measurements. */
function pitchOf(rects: readonly Rect[]): number {
  const ordered = [...rects].sort((first, second) => first.y - second.y);
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    if (previous !== undefined && current !== undefined) {
      const gap = current.y - previous.y;
      if (gap > 1) return gap;
    }
  }
  const first = ordered[0];
  return first === undefined ? 64 : first.height + 8;
}

/**
 * Which cards open a gap, and by how much.
 *
 * This is the one board fact the single-list plan cannot answer, because it is per column:
 * a card moves aside only if it sits after the insertion slot in the column the pointer is
 * over, and a card in the column the drag left closes the gap it made. The size of the step
 * is the column's measured pitch, so a different line-height or gap needs no second constant.
 */
function boardPlan(input: {
  readonly registry: DragSpace;
  readonly columns: readonly Column[];
  readonly activeId: string;
  readonly fromColumn: string;
  readonly targetColumn: string | undefined;
  readonly targetIndex: number;
}): ReadonlyMap<string, PlanEntry> {
  const plan = new Map<string, PlanEntry>();
  const { activeId, fromColumn, targetColumn, targetIndex } = input;
  for (const column of input.columns) {
    const rects: Rect[] = [];
    for (const card of column.cards) {
      const rect = input.registry.rectOf(card);
      if (rect !== undefined) rects.push(rect);
    }
    const pitch = pitchOf(rects);
    const activeIndex = column.cards.indexOf(activeId);
    for (let index = 0; index < column.cards.length; index += 1) {
      const card = column.cards[index];
      if (card === undefined || card === activeId) continue;
      let shift = 0;
      if (column.id === targetColumn) {
        if (fromColumn === targetColumn && activeIndex >= 0) {
          // Same column: the rows between the old slot and the new one move one slot, and
          // nothing moves when the drop lands back where it started (or one slot later,
          // which the move resolves to the same place).
          if (activeIndex < targetIndex && index > activeIndex && index < targetIndex) {
            shift = -pitch;
          } else if (activeIndex > targetIndex && index >= targetIndex && index < activeIndex) {
            shift = pitch;
          }
        } else if (index >= targetIndex) {
          // A card arriving from another column pushes everything from the slot down.
          shift = pitch;
        }
      } else if (column.id === fromColumn && fromColumn !== targetColumn && activeIndex >= 0) {
        // The card left this column, so the cards after it close the gap it made.
        if (index > activeIndex) shift = -pitch;
      }
      if (shift !== 0) plan.set(card, { x: 0, y: shift });
    }
  }
  return plan;
}

function Demo(): JSX.Element {
  const [columns, setColumns] = useState<readonly Column[]>(SEED);
  const [live, setLive] = useState<Live | null>(null);

  const board = useRef<HTMLDivElement | null>(null);
  const frame = useRef<FrameLoop | null>(null);
  const space = useRef<DragSpace | null>(null);
  const controller = useRef<DragController | null>(null);
  const rigs = useRef(new Map<string, CardRig>());
  const targets = useRef<ReadonlyMap<string, PlanEntry>>(new Map());
  const detach = useRef(new Map<string, () => void>());
  const registered = useRef("");
  // The last resolved target, for the drop: the pointer may have left every column by the
  // time the release lands, and the last valid slot is what a board commits.
  const target = useRef<Live | null>(null);
  // The board state the event handler reads, so the handler itself never has to be rebuilt.
  const columnsRef = useRef<readonly Column[]>(columns);
  columnsRef.current = columns;

  const loop = (): FrameLoop => {
    const current = frame.current;
    if (current !== null) return current;
    const created = createFrameLoop();
    frame.current = created;
    return created;
  };

  const applyOffsets = useCallback(
    (snapshot: DragSnapshot, plan: ReadonlyMap<string, PlanEntry>): void => {
      const next = new Map<string, PlanEntry>(plan);
      const activeId = snapshot.activeId;
      if (activeId !== undefined) next.set(activeId, { x: snapshot.delta.x, y: snapshot.delta.y });
      targets.current = next;
      for (const [id, rig] of rigs.current) {
        if (id === activeId) {
          rig.x.jump(snapshot.delta.x);
          rig.y.jump(snapshot.delta.y);
          rig.stage.flush();
          continue;
        }
        rig.stage.request();
      }
    },
    [],
  );

  const snapHome = useCallback((): void => {
    targets.current = new Map();
    for (const rig of rigs.current.values()) {
      rig.x.jump(0);
      rig.y.jump(0);
      rig.stage.flush();
    }
  }, []);

  const releaseHome = useCallback((): void => {
    targets.current = new Map();
    for (const rig of rigs.current.values()) rig.stage.request();
  }, []);

  /** Mirrors only a changed target into React: a pointermove must not render the board. */
  const publish = useCallback((next: Live | null): void => {
    setLive((previous) => {
      if (previous === null || next === null) return next === null && previous === null ? previous : next;
      if (
        previous.activeId === next.activeId &&
        previous.fromColumn === next.fromColumn &&
        previous.targetColumn === next.targetColumn &&
        previous.targetIndex === next.targetIndex
      ) {
        return previous;
      }
      return next;
    });
  }, []);

  /** The column a card is in, from the host's board state. */
  const onEvent = useCallback(
    (event: DragLifecycleEvent): void => {
      const registry = space.current;
      const snapshot = event.snapshot;
      const activeId = snapshot.activeId;
      switch (event.type) {
        case "start":
        case "move":
        case "over": {
          if (registry === null || activeId === undefined) return;
          const activeRect = registry.rectOf(activeId);
          if (activeRect === undefined) return;
          // The pointer is the card's centre plus the drag's delta: the collision the
          // controller runs is rect-to-rect, but a board asks "where is the finger", and the
          // card under it is the one the host is moving.
          const point: Point = {
            x: activeRect.x + activeRect.width / 2 + snapshot.delta.x,
            y: activeRect.y + activeRect.height / 2 + snapshot.delta.y,
          };
          const currentColumns = columnsRef.current;
          const containers = containersNow(registry, currentColumns);
          const under = containerAt(containers, point);
          const fromColumn = columnOf(currentColumns, activeId);
          if (fromColumn === undefined) return;
          const next: Live = {
            activeId,
            fromColumn,
            targetColumn: under?.id,
            targetIndex: under === undefined ? 0 : insertionFor(under, point, "vertical").index,
          };
          target.current = next;
          publish(next);
          applyOffsets(
            snapshot,
            boardPlan({
              registry,
              columns: currentColumns,
              activeId,
              fromColumn,
              targetColumn: next.targetColumn,
              targetIndex: next.targetIndex,
            }),
          );
          return;
        }
        case "end": {
          const resolved = target.current;
          const registryNow = space.current;
          if (resolved !== null && registryNow !== null && resolved.targetColumn !== undefined) {
            const currentColumns = columnsRef.current;
            const containers = containersNow(registryNow, currentColumns);
            const origin = containers.find((container) => container.id === resolved.fromColumn);
            const fromIndex = origin?.items.find((item) => item.id === resolved.activeId)?.index;
            if (fromIndex !== undefined) {
              const move: BoardMove = {
                from: { containerId: resolved.fromColumn, index: fromIndex },
                to: { containerId: resolved.targetColumn, index: resolved.targetIndex },
              };
              const state: BoardState = {
                containers,
                active: { id: resolved.activeId, containerId: resolved.fromColumn },
                over: { containerId: resolved.targetColumn, index: resolved.targetIndex },
              };
              // The engine's board policy returns the containers after the move; the host
              // only gives them ids and titles back. Rejected alternative: hand-rolled array
              // surgery, which is where the same-column index adjustment gets forgotten.
              const applied = applyBoardMove(state, move, resolved.activeId);
              setColumns(
                applied.map((container) => ({
                  id: container.id,
                  title: titleOf(currentColumns, container.id),
                  cards: container.items.map((item) => item.id),
                })),
              );
            }
          }
          target.current = null;
          snapHome();
          controller.current?.settle();
          publish(null);
          return;
        }
        case "cancel": {
          target.current = null;
          releaseHome();
          publish(null);
          return;
        }
      }
    },
    [applyOffsets, publish, releaseHome, snapHome],
  );

  useLayoutEffect(() => {
    const loopFrame = loop();
    const registry = createDragSpace();
    const drag = createDragController({
      space: registry,
      frame: loopFrame,
      // A board has no single axis: the nearest card or column in either direction is the
      // honest answer to "what is the drag over".
      collision: closestCenter,
      activation: { distance: 4 },
      onEvent,
    });
    space.current = registry;
    controller.current = drag;
    return () => {
      controller.current = null;
      space.current = null;
      for (const stop of detach.current.values()) stop();
      detach.current.clear();
      registered.current = "";
      drag.dispose();
      registry.dispose();
      loopFrame.dispose();
      frame.current = null;
      for (const rig of rigs.current.values()) rig.stage.dispose();
      rigs.current.clear();
    };
  }, [onEvent]);

  useEffect(() => {
    const registry = space.current;
    const drag = controller.current;
    const element = board.current;
    if (registry === null || drag === null || element === null) return;

    const cardElements = new Map<string, Element>();
    const columnElements = new Map<string, Element>();
    for (const column of columns) {
      const columnElement = element.querySelector('[data-column="' + column.id + '"]');
      if (columnElement !== null) columnElements.set(column.id, columnElement);
      for (const card of column.cards) {
        const cardElement = element.querySelector('[data-card="' + card + '"]');
        if (cardElement !== null) cardElements.set(card, cardElement);
      }
    }

    for (const [id, rig] of rigs.current) {
      if (cardElements.get(id) === rig.element) continue;
      rig.stage.dispose();
      rigs.current.delete(id);
    }

    for (const [id, card] of cardElements) {
      if (rigs.current.has(id)) continue;
      const stage = createStage(card, { frame: loop(), name: "kanban:" + id });
      const x = stage.track({
        name: "x",
        role: "transform",
        intent: () => targets.current.get(id)?.x ?? 0,
      });
      const y = stage.track({
        name: "y",
        role: "transform",
        intent: () => targets.current.get(id)?.y ?? 0,
      });
      rigs.current.set(id, { element: card, stage, x, y });
    }

    // Columns and cards are both droppables: a column gives the drag a container to be over
    // when the pointer is in its empty space, a card gives it the container the card belongs
    // to. Registration order is the board's order, so a commit is a re-register.
    const signature = columns
      .map((column) => column.id + "[" + column.cards.join(",") + "]")
      .join("|");
    if (signature === registered.current) return;
    for (const stop of detach.current.values()) stop();
    detach.current.clear();

    for (const column of columns) {
      const columnElement = columnElements.get(column.id);
      if (columnElement === undefined) continue;
      const unregister = registry.registerDroppable({
        id: column.id,
        element: columnElement,
        containerId: column.id,
      });
      detach.current.set("column:" + column.id, unregister);
    }
    for (const column of columns) {
      for (const card of column.cards) {
        const cardElement = cardElements.get(card);
        if (cardElement === undefined) continue;
        const node = { id: card, element: cardElement };
        const unregisterDraggable = registry.registerDraggable(node);
        const unregisterDroppable = registry.registerDroppable({
          id: card,
          element: cardElement,
          containerId: column.id,
        });
        const stop = drag.attach(node);
        detach.current.set(card, () => {
          stop();
          unregisterDraggable();
          unregisterDroppable();
        });
      }
    }
    registered.current = signature;
    registry.invalidate();
  });

  const counts = columns.map((column) => column.title + " " + String(column.cards.length)).join(" · ");
  const readout =
    live === null
      ? counts + " · drag a card to another column"
      : live.targetColumn === undefined
        ? "outside every column — releasing puts it back"
        : "over " + titleOf(columns, live.targetColumn) + " · slot " + String(live.targetIndex + 1);

  return (
    <div data-example="dnd-kanban">
      <p data-slot="readout">{readout}</p>
      <div data-slot="board" ref={board}>
        {columns.map((column) => (
          <section
            key={column.id}
            data-column={column.id}
            data-slot="column"
            data-over={
              live !== null && live.targetColumn === column.id && live.fromColumn !== column.id
                ? ""
                : undefined
            }
          >
            <h3 data-slot="column-title">
              {column.title}
              <span data-slot="count">{column.cards.length}</span>
            </h3>
            {column.cards.map((card) => (
              <article
                key={card}
                data-card={card}
                data-slot="dnd-card"
                data-dragging={live !== null && live.activeId === card ? "" : undefined}
              >
                <span data-slot="card-title">{card}</span>
                <span data-slot="card-meta">{column.id}</span>
              </article>
            ))}
            {column.cards.length === 0 ? (
              <p data-slot="empty">drop a card here</p>
            ) : null}
          </section>
        ))}
      </div>
    </div>
  );
}

/** The column a card currently belongs to, from the host's board state. */
function columnOf(columns: readonly Column[], card: string): string | undefined {
  for (const column of columns) {
    if (column.cards.includes(card)) return column.id;
  }
  return undefined;
}

/** A column's title by id, so the state keeps titles while the engine moves cards. */
function titleOf(columns: readonly Column[], id: string): string {
  for (const column of columns) {
    if (column.id === id) return column.title;
  }
  return id;
}

export const experiment: Experiment = {
  id: "dnd-kanban",
  group: "dnd",
  title: "A board: several containers, one drag",
  blurb:
    "Three columns and one controller; the column under the pointer opens a gap at the slot the card would take.",
  tryThis: [
    "Drag a card into another column and watch that column highlight",
    "Drag a card to the top or bottom of its own column — the gap opens where it would land",
    "Release: the board commits through applyBoardMove, not through array surgery",
    "Drop a card outside every column; it springs home",
  ],
  uses: ["containerAt", "insertionFor", "applyBoardMove", "createDragController"],
  Component: Demo,
};
