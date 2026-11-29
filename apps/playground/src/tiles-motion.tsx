// Motion, drag and language tiles filled from the reference sink.
//
// These ten tiles are the ones the reference builds on primitives this kit did
// not have when the sink was ported. Since then the gesture recogniser, the
// multi-container board maths, the reorder helpers, the autoscroll policy, the
// spring animation and the grid engine landed, so almost every demo below is
// composition: a pointer sensor reduced to drag events, one pure helper per
// question, and the kit's motion for the landing. Only the sheet adds something
// new - two pure text conversions, in @ui-kit/core's foundation/cells, because a
// cell range is data rather than interaction and belongs with the other maths.

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import {
  announce,
  cellBounds,
  cellsToText,
  createGridFocus,
  formatNumber,
  hsvToHex,
  hueFromPoint,
  saturationValueFromPoint,
  textToCells,
} from "@ui-kit/core";
import type { CellAddress, CellRange } from "@ui-kit/core";
import { animate, createScheduler, solveSpring } from "@ui-kit/motion";
import type { Driver } from "@ui-kit/motion";
import {
  applyBoardMove,
  computeAutoscroll,
  createGestureRecognizer,
  createPointerSensor,
  draggedPreview,
  measureRects,
  moveAcrossContainers,
  rectContains,
  reorder,
  systemClock,
} from "@ui-kit/dnd";
import type {
  BoardMove,
  BoardState,
  Container,
  PointerSensorState,
  Point,
  Rect,
} from "@ui-kit/dnd";
import type { Tile } from "./tiles";
import "./tiles-motion.css";

/* Shared helpers -----------------------------------------------------------
   Every demo below drags something, so the sensor plumbing is written once: the
   hook feeds a pointer sensor, reports the moments a demo cares about (press,
   activation, move, release), and leaves the meaning of the drag to the demo. */

interface DragHandlers {
  /** How far the pointer travels before a press becomes a drag. */
  readonly activationDistance?: number;
  /** The press was accepted; nothing has been dragged yet. */
  press?: (event: ReactPointerEvent<HTMLElement>) => void;
  /** The press crossed the threshold and is now a drag. */
  activate?: (event: ReactPointerEvent<HTMLElement>) => void;
  /** An active drag moved. */
  move?: (event: ReactPointerEvent<HTMLElement>, at: Point) => void;
  /** The drag ended, whether or not it ever activated. */
  release?: (
    event: ReactPointerEvent<HTMLElement>,
    details: { activated: boolean; canceled: boolean },
  ) => void;
  /** A press that never became a drag: a click, in pointer terms. */
  tap?: (event: ReactPointerEvent<HTMLElement>) => void;
}

interface DragBindings {
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void;
}

/**
 * Runs one pointer drag through the kit's sensor.
 *
 * The handlers are held in a ref so the bindings can stay stable across renders:
 * the elements that spread them are re-rendered on every pointer move, and a new
 * handler identity per frame would make React reattach five listeners per frame
 * for no reason.
 */
function usePointerDrag(handlers: DragHandlers): DragBindings {
  const latest = useRef(handlers);
  latest.current = handlers;
  const distance = handlers.activationDistance ?? 3;
  const sensor = useMemo(
    () => createPointerSensor({ activationDistance: distance, clock: systemClock }),
    [distance],
  );
  const running = useRef<{
    pointerId: number;
    state: PointerSensorState | undefined;
    activated: boolean;
  } | null>(null);

  const end = (event: ReactPointerEvent<HTMLElement>, canceled: boolean): void => {
    const current = running.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    running.current = null;
    sensor(current.state, {
      type: canceled ? "pointercancel" : "pointerup",
      pointerId: event.pointerId,
      at: { x: event.clientX, y: event.clientY },
    });
    if (event.currentTarget.hasPointerCapture?.(event.pointerId) === true) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    latest.current.release?.(event, { activated: current.activated, canceled });
    if (!current.activated && !canceled) {
      latest.current.tap?.(event);
    }
  };

  return {
    onPointerDown: (event) => {
      if (event.button !== 0) {
        return;
      }
      const started = sensor(undefined, {
        type: "pointerdown",
        id: "drag",
        pointerId: event.pointerId,
        at: { x: event.clientX, y: event.clientY },
      });
      running.current = {
        pointerId: event.pointerId,
        state: started.state,
        activated: false,
      };
      event.currentTarget.setPointerCapture?.(event.pointerId);
      latest.current.press?.(event);
    },
    onPointerMove: (event) => {
      const current = running.current;
      if (current === null || current.pointerId !== event.pointerId) {
        return;
      }
      const step = sensor(current.state, {
        type: "pointermove",
        pointerId: event.pointerId,
        at: { x: event.clientX, y: event.clientY },
      });
      current.state = step.state;
      for (const event_ of step.emit ?? []) {
        if (event_.type === "activate") {
          current.activated = true;
          latest.current.activate?.(event);
        }
      }
      if (current.activated) {
        latest.current.move?.(event, { x: event.clientX, y: event.clientY });
      }
    },
    onPointerUp: (event) => end(event, false),
    onPointerCancel: (event) => end(event, true),
  };
}

/** One motion driver per demo, so reduced motion is asked at the moment it runs. */
function useMotionDriver(): Driver {
  return useMemo(
    () => ({
      scheduler: createScheduler(),
      reducedMotion: () =>
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    }),
    [],
  );
}

/** Reorders a keyed list by id, the shape a board's lists take. */
function moveInList<T>(list: readonly T[], from: number, to: number): T[] {
  return reorder(list, from, to);
}

/* motion-board -------------------------------------------------------------
   A three-column board. The pointer path is the kit's multi-container maths:
   the columns are measured into Containers, moveAcrossContainers names the slot
   under the pointer, and applyBoardMove is the only thing that rewrites the
   board, so a pointer drop and a keyboard move cannot disagree about the result. */

const boardColumns = [
  { id: "backlog", title: "Backlog" },
  { id: "week", title: "This week" },
  { id: "done", title: "Done" },
] as const;

type BoardColumnId = (typeof boardColumns)[number]["id"];

const boardCards: Record<string, { title: string; tag: string }> = {
  icons: { title: "Export icons", tag: "Assets" },
  kerning: { title: "Fix kerning", tag: "Type" },
  legend: { title: "Map legend", tag: "Maps" },
  onboarding: { title: "Onboarding v3", tag: "Flows" },
  press: { title: "Press kit", tag: "Brand" },
};

type BoardLists = Record<BoardColumnId, string[]>;

const boardStart: BoardLists = {
  backlog: ["icons", "legend", "onboarding"],
  week: ["kerning"],
  done: ["press"],
};

/** The lists a measured board describes, which is what a drop commits. */
function listsOf(containers: readonly Container[]): BoardLists {
  const next: BoardLists = { backlog: [], week: [], done: [] };
  for (const container of containers) {
    if (container.id === "backlog" || container.id === "week" || container.id === "done") {
      next[container.id] = container.items.map((item) => item.id);
    }
  }
  return next;
}

function columnTitle(id: string): string {
  return boardColumns.find((column) => column.id === id)?.title ?? id;
}

function Board() {
  const [lists, setLists] = useState<BoardLists>(boardStart);
  const [over, setOver] = useState<{ columnId: string; index: number } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [note, setNote] = useState("Drag a card, or focus one and use the arrows");
  const columns = useRef(new Map<string, HTMLElement>());
  const cards = useRef(new Map<string, HTMLElement>());
  const board = useRef<BoardState | null>(null);
  const pending = useRef<BoardMove | null>(null);
  const origin = useRef<{ columnId: string; index: number }>({ columnId: "backlog", index: 0 });
  const start = useRef<Point>({ x: 0, y: 0 });
  const preview = useRef<ReturnType<typeof draggedPreview> | null>(null);
  const draggingRef = useRef<string | null>(null);

  useEffect(() => () => preview.current?.dispose(), []);

  /** Measures the three columns and every card in them into the board maths. */
  const measure = (activeId: string, containerId: string): BoardState => {
    const containers: Container[] = boardColumns.map((column) => {
      const element = columns.current.get(column.id);
      const box = element?.getBoundingClientRect();
      const nodes = element === undefined ? [] : Array.from(element.querySelectorAll<HTMLElement>("[data-card]"));
      const items = measureRects(
        nodes.flatMap((node) => {
          const id = node.dataset.card;
          return id === undefined ? [] : [{ id, element: node }];
        }),
      ).map((item, index) => ({ id: item.id, index, rect: item.rect }));
      const rect: Rect = {
        x: box?.left ?? 0,
        y: box?.top ?? 0,
        width: box?.width ?? 0,
        height: box?.height ?? 0,
      };
      return { id: column.id, rect, items };
    });
    return { containers, active: { id: activeId, containerId }, over: null };
  };

  const moveCard = (
    id: string,
    from: { columnId: BoardColumnId; index: number },
    to: { columnId: BoardColumnId; index: number },
  ): void => {
    const containers: Container[] = boardColumns.map((column) => ({
      id: column.id,
      rect: { x: 0, y: 0, width: 0, height: 0 },
      items: lists[column.id].map((item, index) => ({
        id: item,
        index,
        rect: { x: 0, y: 0, width: 0, height: 0 },
      })),
    }));
    const state: BoardState = {
      containers,
      active: { id, containerId: from.columnId },
      over: null,
    };
    const next = applyBoardMove(
      state,
      { from: { containerId: from.columnId, index: from.index }, to: { containerId: to.columnId, index: to.index } },
      id,
    );
    setLists(listsOf(next));
    const title = boardCards[id]?.title ?? id;
    setNote(title + " to " + columnTitle(to.columnId) + ", position " + String(to.index + 1));
    announce(title + " moved to " + columnTitle(to.columnId) + ", position " + String(to.index + 1));
  };

  /** Where a card is now: its column and index, or undefined if the board lost it. */
  const where = (id: string): { columnId: BoardColumnId; index: number } | undefined => {
    for (const column of boardColumns) {
      const index = lists[column.id].indexOf(id);
      if (index >= 0) {
        return { columnId: column.id, index };
      }
    }
    return undefined;
  };

  const key = (event: ReactKeyboardEvent<HTMLDivElement>, id: string): void => {
    const at = where(id);
    if (at === undefined) {
      return;
    }
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const list = lists[at.columnId];
      const target = at.index + (event.key === "ArrowUp" ? -1 : 1);
      if (target < 0 || target >= list.length) {
        return;
      }
      setLists({ ...lists, [at.columnId]: moveInList(list, at.index, target) });
      const title = boardCards[id]?.title ?? id;
      setNote(title + " " + (event.key === "ArrowUp" ? "up" : "down"));
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const index = boardColumns.findIndex((column) => column.id === at.columnId);
      const next = index + (event.key === "ArrowLeft" ? -1 : 1);
      const target = boardColumns[next];
      if (target === undefined) {
        return;
      }
      const position = Math.min(at.index, lists[target.id].length);
      moveCard(id, at, { columnId: target.id, index: position });
    }
  };

  const drag = usePointerDrag({
    press: (event) => {
      const node = (event.target as HTMLElement).closest<HTMLElement>("[data-card]");
      const id = node?.dataset.card;
      if (node === null || node === undefined || id === undefined) {
        return;
      }
      const at = where(id);
      if (at === undefined) {
        return;
      }
      origin.current = at;
      start.current = { x: event.clientX, y: event.clientY };
      draggingRef.current = id;
      setDragging(id);
      setOver(null);
      pending.current = null;
    },
    activate: () => {
      const id = draggingRef.current;
      if (id === null) {
        return;
      }
      board.current = measure(id, origin.current.columnId);
      const node = cards.current.get(id);
      preview.current?.dispose();
      preview.current = node === undefined ? null : draggedPreview(node, { transform: "translate(0px, 0px)" });
    },
    move: (_event, at) => {
      const state = board.current;
      if (state === null) {
        return;
      }
      const dx = at.x - start.current.x;
      const dy = at.y - start.current.y;
      preview.current?.update("translate(" + String(dx) + "px, " + String(dy) + "px)");
      const target = moveAcrossContainers(state, at);
      if (target === undefined) {
        return;
      }
      board.current = { ...state, over: target.to };
      pending.current = target;
      setOver({ columnId: target.to.containerId, index: target.to.index });
    },
    release: (_event, details) => {
      const id = draggingRef.current;
      board.current = null;
      preview.current?.dispose();
      preview.current = null;
      const target = pending.current;
      pending.current = null;
      if (id !== null && details.activated && target !== null && !details.canceled) {
        const containers: Container[] = boardColumns.map((column) => ({
          id: column.id,
          rect: { x: 0, y: 0, width: 0, height: 0 },
          items: lists[column.id].map((item, index) => ({
            id: item,
            index,
            rect: { x: 0, y: 0, width: 0, height: 0 },
          })),
        }));
        const state: BoardState = {
          containers,
          active: { id, containerId: origin.current.columnId },
          over: target.to,
        };
        const next = listsOf(applyBoardMove(state, target, id));
        setLists(next);
        const title = boardCards[id]?.title ?? id;
        setNote(title + " to " + columnTitle(target.to.containerId) + ", position " + String(target.to.index + 1));
        announce(
          title + " moved to " + columnTitle(target.to.containerId) + ", position " + String(target.to.index + 1),
        );
      }
      draggingRef.current = null;
      setDragging(null);
      setOver(null);
    },
  });

  return (
    <div className="m7-board">
      <div className="m7-columns">
        {boardColumns.map((column) => (
          <section key={column.id} className="m7-column">
            <header className="m7-col-head">
              <span>{column.title}</span>
              <span className="m7-count">{lists[column.id].length}</span>
            </header>
            <div
              className="m7-list"
              data-column={column.id}
              ref={(node) => {
                if (node === null) {
                  columns.current.delete(column.id);
                } else {
                  columns.current.set(column.id, node);
                }
              }}
              onPointerDown={drag.onPointerDown}
              onPointerMove={drag.onPointerMove}
              onPointerUp={drag.onPointerUp}
              onPointerCancel={drag.onPointerCancel}
            >
              {lists[column.id].map((id, index) => (
                <div key={id}>
                  {over !== null && over.columnId === column.id && over.index === index ? (
                    <span className="m7-drop-line" aria-hidden="true" />
                  ) : null}
                  <div
                    className="m7-card"
                    data-card={id}
                    data-dragging={dragging === id ? "true" : undefined}
                    role="button"
                    tabIndex={0}
                    aria-roledescription="draggable card"
                    aria-label={(boardCards[id]?.title ?? id) + ", " + column.title}
                    ref={(node) => {
                      if (node === null) {
                        cards.current.delete(id);
                      } else {
                        cards.current.set(id, node);
                      }
                    }}
                    onKeyDown={(event) => key(event, id)}
                  >
                    <span className="m7-grip" aria-hidden="true">
                      ⠿
                    </span>
                    <span className="m7-card-title">{boardCards[id]?.title ?? id}</span>
                    <span className="m7-card-tag">{boardCards[id]?.tag ?? ""}</span>
                  </div>
                </div>
              ))}
              {over !== null && over.columnId === column.id && over.index === lists[column.id].length ? (
                <span className="m7-drop-line" aria-hidden="true" />
              ) : null}
            </div>
          </section>
        ))}
      </div>
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

/* motion-swipe -------------------------------------------------------------
   Rows that slide aside to reveal their actions. The gesture recogniser decides
   what the release meant (a flick counts even when it is short), and the kit's
   spring settles the row, so a slow drag and a flick land in the same place. */

const inboxRows = [
  { id: "gate", title: "Gate change", meta: "LIS to MAD, 14:20" },
  { id: "invoice", title: "Invoice 204", meta: "180 euro, due Friday" },
  { id: "letter", title: "Harbour letter", meta: "From the marina office" },
];

/** How far a row slides to show its actions. */
const swipeReveal = 118;

function SwipeRows() {
  const [rows, setRows] = useState(inboxRows);
  const [openId, setOpenId] = useState<string | null>(null);
  const [live, setLive] = useState<{ id: string; x: number } | null>(null);
  const [note, setNote] = useState("Swipe a row left, or use the arrows");
  const recognizer = useMemo(() => createGestureRecognizer({ axes: ["left", "right"] }), []);
  const driver = useMotionDriver();
  const gesture = useRef<{ id: string; pointerId: number; startX: number; offset: number } | null>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  const running = useRef<{ stop: () => void } | null>(null);

  useEffect(() => () => running.current?.stop(), []);

  const offsetOf = (id: string): number => (openId === id ? -swipeReveal : 0);

  const settle = (id: string, from: number, to: number): void => {
    running.current?.stop();
    const node = nodes.current.get(id);
    if (node === undefined) {
      setLive(null);
      setOpenId(to < 0 ? id : null);
      return;
    }
    running.current = animate({
      from,
      to,
      spring: { stiffness: 320, damping: 34 },
      driver,
      onUpdate: (value) => {
        node.style.transform = "translateX(" + String(value) + "px)";
      },
      onComplete: () => {
        running.current = null;
        setLive(null);
        setOpenId(to < 0 ? id : null);
      },
    });
  };

  const remove = (id: string, what: string): void => {
    const title = rows.find((row) => row.id === id)?.title ?? id;
    setRows((current) => current.filter((row) => row.id !== id));
    setOpenId(null);
    setNote(what + " " + title);
    announce(what + " " + title);
  };

  const down = (event: ReactPointerEvent<HTMLDivElement>, id: string): void => {
    if (event.button !== 0) {
      return;
    }
    running.current?.stop();
    recognizer.reset();
    recognizer.handle({
      type: "down",
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
    });
    gesture.current = {
      id,
      pointerId: event.pointerId,
      startX: event.clientX,
      offset: offsetOf(id),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setLive({ id, x: offsetOf(id) });
  };

  const move = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = gesture.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    recognizer.handle({
      type: "move",
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
    });
    const raw = current.startX - event.clientX - current.offset;
    // Past the reveal the row keeps moving, but at a quarter of the pointer's
    // travel, so it reads as the end of a track rather than as a stuck row.
    const shown = raw > swipeReveal ? swipeReveal + (raw - swipeReveal) / 4 : raw < 0 ? raw / 4 : raw;
    setLive({ id: current.id, x: -shown });
  };

  const up = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = gesture.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    gesture.current = null;
    const result = recognizer.handle({
      type: "up",
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
    });
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const shown = live?.id === current.id ? -live.x : 0;
    const direction = result !== undefined && result.kind === "swipe" ? result.direction : undefined;
    const open =
      direction === "left" ? true : direction === "right" ? false : shown > swipeReveal / 2;
    settle(current.id, -shown, open ? -swipeReveal : 0);
    setNote(open ? "Actions for " + (rows.find((row) => row.id === current.id)?.title ?? "") : "Swipe a row left, or use the arrows");
  };

  const key = (event: ReactKeyboardEvent<HTMLDivElement>, id: string): void => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      settle(id, offsetOf(id), -swipeReveal);
      setNote("Actions for " + (rows.find((row) => row.id === id)?.title ?? ""));
    } else if (event.key === "ArrowRight" || event.key === "Escape") {
      event.preventDefault();
      settle(id, offsetOf(id), 0);
      setNote("Swipe a row left, or use the arrows");
    }
  };

  return (
    <div className="m7-inbox">
      {rows.length === 0 ? (
        <div className="m7-empty">
          <span>All caught up</span>
          <button
            type="button"
            className="m7-btn"
            onClick={() => {
              setRows(inboxRows);
              setOpenId(null);
              setNote("Swipe a row left, or use the arrows");
            }}
          >
            Restore
          </button>
        </div>
      ) : null}
      {rows.map((row) => (
        <div key={row.id} className="m7-swipe-row" data-open={openId === row.id ? "true" : undefined}>
          <div className="m7-swipe-actions">
            <button
              type="button"
              className="m7-swipe-btn"
              data-kind="archive"
              tabIndex={openId === row.id ? 0 : -1}
              onClick={() => remove(row.id, "Archived")}
            >
              Archive
            </button>
            <button
              type="button"
              className="m7-swipe-btn"
              data-kind="delete"
              tabIndex={openId === row.id ? 0 : -1}
              onClick={() => remove(row.id, "Deleted")}
            >
              Delete
            </button>
          </div>
          <div
            className="m7-swipe-content"
            role="group"
            tabIndex={0}
            aria-label={row.title + ". Swipe left for actions."}
            data-dragging={live?.id === row.id ? "true" : undefined}
            style={{
              transform:
                "translateX(" +
                String(live?.id === row.id ? live.x : offsetOf(row.id)) +
                "px)",
            }}
            ref={(node) => {
              if (node === null) {
                nodes.current.delete(row.id);
              } else {
                nodes.current.set(row.id, node);
              }
            }}
            onPointerDown={(event) => down(event, row.id)}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onKeyDown={(event) => key(event, row.id)}
          >
            <span className="m7-swipe-title">{row.title}</span>
            <span className="m7-swipe-meta">{row.meta}</span>
          </div>
        </div>
      ))}
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

/* motion-color -------------------------------------------------------------
   A saturation and brightness pad with a hue strip. Both mappings are the
   colour picker's own helpers, so a point means the same HSV a drag on the
   component's pad would; only the rendering here is local. */

function ColorPad() {
  const [color, setColor] = useState({ h: 24, s: 0.72, v: 0.86 });
  const pad = useRef<HTMLDivElement | null>(null);
  const hue = useRef<HTMLDivElement | null>(null);
  const holding = useRef<"pad" | "hue" | null>(null);
  const hex = hsvToHex({ h: color.h, s: color.s, v: color.v, a: 1 });

  const pointPad = (clientX: number, clientY: number): void => {
    const box = pad.current?.getBoundingClientRect();
    if (box === undefined) {
      return;
    }
    const next = saturationValueFromPoint({ clientX, clientY }, box);
    setColor((current) => ({ ...current, s: next.s, v: next.v }));
  };

  const pointHue = (clientX: number): void => {
    const box = hue.current?.getBoundingClientRect();
    if (box === undefined) {
      return;
    }
    setColor((current) => ({ ...current, h: hueFromPoint({ clientX }, box) }));
  };

  const keyPad = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? 0.1 : 0.02;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const delta = event.key === "ArrowRight" ? step : -step;
      setColor((current) => ({ ...current, s: Math.min(1, Math.max(0, current.s + delta)) }));
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const delta = event.key === "ArrowUp" ? step : -step;
      setColor((current) => ({ ...current, v: Math.min(1, Math.max(0, current.v + delta)) }));
    }
  };

  const keyHue = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? 10 : 2;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const delta = event.key === "ArrowRight" ? step : -step;
      setColor((current) => ({ ...current, h: (current.h + delta + 360) % 360 }));
    }
  };

  return (
    <div className="m7-color">
      <div className="m7-pad-wrap">
        <div
          className="m7-pad"
          ref={pad}
          aria-hidden="true"
          onPointerDown={(event) => {
            if (event.button !== 0) {
              return;
            }
            holding.current = "pad";
            event.currentTarget.setPointerCapture(event.pointerId);
            pointPad(event.clientX, event.clientY);
          }}
          onPointerMove={(event) => {
            if (holding.current === "pad") {
              pointPad(event.clientX, event.clientY);
            }
          }}
          onPointerUp={(event) => {
            holding.current = null;
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
          }}
        />
        <div
          className="m7-pad-thumb"
          role="slider"
          tabIndex={0}
          aria-label="Saturation and brightness"
          aria-valuetext={"Saturation " + String(Math.round(color.s * 100)) + " percent, brightness " + String(Math.round(color.v * 100)) + " percent"}
          style={{
            left: String(color.s * 100) + "%",
            top: String((1 - color.v) * 100) + "%",
            background: hex,
          }}
          onKeyDown={keyPad}
        />
      </div>
      <div
        className="m7-hue"
        ref={hue}
        role="slider"
        tabIndex={0}
        aria-label="Hue"
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={color.h}
        onKeyDown={keyHue}
        onPointerDown={(event) => {
          if (event.button !== 0) {
            return;
          }
          holding.current = "hue";
          event.currentTarget.setPointerCapture(event.pointerId);
          pointHue(event.clientX);
        }}
        onPointerMove={(event) => {
          if (holding.current === "hue") {
            pointHue(event.clientX);
          }
        }}
        onPointerUp={(event) => {
          holding.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
      >
        <span
          className="m7-hue-thumb"
          aria-hidden="true"
          style={{ left: String((color.h / 360) * 100) + "%", background: hex }}
        />
      </div>
      <div className="m7-color-side">
        <span className="m7-swatch" style={{ background: hex }} />
        <span className="m7-hex">{hex}</span>
        <span className="m7-sv">
          S {Math.round(color.s * 100)} · B {Math.round(color.v * 100)} · H {color.h}
        </span>
      </div>
    </div>
  );
}

/* motion-tags --------------------------------------------------------------
   Drag a label onto the task. The chip itself is the preview (draggedPreview
   moves and restores it), and rectContains answers the only question the demo
   asks: is the pointer on the card. */

const tagLabels = ["Urgent", "Research", "Copy"];

function TagDrop() {
  const [tags, setTags] = useState<string[]>(["Web"]);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [note, setNote] = useState("Drag a label onto the card, or press Enter");
  const card = useRef<HTMLDivElement | null>(null);
  const preview = useRef<ReturnType<typeof draggedPreview> | null>(null);
  const active = useRef<string | null>(null);
  const start = useRef<Point>({ x: 0, y: 0 });
  const isOver = useRef(false);

  useEffect(() => () => preview.current?.dispose(), []);

  const add = (tag: string): void => {
    if (tags.includes(tag)) {
      return;
    }
    setTags([...tags, tag]);
    setNote("Added " + tag);
    announce("Label " + tag + " added");
  };

  const drag = usePointerDrag({
    activationDistance: 4,
    press: (event) => {
      const node = event.currentTarget;
      const tag = node.dataset.tag;
      if (tag === undefined || tags.includes(tag)) {
        return;
      }
      active.current = tag;
      start.current = { x: event.clientX, y: event.clientY };
      setDragging(tag);
    },
    activate: () => {
      if (active.current === null) {
        return;
      }
      setNote("Drop it on the card");
    },
    move: (event, at) => {
      if (active.current === null) {
        return;
      }
      if (preview.current === null) {
        preview.current = draggedPreview(event.currentTarget, {
          transform: "translate(" + String(at.x - start.current.x) + "px, " + String(at.y - start.current.y) + "px)",
        });
      } else {
        preview.current.update(
          "translate(" + String(at.x - start.current.x) + "px, " + String(at.y - start.current.y) + "px)",
        );
      }
      const box = card.current?.getBoundingClientRect();
      const inside = box !== undefined && rectContains(box, at);
      isOver.current = inside;
      setOver(inside);
    },
    release: (_event, details) => {
      preview.current?.dispose();
      preview.current = null;
      if (details.activated && !details.canceled && isOver.current && active.current !== null) {
        add(active.current);
      } else if (!details.activated && !details.canceled && active.current !== null) {
        add(active.current);
      }
      active.current = null;
      isOver.current = false;
      setOver(false);
      setDragging(null);
    },
  });

  return (
    <div className="m7-tags">
      <div className="m7-chips" role="group" aria-label="Labels">
        {tagLabels.map((tag) => (
          <span
            key={tag}
            className="m7-chip"
            data-tag={tag}
            data-used={tags.includes(tag) ? "true" : undefined}
            data-dragging={dragging === tag ? "true" : undefined}
            role="button"
            tabIndex={0}
            aria-disabled={tags.includes(tag) ? true : undefined}
            aria-label={tag + ", drag onto the task or press Enter"}
            {...drag}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                add(tag);
              }
            }}
          >
            <span className="m7-grip" aria-hidden="true">
              ⠿
            </span>
            {tag}
          </span>
        ))}
      </div>
      <div className="m7-task" ref={card} data-over={over ? "true" : undefined}>
        <p className="m7-task-title">Redesign pricing page</p>
        <ul className="m7-task-tags" aria-label="Task labels">
          {tags.map((tag) => (
            <li key={tag} className="m7-task-tag">
              {tag}
              <button
                type="button"
                aria-label={"Remove " + tag}
                onClick={() => {
                  setTags((current) => current.filter((item) => item !== tag));
                  setNote("Removed " + tag);
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

/* motion-lasso -------------------------------------------------------------
   A box on a map. The box is drawn in the stage's own coordinates and the pins
   are measured once on release, so rectContains answers membership per pin; a
   Shift-drag adds to the set instead of replacing it. */

const mapPins = [
  { id: "lumen", name: "Cafe Lumen", x: 14, y: 26 },
  { id: "copper", name: "Copper Kettle", x: 38, y: 14 },
  { id: "dock", name: "Dockside", x: 64, y: 32 },
  { id: "fig", name: "Fig and Bean", x: 26, y: 64 },
  { id: "north", name: "North Pour", x: 54, y: 72 },
  { id: "owl", name: "Night Owl", x: 82, y: 58 },
];

interface LassoBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function PinLasso() {
  const [selected, setSelected] = useState<string[]>(["dock"]);
  const [box, setBox] = useState<LassoBox | null>(null);
  const [note, setNote] = useState("Drag across the map, or Shift-click a pin");
  const surface = useRef<HTMLDivElement | null>(null);
  const pins = useRef(new Map<string, HTMLElement>());
  const drawing = useRef<{ pointerId: number; start: Point; keep: boolean } | null>(null);

  const local = (clientX: number, clientY: number): Point => {
    const origin = surface.current?.getBoundingClientRect();
    return { x: clientX - (origin?.left ?? 0), y: clientY - (origin?.top ?? 0) };
  };

  const boxBetween = (from: Point, to: Point): LassoBox => ({
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    width: Math.abs(to.x - from.x),
    height: Math.abs(to.y - from.y),
  });

  const down = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) {
      return;
    }
    if ((event.target as HTMLElement).closest("[data-pin]") !== null) {
      return;
    }
    const at = local(event.clientX, event.clientY);
    drawing.current = { pointerId: event.pointerId, start: at, keep: event.shiftKey };
    event.currentTarget.setPointerCapture(event.pointerId);
    setBox(null);
    if (!event.shiftKey) {
      setSelected([]);
    }
  };

  const move = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = drawing.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    setBox(boxBetween(current.start, local(event.clientX, event.clientY)));
  };

  const up = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const current = drawing.current;
    if (current === null || current.pointerId !== event.pointerId) {
      return;
    }
    drawing.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const end = local(event.clientX, event.clientY);
    setBox(null);
    const rect = boxBetween(current.start, end);
    if (rect.width < 4 || rect.height < 4) {
      return;
    }
    const hits: string[] = [];
    const origin = surface.current?.getBoundingClientRect();
    for (const [id, node] of pins.current) {
      const bounds = node.getBoundingClientRect();
      const centre: Point = {
        x: bounds.left + bounds.width / 2 - (origin?.left ?? 0),
        y: bounds.top + bounds.height / 2 - (origin?.top ?? 0),
      };
      if (rectContains(rect, centre)) {
        hits.push(id);
      }
    }
    setSelected((previous) => (current.keep ? [...new Set([...previous, ...hits])] : hits));
    setNote(hits.length === 0 ? "Nothing in the box" : String(hits.length) + (hits.length === 1 ? " pin selected" : " pins selected"));
    announce(String(hits.length) + (hits.length === 1 ? " pin selected" : " pins selected"));
  };

  const toggle = (event: ReactPointerEvent<HTMLButtonElement>, id: string): void => {
    event.stopPropagation();
    if (event.shiftKey || event.metaKey || event.ctrlKey) {
      setSelected((previous) => (previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]));
    } else {
      setSelected([id]);
    }
    const name = mapPins.find((pin) => pin.id === id)?.name ?? id;
    setNote(name);
    announce(name + " selected");
  };

  return (
    <div className="m7-map-wrap">
      <div
        className="m7-map"
        ref={surface}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <span className="m7-road" data-road="a" aria-hidden="true" />
        <span className="m7-road" data-road="b" aria-hidden="true" />
        {mapPins.map((pin) => (
          <button
            key={pin.id}
            type="button"
            className="m7-pin"
            data-pin={pin.id}
            data-selected={selected.includes(pin.id) ? "true" : undefined}
            aria-pressed={selected.includes(pin.id)}
            aria-label={pin.name}
            style={{ left: String(pin.x) + "%", top: String(pin.y) + "%" }}
            ref={(node) => {
              if (node === null) {
                pins.current.delete(pin.id);
              } else {
                pins.current.set(pin.id, node);
              }
            }}
            onPointerDown={(event) => toggle(event, pin.id)}
          >
            <span aria-hidden="true">●</span>
          </button>
        ))}
        {box === null ? null : (
          <span
            className="m7-lasso"
            aria-hidden="true"
            style={{
              left: String(box.x) + "px",
              top: String(box.y) + "px",
              width: String(box.width) + "px",
              height: String(box.height) + "px",
            }}
          />
        )}
      </div>
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

/* motion-dates -------------------------------------------------------------
   An event dragged onto a scrolling week. The autoscroll policy says how far the
   strip moves this frame; the demo owns the frame, the scroll and the hit test. */

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const dayCells = Array.from({ length: 14 }, (_, index) => ({
  id: "day-" + String(index + 1),
  label: (weekdays[index % 7] ?? "Mon") + " " + String(index + 9),
}));

function DropOnDate() {
  const [scheduled, setScheduled] = useState<string | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const [note, setNote] = useState("Drag the walkthrough onto a day");
  const strip = useRef<HTMLDivElement | null>(null);
  const chip = useRef<HTMLButtonElement | null>(null);
  const preview = useRef<ReturnType<typeof draggedPreview> | null>(null);
  const start = useRef<Point>({ x: 0, y: 0 });
  const last = useRef<Point>({ x: 0, y: 0 });
  const frame = useRef(0);
  const lastAt = useRef(0);
  const over = useRef<string | null>(null);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const hit = (): void => {
    const node = document.elementFromPoint(last.current.x, last.current.y);
    const day = node === null ? null : node.closest<HTMLElement>("[data-day]");
    const id = day?.dataset.day ?? null;
    if (id !== over.current) {
      over.current = id;
      setOverDay(id);
    }
  };

  function tick(now: number): void {
    const element = strip.current;
    if (element === null) {
      return;
    }
    const bounds = element.getBoundingClientRect();
    const step = computeAutoscroll({
      pointer: last.current,
      viewport: { x: bounds.left, y: bounds.top, width: bounds.width, height: bounds.height },
      now,
      lastAt: lastAt.current,
      threshold: 28,
      maxSpeed: 520,
    });
    if (step !== undefined) {
      element.scrollLeft += step.x;
      hit();
    }
    lastAt.current = now;
    frame.current = requestAnimationFrame(tick);
  }

  const schedule = (id: string): void => {
    const label = dayCells.find((day) => day.id === id)?.label ?? id;
    setScheduled(id);
    setNote("Walkthrough on " + label);
    announce("Walkthrough scheduled on " + label);
    // The scheduled day may be off-screen after an edge scroll, so the strip
    // follows the event the drop just created.
    strip.current
      ?.querySelector<HTMLElement>('[data-day="' + id + '"]')
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  };

  const drag = usePointerDrag({
    activationDistance: 4,
    press: (event) => {
      start.current = { x: event.clientX, y: event.clientY };
      last.current = start.current;
      setNote("Drag the walkthrough onto a day");
    },
    activate: () => {
      if (chip.current !== null) {
        chip.current.style.pointerEvents = "none";
        preview.current = draggedPreview(chip.current, { transform: "translate(0px, 0px)" });
      }
      lastAt.current = performance.now();
      frame.current = requestAnimationFrame(tick);
    },
    move: (_event, at) => {
      last.current = at;
      preview.current?.update(
        "translate(" + String(at.x - start.current.x) + "px, " + String(at.y - start.current.y) + "px)",
      );
      hit();
    },
    release: (_event, details) => {
      cancelAnimationFrame(frame.current);
      preview.current?.dispose();
      preview.current = null;
      if (chip.current !== null) {
        chip.current.style.pointerEvents = "";
      }
      if (details.activated && !details.canceled && over.current !== null) {
        schedule(over.current);
      }
      over.current = null;
      setOverDay(null);
    },
  });

  return (
    <div className="m7-dates">
      <button
        type="button"
        className="m7-event"
        ref={chip}
        aria-label="Studio walkthrough, drag onto a day"
        {...drag}
      >
        <span className="m7-grip" aria-hidden="true">
          ⠿
        </span>
        <span>
          Studio walkthrough
          <small>1 h in room 2</small>
        </span>
      </button>
      <div className="m7-days" ref={strip} role="list" aria-label="November">
        {dayCells.map((day) => (
          <div
            key={day.id}
            role="listitem"
            className="m7-day"
            data-day={day.id}
            data-over={overDay === day.id ? "true" : undefined}
          >
            <button
              type="button"
              className="m7-day-hit"
              onClick={() => schedule(day.id)}
              aria-label={"Schedule on " + day.label}
            >
              {day.label}
            </button>
            {scheduled === day.id ? <span className="m7-day-event">Walk</span> : null}
          </div>
        ))}
      </div>
      <p className="tile-note" data-log>
        {note}
      </p>
    </div>
  );
}

/* motion-pull --------------------------------------------------------------
   Pull to refresh. The sheet resists the farther it is pulled (a curve that
   approaches the stage's height, so it cannot be dragged off the tile) and
   solveSpring puts it back, which is the same maths animate uses. */

const nearbyRows = [
  { name: "Feira da Ladra", far: "80 m" },
  { name: "LX Factory", far: "300 m" },
  { name: "Campo de Ourique", far: "520 m" },
];

const freshRows = [
  { name: "Praca do Comercio", far: "40 m" },
  { name: "Manteigaria", far: "260 m" },
  { name: "Rua da Bica", far: "610 m" },
];

/** Pulling this far means "release to refresh". */
const pullReady = 44;

/** The resistance curve: a fraction of the pull that approaches a limit. */
function resist(distance: number, limit: number): number {
  return limit * (1 - 1 / (1 + distance / limit));
}

function PullToRefresh() {
  const [rows, setRows] = useState(nearbyRows);
  const [phase, setPhase] = useState<"idle" | "ready" | "refreshing">("idle");
  const [note, setNote] = useState("Updated 4 min ago");
  const root = useRef<HTMLDivElement | null>(null);
  const sheet = useRef<HTMLDivElement | null>(null);
  const offset = useRef(0);
  const frame = useRef(0);
  const timer = useRef(0);
  const freshIndex = useRef(0);
  const startY = useRef(0);

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(timer.current);
    },
    [],
  );

  const reduced = (): boolean =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const paint = (y: number, progress: number): void => {
    offset.current = y;
    if (sheet.current !== null) {
      sheet.current.style.transform = "translateY(" + String(y) + "px)";
    }
    root.current?.style.setProperty("--m7-pull-progress", String(progress));
  };

  const springTo = (to: number, done?: () => void): void => {
    cancelAnimationFrame(frame.current);
    if (reduced()) {
      paint(to, to / pullReady);
      done?.();
      return;
    }
    const solution = solveSpring({ stiffness: 220, damping: 30, from: offset.current, to });
    const started = performance.now();
    const step = (now: number): void => {
      const seconds = (now - started) / 1000;
      if (seconds >= solution.duration()) {
        paint(to, to / pullReady);
        done?.();
        return;
      }
      const value = solution.at(seconds);
      paint(value, Math.max(0, Math.min(1, value / pullReady)));
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  };

  const refresh = (): void => {
    if (phase === "refreshing") {
      return;
    }
    setPhase("refreshing");
    springTo(pullReady);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const next = freshRows[freshIndex.current % freshRows.length];
      freshIndex.current += 1;
      if (next !== undefined) {
        setRows((current) => [next, ...current.filter((row) => row.name !== next.name)].slice(0, 3));
      }
      setNote("Updated just now");
      setPhase("idle");
      springTo(0);
    }, 700);
  };

  const drag = usePointerDrag({
    activationDistance: 2,
    press: () => {
      cancelAnimationFrame(frame.current);
    },
    move: (_event, at) => {
      const distance = Math.max(0, at.y - startY.current);
      const shown = resist(distance, 150);
      paint(shown, Math.max(0, Math.min(1, shown / pullReady)));
      setPhase((current) => (current === "refreshing" ? current : shown >= pullReady ? "ready" : "idle"));
    },
    release: (_event, details) => {
      if (!details.canceled && offset.current >= pullReady) {
        refresh();
      } else {
        setPhase("idle");
        springTo(0);
      }
    },
  });

  return (
    <div className="m7-pull" ref={root}>
      <header className="m7-pull-head">
        <span className="m7-pull-title">Nearby</span>
        <button
          type="button"
          className="m7-pull-refresh"
          aria-label="Refresh"
          onClick={refresh}
          disabled={phase === "refreshing"}
        >
          ↻
        </button>
      </header>
      <div className="m7-pull-viewport">
        <p className="m7-pull-indicator" data-phase={phase} aria-live="polite">
          {phase === "refreshing" ? "Refreshing" : phase === "ready" ? "Release to refresh" : note}
        </p>
        <div
          className="m7-pull-sheet"
          ref={sheet}
          data-phase={phase}
          onPointerDown={(event) => {
            startY.current = event.clientY;
            drag.onPointerDown(event);
          }}
          onPointerMove={drag.onPointerMove}
          onPointerUp={drag.onPointerUp}
          onPointerCancel={drag.onPointerCancel}
        >
          <span className="m7-pull-grabber" aria-hidden="true" />
          <ul className="m7-pull-list">
            {rows.map((row) => (
              <li key={row.name}>
                <span className="m7-pull-name">{row.name}</span>
                <span className="m7-pull-far">{row.far}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/* motion-radial ------------------------------------------------------------
   Press the pin and swipe toward an action. The sector is read from the angle
   between the press point and the pointer; the four quadrants are the actions'
   directions, and the dead zone keeps a press from picking one by accident. */

const radialActions = [
  { label: "Share", done: "Link copied" },
  { label: "Street view", done: "Opening street view" },
  { label: "Directions", done: "Route from your location" },
  { label: "Save", done: "Saved to the weekend list" },
];

/** Which sector a delta points at: 0 right, 1 down, 2 left, 3 up. */
function sectorAt(dx: number, dy: number, deadZone: number): number {
  if (Math.hypot(dx, dy) < deadZone) {
    return -1;
  }
  const angle = (Math.atan2(dy, dx) + Math.PI * 2) % (Math.PI * 2);
  return Math.round(angle / (Math.PI / 2)) % 4;
}

function RadialMenu() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [result, setResult] = useState<string | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const pin = useRef<HTMLButtonElement | null>(null);
  const centre = useRef<Point>({ x: 0, y: 0 });
  const activeNow = useRef(-1);
  const strayed = useRef(false);

  const choose = (sector: number): void => {
    const action = radialActions[sector];
    if (action === undefined) {
      return;
    }
    setResult(action.done);
    setOpen(false);
    setActive(-1);
    activeNow.current = -1;
    announce(action.done);
  };

  const drag = usePointerDrag({
    activationDistance: 2,
    press: () => {
      const box = pin.current?.getBoundingClientRect();
      centre.current = {
        x: (box?.left ?? 0) + (box?.width ?? 0) / 2,
        y: (box?.top ?? 0) + (box?.height ?? 0) / 2,
      };
      setOpen(true);
      setActive(-1);
      activeNow.current = -1;
      strayed.current = false;
    },
    move: (_event, at) => {
      const sector = sectorAt(at.x - centre.current.x, at.y - centre.current.y, 24);
      if (sector >= 0) {
        strayed.current = true;
      }
      activeNow.current = sector;
      setActive(sector);
    },
    release: (_event, details) => {
      if (!details.activated) {
        return;
      }
      if (details.canceled) {
        setOpen(false);
        setActive(-1);
        return;
      }
      if (activeNow.current >= 0) {
        choose(activeNow.current);
      } else if (strayed.current) {
        setOpen(false);
        setActive(-1);
      }
    },
  });

  const key = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    const arrows: Record<string, number> = {
      ArrowUp: 3,
      ArrowRight: 0,
      ArrowDown: 1,
      ArrowLeft: 2,
    };
    const sector = arrows[event.key];
    if (sector !== undefined) {
      event.preventDefault();
      setOpen(true);
      setActive(sector);
      activeNow.current = sector;
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open && activeNow.current >= 0) {
        choose(activeNow.current);
      } else {
        setOpen((current) => !current);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
      setActive(-1);
      activeNow.current = -1;
    }
  };

  return (
    <div className="m7-radial" ref={root} data-open={open ? "true" : undefined}>
      <div className="m7-ring">
        {radialActions.map((action, sector) => (
          <button
            key={action.label}
            type="button"
            className="m7-radial-item"
            data-sector={sector}
            data-active={active === sector ? "true" : undefined}
            aria-label={action.label}
            aria-hidden={!open}
            tabIndex={open ? 0 : -1}
            onClick={() => choose(sector)}
          >
            {action.label}
          </button>
        ))}
        <button
          ref={pin}
          type="button"
          className="m7-pin-btn"
          aria-label="Pasteis de Belem actions"
          aria-expanded={open}
          onKeyDown={key}
          {...drag}
        >
          ●
        </button>
      </div>
      <p className="m7-radial-caption" aria-live="polite">
        {open
          ? active >= 0
            ? (radialActions[active]?.label ?? "Swipe toward an action")
            : "Swipe toward an action"
          : (result ?? "Pasteis de Belem")}
      </p>
    </div>
  );
}

/* language-sheet -----------------------------------------------------------
   A block of cells: arrow keys move, Shift extends, and copy or paste goes
   through the clipboard as TSV. The range maths and both text conversions are
   @ui-kit/core's foundation/cells, so the sheet and any other grid cannot
   disagree about what a selection copies to. */

const sheetColumns = ["A", "B", "C", "D"] as const;

const sheetStart = [
  ["Stop", "Nights", "Hotel", "Meals"],
  ["Porto", "3", "276", "144"],
  ["Bologna", "2", "236", "122"],
  ["Ljubljana", "2", "172", "78"],
  ["Split", "4", "416", "220"],
];

const sheetRows = sheetStart.length;
const sheetWidth = sheetColumns.length;

function Sheet() {
  const [cells, setCells] = useState<string[][]>(() => sheetStart.map((row) => [...row]));
  const [range, setRange] = useState<CellRange>({
    anchor: { row: 1, column: 1 },
    end: { row: 1, column: 1 },
  });
  const [active, setActive] = useState<CellAddress>({ row: 1, column: 1 });
  const [note, setNote] = useState("Shift and the arrows select a block");
  const board = useRef<HTMLDivElement | null>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  const pendingFocus = useRef(false);
  const engine = useMemo(() => {
    const grid = createGridFocus({ rows: () => sheetRows, columns: () => sheetWidth });
    grid.focus(1, 1);
    return grid;
  }, []);

  const bounds = cellBounds(range);
  const summary = useMemo(() => {
    let sum = 0;
    let count = 0;
    for (let row = bounds.top; row <= bounds.bottom; row += 1) {
      for (let column = bounds.left; column <= bounds.right; column += 1) {
        const text = cells[row]?.[column] ?? "";
        const value = Number(text);
        if (row > 0 && text !== "" && Number.isFinite(value)) {
          sum += value;
          count += 1;
        }
      }
    }
    return { sum, count };
  }, [bounds.top, bounds.bottom, bounds.left, bounds.right, cells]);

  const label = (() => {
    const from = (sheetColumns[bounds.left] ?? "A") + String(bounds.top + 1);
    const to = (sheetColumns[bounds.right] ?? "A") + String(bounds.bottom + 1);
    return from === to ? from : from + ":" + to;
  })();

  useLayoutEffect(() => {
    if (!pendingFocus.current) {
      return;
    }
    pendingFocus.current = false;
    nodes.current.get(String(active.row) + "-" + String(active.column))?.focus();
  }, [active]);

  const focusCell = (cell: CellAddress, extend: boolean): void => {
    engine.focus(cell.row, cell.column);
    pendingFocus.current = true;
    setActive(cell);
    setRange((current) => (extend ? { anchor: current.anchor, end: cell } : { anchor: cell, end: cell }));
  };

  const copy = (): void => {
    const text = cellsToText(cells, bounds);
    const clipboard: Clipboard | undefined = navigator.clipboard;
    if (clipboard === undefined) {
      setNote("No clipboard here, but the block is " + String(text.length) + " characters");
      return;
    }
    clipboard
      .writeText(text)
      .then(() => {
        setNote("Copied " + label + " as " + String(text.split("\n").length) + " rows");
        announce("Copied " + label);
      })
      .catch(() => setNote("The browser refused the clipboard write"));
  };

  const pasteText = (text: string): void => {
    const pasted = textToCells(text);
    if (pasted.length === 0) {
      setNote("Nothing to paste");
      return;
    }
    const next = cells.map((row) => [...row]);
    let bottom = bounds.top;
    let right = bounds.left;
    pasted.forEach((row, rowIndex) => {
      row.forEach((value, columnIndex) => {
        const targetRow = bounds.top + rowIndex;
        const targetColumn = bounds.left + columnIndex;
        if (targetRow >= sheetRows || targetColumn >= sheetWidth) {
          return;
        }
        const line = next[targetRow];
        if (line === undefined) {
          return;
        }
        line[targetColumn] = value;
        bottom = Math.max(bottom, targetRow);
        right = Math.max(right, targetColumn);
      });
    });
    setCells(next);
    setRange({
      anchor: { row: bounds.top, column: bounds.left },
      end: { row: bottom, column: right },
    });
    // The tab stop follows the block that appeared, so the sheet never shows a
    // selection and an active cell that are in two different places.
    const start = { row: bounds.top, column: bounds.left };
    engine.focus(start.row, start.column);
    setActive(start);
    const from = (sheetColumns[bounds.left] ?? "A") + String(bounds.top + 1);
    const to = (sheetColumns[right] ?? "A") + String(bottom + 1);
    setNote("Pasted a block into " + (from === to ? from : from + ":" + to));
    announce("Pasted " + String(pasted.length) + " rows");
  };

  const paste = (): void => {
    const clipboard: Clipboard | undefined = navigator.clipboard;
    if (clipboard === undefined) {
      setNote("No clipboard here, so paste has nothing to read");
      return;
    }
    clipboard
      .readText()
      .then((text) => pasteText(text))
      .catch(() => setNote("The browser refused the clipboard read"));
  };

  const key = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const command = event.metaKey || event.ctrlKey;
    if (command && (event.key === "c" || event.key === "C")) {
      event.preventDefault();
      copy();
      return;
    }
    if (command && (event.key === "v" || event.key === "V")) {
      event.preventDefault();
      paste();
      return;
    }
    if (!engine.key(event.key, { ctrl: event.ctrlKey, meta: event.metaKey })) {
      return;
    }
    event.preventDefault();
    const cell = engine.active();
    if (cell === undefined) {
      return;
    }
    const address: CellAddress = { row: cell.row, column: cell.column };
    pendingFocus.current = true;
    setActive(address);
    setRange((current) =>
      event.shiftKey
        ? { anchor: current.anchor, end: address }
        : { anchor: address, end: address },
    );
    setNote(label + " selected");
  };

  const addressAt = (target: EventTarget | null): CellAddress | undefined => {
    const element = target instanceof Element ? target.closest<HTMLElement>("[data-cell]") : null;
    if (element === null) {
      return undefined;
    }
    const row = Number(element.dataset.row);
    const column = Number(element.dataset.col);
    if (!Number.isInteger(row) || !Number.isInteger(column)) {
      return undefined;
    }
    return { row, column };
  };

  return (
    <div className="m7-sheet">
      <div className="m7-sheet-main">
        <div className="m7-sheet-letters" aria-hidden="true">
          <span />
          {sheetColumns.map((letter) => (
            <span key={letter}>{letter}</span>
          ))}
        </div>
        <div
          className="m7-sheet-board"
          role="grid"
          aria-label="Trip budget"
          ref={board}
          onKeyDown={key}
          onPointerDown={(event) => {
            const cell = addressAt(event.target);
            if (cell === undefined) {
              return;
            }
            event.currentTarget.setPointerCapture(event.pointerId);
            focusCell(cell, event.shiftKey);
          }}
          onPointerMove={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
              return;
            }
            const cell = addressAt(document.elementFromPoint(event.clientX, event.clientY));
            if (cell !== undefined) {
              engine.focus(cell.row, cell.column);
              setActive(cell);
              setRange((current) => ({ anchor: current.anchor, end: cell }));
            }
          }}
          onPointerUp={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
          }}
        >
          {cells.map((row, rowIndex) => (
            <div key={String(rowIndex)} role="row" className="m7-sheet-row">
              <span className="m7-sheet-num" aria-hidden="true">
                {rowIndex + 1}
              </span>
              {sheetColumns.map((letter, columnIndex) => {
                const selected =
                  rowIndex >= bounds.top &&
                  rowIndex <= bounds.bottom &&
                  columnIndex >= bounds.left &&
                  columnIndex <= bounds.right;
                return (
                  <div
                    key={letter}
                    role="gridcell"
                    className="m7-sheet-cell"
                    data-cell=""
                    data-row={rowIndex}
                    data-col={columnIndex}
                    data-head={rowIndex === 0 ? "true" : undefined}
                    data-picked={selected ? "true" : undefined}
                    data-active={
                      active.row === rowIndex && active.column === columnIndex ? "true" : undefined
                    }
                    tabIndex={active.row === rowIndex && active.column === columnIndex ? 0 : -1}
                    ref={(node) => {
                      const id = String(rowIndex) + "-" + String(columnIndex);
                      if (node === null) {
                        nodes.current.delete(id);
                      } else {
                        nodes.current.set(id, node);
                      }
                    }}
                  >
                    {row[columnIndex] ?? ""}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <aside className="m7-sheet-side" aria-live="polite">
        <p className="m7-sheet-ref">{label}</p>
        <dl className="m7-sheet-stats">
          <div>
            <dt>Sum</dt>
            <dd>{formatNumber(summary.sum)}</dd>
          </div>
          <div>
            <dt>Count</dt>
            <dd>{summary.count}</dd>
          </div>
        </dl>
        <p className="m7-sheet-note">{note}</p>
        <div className="m7-sheet-actions">
          <button type="button" className="m7-btn" onClick={copy}>
            Copy
          </button>
          <button type="button" className="m7-btn" onClick={paste}>
            Paste
          </button>
          <button
            type="button"
            className="m7-btn"
            onClick={() => {
              setCells(sheetStart.map((row) => [...row]));
              setNote("Sheet reset");
            }}
          >
            Reset
          </button>
        </div>
      </aside>
    </div>
  );
}

/* language-words -----------------------------------------------------------
   Moving a word between the two lists unmounts the button that was pressed, so
   the focus would fall back to the document. The demo remembers which word the
   press was about and puts focus on its new button after the commit. */

const wordPairs = [
  { word: "Gracias", language: "ES" },
  { word: "Grazie", language: "IT" },
  { word: "Merci", language: "FR" },
  { word: "Danke", language: "DE" },
  { word: "Obrigado", language: "PT" },
  { word: "Takk", language: "NO" },
];

function Words() {
  const [known, setKnown] = useState<string[]>(["Gracias", "Grazie"]);
  const base = useId();
  const pending = useRef<string | null>(null);

  const idOf = (word: string): string => base + "-" + wordPairs.findIndex((pair) => pair.word === word);

  useLayoutEffect(() => {
    const id = pending.current;
    if (id === null) {
      return;
    }
    pending.current = null;
    document.getElementById(id)?.focus();
  }, [known]);

  const move = (word: string): void => {
    pending.current = idOf(word);
    setKnown((current) =>
      current.includes(word) ? current.filter((item) => item !== word) : [...current, word],
    );
    const learned = !known.includes(word);
    announce(word + (learned ? " moved to known" : " moved back to learning"));
  };

  const column = (title: string, items: typeof wordPairs): ReactNode => (
    <section className="m7-words-col" aria-label={title}>
      <p className="m7-words-title">
        {title} <span>{items.length}</span>
      </p>
      <ul>
        {items.map(({ word, language }) => (
          <li key={word}>
            <button
              type="button"
              id={idOf(word)}
              className="m7-words-word"
              onClick={() => move(word)}
            >
              <span>{word}</span>
              <small>{language}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="m7-words">
      <div className="m7-words-cols">
        {column("Learning", wordPairs.filter(({ word }) => !known.includes(word)))}
        {column("Known", wordPairs.filter(({ word }) => known.includes(word)))}
      </div>
      <p className="tile-note" data-log>
        Press a word; focus follows it
      </p>
    </div>
  );
}

/* The tiles ---------------------------------------------------------------- */

export const tiles: Tile[] = [
  {
    id: "motion-board",
    title: "Plan the week.",
    blurb: "Drag cards across columns, or use the arrows.",
    family: "motion",
    size: "wide",
    tone: "paper",
    uses: [
      "createPointerSensor",
      "systemClock",
      "draggedPreview",
      "measureRects",
      "moveAcrossContainers",
      "applyBoardMove",
      "reorder",
    ],
    Demo: Board,
  },
  {
    id: "motion-swipe",
    title: "Swipe it away.",
    blurb: "Archive and delete wait behind each row.",
    family: "motion",
    uses: ["createGestureRecognizer", "animate"],
    Demo: SwipeRows,
  },
  {
    id: "motion-color",
    title: "Pick a shade.",
    blurb: "Saturation across, brightness up.",
    family: "motion",
    tone: "ink",
    uses: ["saturationValueFromPoint", "hueFromPoint", "hsvToHex"],
    Demo: ColorPad,
  },
  {
    id: "motion-tags",
    title: "Tag the card.",
    blurb: "Drop a label onto the task.",
    family: "motion",
    uses: ["createPointerSensor", "systemClock", "draggedPreview", "rectContains"],
    Demo: TagDrop,
  },
  {
    id: "motion-lasso",
    title: "Lasso the pins.",
    blurb: "Drag a box, or Shift-click to add.",
    family: "motion",
    uses: ["rectContains", "announce"],
    Demo: PinLasso,
  },
  {
    id: "motion-dates",
    title: "Drop on a date.",
    blurb: "Hold near the edge to scroll.",
    family: "motion",
    tone: "paper",
    uses: ["createPointerSensor", "systemClock", "computeAutoscroll", "draggedPreview"],
    Demo: DropOnDate,
  },
  {
    id: "motion-pull",
    title: "Pull to refresh.",
    blurb: "The list resists the farther you pull.",
    family: "motion",
    uses: ["createPointerSensor", "systemClock", "solveSpring", "announce"],
    Demo: PullToRefresh,
  },
  {
    id: "motion-radial",
    title: "Pick by direction.",
    blurb: "Press the pin, swipe toward an action.",
    family: "motion",
    tone: "sage",
    uses: ["createPointerSensor", "systemClock", "announce"],
    Demo: RadialMenu,
  },
  {
    id: "language-sheet",
    title: "Copy a block.",
    blurb: "Shift-select cells, paste back as rows.",
    family: "language",
    size: "wide",
    uses: [
      "createGridFocus",
      "cellBounds",
      "cellsToText",
      "textToCells",
      "formatNumber",
      "announce",
    ],
    Demo: Sheet,
  },
  {
    id: "language-words",
    title: "Focus follows.",
    blurb: "Move a word, keep your place.",
    family: "language",
    tone: "paper",
    uses: ["announce"],
    Demo: Words,
  },
];






