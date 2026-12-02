import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type JSX } from "react";
import {
  closestCenter,
  containerAt,
  createDragController,
  createDragSpace,
  insertionFor,
} from "@bevelo/dnd";
import type {
  Container,
  DragController,
  DragLifecycleEvent,
  DragSnapshot,
  DragSpace,
  PlanEntry,
  Point,
  Rect,
} from "@bevelo/dnd";
import { createStage } from "@bevelo/motion";
import type { Stage, Track } from "@bevelo/motion";
import { createFrameLoop } from "@bevelo/runtime";
import type { FrameLoop } from "@bevelo/runtime";
import type { Experiment } from "../types";

// Two lists, one drag — and a target that can be empty.
//
// The interesting part is the empty container: a list with no cards still has to be a drop
// target, which is why the lists themselves are registered as droppables. A column's rect is
// the whole drop area, so containerAt answers for it even when the pointer is over nothing
// but background, and insertionFor returns slot 0 for an empty list.

interface List {
  readonly id: string;
  readonly title: string;
  readonly cards: readonly string[];
}

const SEED: readonly List[] = [
  {
    id: "queue",
    title: "Queue",
    cards: ["Triage inbox", "Billing retry", "Search filters", "Import wizard", "Dark mode", "Export CSV"],
  },
  { id: "done", title: "Done", cards: [] },
];

interface CardRig {
  readonly element: Element;
  readonly stage: Stage;
  readonly x: Track;
  readonly y: Track;
}

interface Live {
  readonly activeId: string;
  readonly targetList: string | undefined;
  readonly targetIndex: number;
}

const ZERO_RECT: Rect = { x: 0, y: 0, width: 0, height: 0 };

/** The lists as containers: measured rects, cards in order. */
function containersNow(registry: DragSpace, lists: readonly List[]): readonly Container[] {
  return lists.map((list) => ({
    id: list.id,
    rect: registry.rectOf(list.id) ?? ZERO_RECT,
    items: list.cards.map((id, index) => ({
      id,
      index,
      rect: registry.rectOf(id) ?? ZERO_RECT,
    })),
  }));
}

/** Which list a card is in. */
function listOf(lists: readonly List[], card: string): string | undefined {
  for (const list of lists) {
    if (list.cards.includes(card)) return list.id;
  }
  return undefined;
}

function Demo(): JSX.Element {
  const [lists, setLists] = useState<readonly List[]>(SEED);
  const [live, setLive] = useState<Live | null>(null);

  const root = useRef<HTMLDivElement | null>(null);
  const frame = useRef<FrameLoop | null>(null);
  const space = useRef<DragSpace | null>(null);
  const controller = useRef<DragController | null>(null);
  const rigs = useRef(new Map<string, CardRig>());
  const targets = useRef<ReadonlyMap<string, PlanEntry>>(new Map());
  const detach = useRef(new Map<string, () => void>());
  const registered = useRef("");
  const target = useRef<Live | null>(null);
  const listsRef = useRef<readonly List[]>(lists);
  listsRef.current = lists;

  const loop = (): FrameLoop => {
    const current = frame.current;
    if (current !== null) return current;
    const created = createFrameLoop();
    frame.current = created;
    return created;
  };

  const follow = useCallback((snapshot: DragSnapshot): void => {
    targets.current = new Map();
    for (const [id, rig] of rigs.current) {
      if (id === snapshot.activeId) {
        rig.x.jump(snapshot.delta.x);
        rig.y.jump(snapshot.delta.y);
        rig.stage.flush();
        continue;
      }
      rig.stage.request();
    }
  }, []);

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

  const publish = useCallback((next: Live | null): void => {
    setLive((previous) => {
      if (previous === null || next === null) {
        return previous === next ? previous : next;
      }
      if (
        previous.activeId === next.activeId &&
        previous.targetList === next.targetList &&
        previous.targetIndex === next.targetIndex
      ) {
        return previous;
      }
      return next;
    });
  }, []);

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
          const point: Point = {
            x: activeRect.x + activeRect.width / 2 + snapshot.delta.x,
            y: activeRect.y + activeRect.height / 2 + snapshot.delta.y,
          };
          const under = containerAt(containersNow(registry, listsRef.current), point);
          const next: Live = {
            activeId,
            targetList: under?.id,
            targetIndex: under === undefined ? 0 : insertionFor(under, point, "vertical").index,
          };
          target.current = next;
          publish(next);
          follow(snapshot);
          return;
        }
        case "end": {
          const resolved = target.current;
          if (resolved !== null && resolved.targetList !== undefined) {
            setLists((current) => moveCard(current, resolved));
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
    [follow, publish, releaseHome, snapHome],
  );

  useLayoutEffect(() => {
    const loopFrame = loop();
    const registry = createDragSpace();
    const drag = createDragController({
      space: registry,
      frame: loopFrame,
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
    const element = root.current;
    if (registry === null || drag === null || element === null) return;

    const cardElements = new Map<string, Element>();
    const listElements = new Map<string, Element>();
    for (const list of lists) {
      const section = element.querySelector('[data-list="' + list.id + '"]');
      if (section !== null) listElements.set(list.id, section);
      for (const card of list.cards) {
        const node = element.querySelector('[data-card="' + card + '"]');
        if (node !== null) cardElements.set(card, node);
      }
    }

    for (const [id, rig] of rigs.current) {
      if (cardElements.get(id) === rig.element) continue;
      rig.stage.dispose();
      rigs.current.delete(id);
    }

    for (const [id, card] of cardElements) {
      if (rigs.current.has(id)) continue;
      const stage = createStage(card, { frame: loop(), name: "cross-list:" + id });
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

    const signature = lists.map((list) => list.id + "[" + list.cards.join(",") + "]").join("|");
    if (signature === registered.current) return;
    for (const stop of detach.current.values()) stop();
    detach.current.clear();
    for (const list of lists) {
      const section = listElements.get(list.id);
      if (section === undefined) continue;
      // A list is a drop area on its own: an empty one has no card to be over, and the whole
      // point of the second list is that it accepts a drop while it holds nothing.
      const unregister = registry.registerDroppable({
        id: list.id,
        element: section,
        containerId: list.id,
      });
      detach.current.set("list:" + list.id, unregister);
    }
    for (const list of lists) {
      for (const card of list.cards) {
        const node = cardElements.get(card);
        if (node === undefined) continue;
        const attachNode = { id: card, element: node };
        const unregisterDraggable = registry.registerDraggable(attachNode);
        const unregisterDroppable = registry.registerDroppable({
          id: card,
          element: node,
          containerId: list.id,
        });
        const stop = drag.attach(attachNode);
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

  const total = lists.reduce((count, list) => count + list.cards.length, 0);
  const readout =
    live === null
      ? total + " cards · drag one into the other list, or onto the empty one"
      : live.targetList === undefined
        ? "outside both lists — releasing puts it back"
        : "over " + live.targetList + " · slot " + String(live.targetIndex + 1);

  return (
    <div data-example="dnd-cross-list">
      <p data-slot="readout">{readout}</p>
      <div data-slot="lists" ref={root}>
        {lists.map((list) => {
          const dropping = live !== null && live.targetList === list.id;
          const showGap = dropping && live.activeId !== undefined;
          return (
            <section
              key={list.id}
              data-list={list.id}
              data-slot="dnd-list"
              data-over={dropping ? "" : undefined}
            >
              <h3 data-slot="list-title">
                {list.title}
                <span data-slot="count">{list.cards.length}</span>
              </h3>
              <div data-slot="dnd-stack">
                {list.cards.map((card, index) => (
                  <Fragment key={card}>
                    {showGap && live.targetIndex === index ? (
                      <span data-slot="placeholder" aria-hidden="true" />
                    ) : null}
                    <div
                      data-card={card}
                      data-slot="dnd-card"
                      data-dragging={live?.activeId === card ? "" : undefined}
                    >
                      <span data-slot="card-label">{card}</span>
                    </div>
                  </Fragment>
                ))}
                {showGap && live.targetIndex >= list.cards.length ? (
                  <span data-slot="placeholder" aria-hidden="true" />
                ) : null}
                {list.cards.length === 0 && !dropping ? (
                  <p data-slot="empty">drop here</p>
                ) : null}
                {list.cards.length === 0 && dropping ? (
                  <p data-slot="empty" data-ready="">
                    drop here
                  </p>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The move itself.
 *
 * containerAt and insertionFor decided which list and which slot; the state update is the
 * host's, because a card can live in exactly one list and the host is the only thing that
 * knows that. dnd-kanban hands the same decision to applyBoardMove, which is what a board
 * with more than two containers earns.
 */
function moveCard(lists: readonly List[], resolved: Live): readonly List[] {
  const from = listOf(lists, resolved.activeId);
  const to = resolved.targetList;
  if (from === undefined || to === undefined) return lists;
  return lists.map((list) => {
    if (list.id === from) {
      return { ...list, cards: list.cards.filter((card) => card !== resolved.activeId) };
    }
    if (list.id !== to) return list;
    const cards = from === to ? list.cards.filter((card) => card !== resolved.activeId) : [...list.cards];
    const fromIndex = list.cards.indexOf(resolved.activeId);
    const adjusted =
      from === to && fromIndex >= 0 && fromIndex < resolved.targetIndex
        ? resolved.targetIndex - 1
        : resolved.targetIndex;
    const at = Math.min(Math.max(adjusted, 0), cards.length);
    return {
      ...list,
      cards: [...cards.slice(0, at), resolved.activeId, ...cards.slice(at)],
    };
  });
}

export const experiment: Experiment = {
  id: "dnd-cross-list",
  group: "dnd",
  title: "Two lists, one drag",
  blurb:
    "Cards move between a full list and an empty one, because a list is a drop area even when it holds nothing.",
  tryThis: [
    "Drag a card from Queue onto the empty Done list — the empty state lights up",
    "Drag a card back from Done to a specific slot in Queue",
    "Drop a card outside both lists and watch it spring home",
  ],
  uses: ["containerAt", "insertionFor", "createDragController", "createDragSpace"],
  Component: Demo,
};
