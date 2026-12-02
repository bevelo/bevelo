/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ManualFrameLoop, RectCache, Size } from "@bevelo/runtime";
import { createManualFrameLoop } from "@bevelo/runtime";
import { axisLock } from "../src/modifiers";
import { pointerWithin } from "../src/collision";
import type { Modifier, ModifierState } from "../src/modifiers";
import type { Point, Rect } from "../src/geometry";
import { createDragController } from "../src/live/controller";
import type {
  DragController,
  DragControllerOptions,
  DragLifecycleEvent,
  DragSpace,
  DraggableNode,
  DroppableNode,
} from "../src/live/types";

// jsdom 26 has no PointerEvent, so the pointer-only fields are defined on a MouseEvent, the
// way runtime/test/pointer.test.ts does it: the tracker reads only those fields, and a real
// browser needs none of this. The shim stays in the test so the controller is never written
// against it.
interface PointerInit {
  readonly pointerId?: number;
  readonly clientX?: number;
  readonly clientY?: number;
  readonly timeStamp?: number;
}

function define(event: Event, property: string, value: unknown): void {
  Object.defineProperty(event, property, { configurable: true, value });
}

function pointerEvent(type: string, init: PointerInit = {}): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  define(event, "pointerId", init.pointerId ?? 1);
  define(event, "isPrimary", true);
  define(event, "pointerType", "mouse");
  define(event, "timeStamp", init.timeStamp ?? 1000);
  return event as unknown as PointerEvent;
}

/** The three rows every fixture starts with: a vertical list of 100 px boxes. */
const ROWS: Readonly<Record<string, Rect>> = {
  a: { x: 0, y: 0, width: 100, height: 100 },
  b: { x: 0, y: 100, width: 100, height: 100 },
  c: { x: 0, y: 200, width: 100, height: 100 },
};

/** A registry over a map of rects: the space the task says to fake rather than build. */
interface FakeSpace extends DragSpace {
  /** Moves a node's rect without telling anyone, the way a scroll or a render does. */
  place(id: string, rect: Rect): void;
  /** How many times the controller asked the space for fresh rects. */
  readonly invalidations: number;
}

/** The cache a fake space hands out: only `onChange` is what a controller ever reads from it. */
const cacheStub = {
  read: () => {
    throw new Error("the fake space's cache is never read");
  },
  invalidate: () => { },
  onChange: () => () => { },
  version: 0,
  dispose: () => { },
} as unknown as RectCache;

function createFakeSpace(): FakeSpace {
  const draggables = new Map<string, DraggableNode>();
  const droppables = new Map<string, DroppableNode>();
  const rects = new Map<string, Rect>();
  let invalidations = 0;
  return {
    registerDraggable(node) {
      draggables.set(node.id, node);
      return () => {
        draggables.delete(node.id);
      };
    },
    registerDroppable(node) {
      droppables.set(node.id, node);
      return () => {
        droppables.delete(node.id);
      };
    },
    draggables: () => [...draggables.values()],
    hasDraggable: (id) => draggables.has(id),
    droppables: () => [...droppables.values()],
    // The fake owns no cache: rects are a map here, which is the point of faking the space
    // rather than building one over the DOM.
    cache: () => cacheStub,
    rectOf: (id) => rects.get(id),
    invalidate: () => {
      invalidations += 1;
    },
    dispose: () => {
      draggables.clear();
      droppables.clear();
    },
    place(id, rect) {
      rects.set(id, rect);
    },
    get invalidations(): number {
      return invalidations;
    },
  };
}

/**
 * The cache the controller listens to. The controller never measures through it — the space
 * owns measuring — so this fake only has to do the one thing the controller needs: report
 * that the rects it handed out are stale.
 */
interface FakeCache extends RectCache {
  /** What a scroll or a resize does to a real cache. */
  stale(): void;
}

function createFakeCache(): FakeCache {
  const listeners = new Set<() => void>();
  let version = 0;
  return {
    read: (element) => {
      const box = element.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    },
    invalidate: () => {
      version += 1;
    },
    onChange: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get version(): number {
      return version;
    },
    dispose: () => {
      listeners.clear();
    },
    stale: () => {
      version += 1;
      for (const listener of listeners) listener();
    },
  };
}

const mounted: Element[] = [];
const controllers: DragController[] = [];
const loops: ManualFrameLoop[] = [];
let clock = 1000;

function mount(): HTMLDivElement {
  const element = document.createElement("div");
  document.body.appendChild(element);
  mounted.push(element);
  return element;
}

function nodeFor(nodes: Map<string, DraggableNode>, id: string): DraggableNode {
  const node = nodes.get(id);
  if (node === undefined) throw new Error("the fixture has no node " + id);
  return node;
}

/** What one test drives: the controller plus the DOM events it is supposed to react to. */
interface Fixture {
  readonly controller: DragController;
  readonly space: FakeSpace;
  readonly cache: FakeCache;
  readonly loop: ManualFrameLoop;
  /** What `subscribe` delivered, in order. */
  readonly events: DragLifecycleEvent[];
  /** What `onEvent` delivered, in order: the contract's second channel. */
  readonly notified: DragLifecycleEvent[];
  readonly types: string[];
  nodeFor(id: string): DraggableNode;
  press(id: string): void;
  moveTo(x: number, y: number): void;
  releaseTo(x: number, y: number): void;
  escape(): void;
  /** Reports the cached rects as stale, the way a scroll does. */
  scroll(): void;
}

interface FixtureOptions {
  readonly collision?: DragControllerOptions["collision"];
  readonly activation?: DragControllerOptions["activation"];
  readonly modifiers?: readonly Modifier[];
  readonly ordering?: DragControllerOptions["ordering"];
  /** Attach the three rows to the controller; a test about attach() opts out. */
  readonly autoAttach?: boolean;
}

function fixture(options: FixtureOptions = {}): Fixture {
  const space = createFakeSpace();
  const cache = createFakeCache();
  const loop = createManualFrameLoop();
  loops.push(loop);
  const events: DragLifecycleEvent[] = [];
  const notified: DragLifecycleEvent[] = [];
  const nodes = new Map<string, DraggableNode>();
  for (const [id, rect] of Object.entries(ROWS)) {
    const node: DraggableNode = { id, element: mount() };
    nodes.set(id, node);
    space.registerDraggable(node);
    // A sortable row is its own droppable, the way useSortable registers both:
    // without it the row is not a collision candidate at all.
    space.registerDroppable(node);
    space.place(id, rect);
  }

  const controller = createDragController({
    space,
    cache,
    frame: loop,
    document,
    ...(options.activation === undefined ? {} : { activation: options.activation }),
    ...(options.collision === undefined ? {} : { collision: options.collision }),
    ...(options.modifiers === undefined ? {} : { modifiers: options.modifiers }),
    ...(options.ordering === undefined ? {} : { ordering: options.ordering }),
    onEvent: (event) => {
      // The cast is the DragEvent slip in live/types.ts, documented at the implementation.
      notified.push(event as unknown as DragLifecycleEvent);
    },
  });
  controllers.push(controller);

  // subscribe is typed with the DOM's DragEvent for the same reason; one cast, here.
  controller.subscribe((event) => {
    events.push(event as unknown as DragLifecycleEvent);
  });

  if (options.autoAttach !== false) {
    for (const node of nodes.values()) controller.attach(node);
  }

  return {
    controller,
    space,
    cache,
    loop,
    events,
    notified,
    get types(): string[] {
      return events.map((event) => event.type);
    },
    nodeFor: (id) => nodeFor(nodes, id),
    press(id) {
      const node = nodeFor(nodes, id);
      const rect = space.rectOf(id);
      const x = rect === undefined ? 0 : rect.x + rect.width / 2;
      const y = rect === undefined ? 0 : rect.y + rect.height / 2;
      node.element.dispatchEvent(pointerEvent("pointerdown", { clientX: x, clientY: y, timeStamp: clock }));
    },
    moveTo(x, y) {
      clock += 10;
      document.dispatchEvent(pointerEvent("pointermove", { clientX: x, clientY: y, timeStamp: clock }));
    },
    releaseTo(x, y) {
      clock += 10;
      document.dispatchEvent(pointerEvent("pointerup", { clientX: x, clientY: y, timeStamp: clock }));
    },
    escape() {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    },
    scroll() {
      cache.stale();
    },
  };
}

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.dispose();
  for (const loop of loops.splice(0)) loop.dispose();
  for (const element of mounted.splice(0)) element.remove();
  vi.restoreAllMocks();
});

describe("createDragController", () => {
  it("starts a drag only once the press travels past the activation distance, then emits start and move", () => {
    // No collision: this test is about the lifecycle, not about what is under the drag.
    const drag = fixture({ collision: () => undefined });

    drag.press("b");
    // The press itself is invisible: a click and a drag share it until it travels.
    expect(drag.events).toEqual([]);

    drag.moveTo(51, 150);
    expect(drag.events).toEqual([]);

    // Exactly 2 px is the tracker's default activation distance: the drag begins at delta 0.
    drag.moveTo(52, 150);
    expect(drag.types).toEqual(["start"]);
    expect(drag.controller.snapshot).toEqual({
      phase: "dragging",
      activeId: "b",
      delta: { x: 0, y: 0 },
      compensation: { x: 0, y: 0 },
      overId: undefined,
      overContainerId: undefined,
      order: ["a", "b", "c"],
    });

    drag.moveTo(52, 170);
    expect(drag.types).toEqual(["start", "move"]);
    expect(drag.controller.snapshot.delta).toEqual({ x: 2, y: 20 });
    // Both channels the contract promises saw the same events, in the same order.
    expect(drag.notified).toEqual(drag.events);
  });

  it("runs the modifier chain exactly once per move, with the frame measured at activation", () => {
    const modifier = vi.fn((state: ModifierState): Point => state.point);
    const drag = fixture({ collision: () => undefined, modifiers: [modifier] });

    drag.press("b");
    drag.moveTo(52, 150);
    // Activation proposes no position: a drag that has not moved modifies nothing.
    expect(modifier).not.toHaveBeenCalled();

    drag.moveTo(52, 160);
    expect(modifier).toHaveBeenCalledTimes(1);
    const frame = modifier.mock.calls[0]?.[0];
    // The delta is measured from the press: the 2 px the activating sample
    // crossed belongs to the drag, so the frame sees it too.
    expect(frame?.point).toEqual({ x: 2, y: 110 });
    expect(frame?.delta).toEqual({ x: 2, y: 10 });
    expect(frame?.rect).toEqual({ x: 2, y: 110, width: 100, height: 100 });
    expect(frame?.viewport).toEqual({ width: window.innerWidth, height: window.innerHeight });

    drag.moveTo(52, 170);
    expect(modifier).toHaveBeenCalledTimes(2);
  });

  it("collides from the constrained position, not from the raw pointer travel", () => {
    // The x axis is frozen, so a diagonal drag has to be reported — and collided — as vertical.
    const drag = fixture({ collision: () => undefined, modifiers: [axisLock("x")] });

    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(102, 180);

    expect(drag.controller.snapshot.delta).toEqual({ x: 0, y: 30 });
  });

  it("resolves over to the collided id, and fires over only when that id changes", () => {
    const drag = fixture();
    drag.press("b");
    drag.moveTo(52, 150);
    // Lifted 100 px: b now sits in a's slot, so a is the target.
    drag.moveTo(52, 40);

    expect(drag.types).toEqual(["start", "move", "over"]);
    expect(drag.controller.snapshot.overId).toBe("a");
    expect(drag.controller.snapshot.order).toEqual(["b", "a", "c"]);

    // Another 10 px while still over a: a move, and no second over.
    drag.moveTo(52, 30);
    expect(drag.types).toEqual(["start", "move", "over", "move"]);
    expect(drag.controller.snapshot.overId).toBe("a");
  });

  it("re-resolves over from fresh rects when the rects change under the drag", () => {
    const drag = fixture();
    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(52, 40);
    expect(drag.controller.snapshot.overId).toBe("a");

    // The list scrolls up under the pointer, so c is now in the slot the drag is over
    // while the dragged row keeps the rect it began with. A controller that still trusts the
    // rects it measured at activation keeps answering "a" — the old component's bug. The
    // scroll has to carry c's middle above the dragged centre for the slot answer to flip.
    drag.space.place("a", { x: 0, y: -400, width: 100, height: 100 });
    drag.space.place("b", { x: 0, y: -300, width: 100, height: 100 });
    drag.space.place("c", { x: 0, y: -100, width: 100, height: 100 });
    drag.scroll();
    // The frame has not run yet, so the snapshot still holds the pre-scroll answer.
    expect(drag.controller.snapshot.overId).toBe("a");

    drag.loop.advance(16);
    expect(drag.controller.snapshot.overId).toBe("c");
    expect(drag.controller.snapshot.order).toEqual(["a", "c", "b"]);
    expect(drag.types).toEqual(["start", "move", "over", "over"]);
    expect(drag.space.invalidations).toBe(1);
  });

  it("cancels on Escape with the reason the tracker reported", () => {
    const drag = fixture();
    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(52, 40);
    drag.escape();

    expect(drag.types).toEqual(["start", "move", "over", "cancel"]);
    expect(drag.events.at(-1)).toMatchObject({ type: "cancel", reason: "escape" });
    expect(drag.controller.snapshot).toEqual({
      phase: "idle",
      activeId: undefined,
      delta: { x: 0, y: 0 },
      compensation: { x: 0, y: 0 },
      overId: undefined,
      overContainerId: undefined,
      order: ["a", "b", "c"],
    });
  });

  it("ends on release with the order the list would take, and goes idle only on settle", () => {
    const drag = fixture();
    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(52, 40);
    drag.releaseTo(52, 40);

    expect(drag.types).toEqual(["start", "move", "over", "end"]);
    expect(drag.events.at(-1)).toMatchObject({
      type: "end",
      snapshot: { phase: "settling", activeId: "b", overId: "a", order: ["b", "a", "c"] },
    });
    expect(drag.controller.snapshot.phase).toBe("settling");

    drag.controller.settle();
    expect(drag.controller.snapshot.phase).toBe("idle");
    expect(drag.controller.snapshot.activeId).toBeUndefined();
    // settle() is the host's own animation ending: the drop is not announced twice.
    expect(drag.types).toEqual(["start", "move", "over", "end"]);
  });

  it("collides at the release point when activation and release share a single move", () => {
    // A fast flick: the press travels the whole distance in one sample, so the
    // tracker activates on that move and the release lands before any further
    // move arrives. The drop must still resolve `over` where the pointer let go.
    const drag = fixture();
    drag.press("b");
    drag.moveTo(50, 40);
    drag.releaseTo(50, 40);

    expect(drag.events.at(-1)).toMatchObject({
      type: "end",
      snapshot: { phase: "settling", activeId: "b", overId: "a", order: ["b", "a", "c"] },
    });
  });

  it("keeps the dragged item under the pointer across a fast drag", () => {
    // The drag's delta is measured from the press, not from the point where the
    // activation threshold happened to trip: a first sample that crosses the
    // threshold by a row must not leave the preview a row behind the pointer.
    const drag = fixture();
    drag.press("b");
    drag.moveTo(50, 175);
    drag.moveTo(50, 40);

    expect(drag.controller.snapshot.delta).toEqual({ x: 0, y: -110 });
    expect(drag.controller.snapshot.overId).toBe("a");
  });

  it("arms nothing and reports nothing after dispose mid-drag", () => {
    const drag = fixture();
    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(52, 40);
    expect(drag.types).toEqual(["start", "move", "over"]);

    drag.controller.dispose();
    drag.moveTo(52, 30);
    drag.releaseTo(52, 30);
    drag.escape();
    // A fresh press finds no pointerdown listener at all.
    drag.press("b");
    drag.moveTo(52, 150);

    expect(drag.types).toEqual(["start", "move", "over"]);
  });

  it("attaches and detaches twice safely, and a detached attachment stops listening", () => {
    const drag = fixture({ collision: () => undefined, autoAttach: false });
    const node = drag.nodeFor("b");
    const first = drag.controller.attach(node);
    const second = drag.controller.attach(node);

    first();
    // The second detach of the same attach must not tear down the other attachment.
    first();

    drag.press("b");
    drag.moveTo(52, 150);
    expect(drag.types).toEqual(["start"]);
    drag.releaseTo(52, 150);
    expect(drag.types).toEqual(["start", "end"]);

    second();
    drag.press("b");
    drag.moveTo(52, 150);
    expect(drag.types).toEqual(["start", "end"]);
  });

  it("starts the drag from the handle rather than from the whole element", () => {
    const drag = fixture({ collision: () => undefined, autoAttach: false });
    const node = drag.nodeFor("b");
    const handle = document.createElement("span");
    node.element.appendChild(handle);
    const stop = drag.controller.attach({ ...node, handle });

    // The row itself stays clickable: only its handle starts a drag.
    drag.press("b");
    drag.moveTo(52, 150);
    expect(drag.events).toEqual([]);

    handle.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 150, timeStamp: clock }));
    drag.moveTo(54, 150);
    expect(drag.types).toEqual(["start"]);
    stop();
  });

  it("resolves a droppable that is not draggable, and reports the container it belongs to", () => {
    const drag = fixture({ autoAttach: false });
    drag.space.registerDroppable({ id: "bin", element: mount(), containerId: "board" });
    drag.space.place("bin", { x: 0, y: 380, width: 100, height: 100 });
    drag.controller.attach(drag.nodeFor("b"));

    drag.press("b");
    drag.moveTo(52, 150);
    // 280 px down: b's rect now sits on the bin, which is not part of the list's order.
    drag.moveTo(52, 430);

    expect(drag.controller.snapshot.overId).toBe("bin");
    expect(drag.controller.snapshot.overContainerId).toBe("board");
    expect(drag.controller.snapshot.order).toEqual(["a", "b", "c"]);
  });

  it("plans the movement of every item that changes slot, and nothing else", () => {
    const drag = fixture();
    // Idle: no drag, no plan.
    expect(drag.controller.plan().size).toBe(0);

    drag.press("b");
    drag.moveTo(52, 150);
    // Dragging, but over nothing: no slot has changed yet.
    expect(drag.controller.plan().size).toBe(0);

    drag.moveTo(52, 40);
    const plan = drag.controller.plan();
    // The active row is absent (it follows the pointer) and c keeps its slot, so a is the
    // only item that moves: onto the slot b vacated.
    expect([...plan.entries()]).toEqual([["a", { x: 0, y: 100 }]]);

    drag.releaseTo(52, 40);
    // Settling: the host's animation owns the movement now, so the plan is withdrawn.
    expect(drag.controller.plan().size).toBe(0);
  });

  it("runs on the space, cache and document it creates when the host passes none", () => {
    const loop = createManualFrameLoop();
    loops.push(loop);
    const element = mount();
    const events: DragLifecycleEvent[] = [];
    const controller = createDragController({ frame: loop });
    // jsdom measures every box as zero, so this drag is over nothing: what is being proved is
    // that the node was registered in the space the controller owns (a node it cannot measure
    // is dropped at activation) and that the document came from the global one.
    const stop = controller.attach({ id: "only", element });
    controller.subscribe((event) => {
      events.push(event as unknown as DragLifecycleEvent);
    });

    element.dispatchEvent(pointerEvent("pointerdown", { clientX: 0, clientY: 0, timeStamp: clock }));
    clock += 10;
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 4, clientY: 0, timeStamp: clock }));
    expect(events.map((event) => event.type)).toEqual(["start"]);
    expect(controller.snapshot).toMatchObject({
      phase: "dragging",
      activeId: "only",
      delta: { x: 0, y: 0 },
    });

    clock += 10;
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 4, clientY: 30, timeStamp: clock }));
    clock += 10;
    document.dispatchEvent(pointerEvent("pointerup", { clientX: 4, clientY: 30, timeStamp: clock }));
    expect(events.map((event) => event.type)).toEqual(["start", "move", "end"]);

    // Disposing ends the space and the cache it owned, and a late attach installs nothing.
    controller.dispose();
    stop();
    controller.attach({ id: "only", element })();
    expect(events.map((event) => event.type)).toEqual(["start", "move", "end"]);
  });

  it("starts the drag at the activation distance the host chose", () => {
    const drag = fixture({ collision: () => undefined, activation: { distance: 8 } });

    // The fixture presses b at (50, 150); 5 px of travel is inside the host's threshold.
    drag.press("b");
    drag.moveTo(55, 150);
    expect(drag.events).toEqual([]);

    // 8 px is the threshold: the drag begins at the activation point, at delta zero.
    drag.moveTo(58, 150);
    expect(drag.types).toEqual(["start"]);
    expect(drag.controller.snapshot.delta).toEqual({ x: 0, y: 0 });
  });

  it("reports nothing for a click that never travelled", () => {
    const drag = fixture({ collision: () => undefined });

    drag.press("b");
    drag.releaseTo(50, 150);

    // A click and a drag share a press: nothing travelled, so nothing is announced and the
    // machine was never started.
    expect(drag.events).toEqual([]);
    expect(drag.controller.snapshot).toEqual({
      phase: "idle",
      activeId: undefined,
      delta: { x: 0, y: 0 },
      compensation: { x: 0, y: 0 },
      overId: undefined,
      overContainerId: undefined,
      // The idle order is the registered list even though no drag has measured it: "the order
      // the list would have" must not depend on whether a drag has happened yet.
      order: ["a", "b", "c"],
    });

    // The abandoned press left nothing behind: the next gesture is read from its own press.
    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(52, 170);
    expect(drag.types).toEqual(["start", "move"]);
    expect(drag.controller.snapshot.delta).toEqual({ x: 2, y: 20 });
  });

  it("drops a press on a node the space never measured", () => {
    const drag = fixture({ collision: () => undefined, autoAttach: false });
    const orphan = { id: "orphan", element: mount() };
    const detach = drag.controller.attach(orphan);
    // The space has no rect for "orphan": starting would move it from 0,0 and teleport it.
    orphan.element.dispatchEvent(
      pointerEvent("pointerdown", { clientX: 10, clientY: 10, timeStamp: clock }),
    );

    drag.moveTo(20, 10);
    drag.moveTo(40, 10);

    expect(drag.events).toEqual([]);
    expect(drag.controller.snapshot.phase).toBe("idle");
    detach();
  });

  it("does not let a second pointer start a second drag", () => {
    const drag = fixture({ collision: () => undefined });

    drag.nodeFor("a").element.dispatchEvent(
      pointerEvent("pointerdown", { pointerId: 1, clientX: 50, clientY: 50, timeStamp: clock }),
    );
    document.dispatchEvent(
      pointerEvent("pointermove", { pointerId: 1, clientX: 52, clientY: 50, timeStamp: clock }),
    );
    expect(drag.types).toEqual(["start"]);

    // A second finger lands on another row while the first drag is in flight. Its tracker
    // reports a press, an activation, moves and a release; the controller owns one drag.
    drag.nodeFor("b").element.dispatchEvent(
      pointerEvent("pointerdown", { pointerId: 2, clientX: 50, clientY: 150, timeStamp: clock }),
    );
    document.dispatchEvent(
      pointerEvent("pointermove", { pointerId: 2, clientX: 60, clientY: 250, timeStamp: clock }),
    );
    document.dispatchEvent(
      pointerEvent("pointerup", { pointerId: 2, clientX: 60, clientY: 250, timeStamp: clock }),
    );

    expect(drag.types).toEqual(["start"]);
    expect(drag.controller.snapshot.activeId).toBe("a");

    // The first pointer still owns it: its next move is a move of the same drag.
    document.dispatchEvent(
      pointerEvent("pointermove", { pointerId: 1, clientX: 52, clientY: 70, timeStamp: clock }),
    );
    expect(drag.controller.snapshot.delta).toEqual({ x: 2, y: 20 });
    document.dispatchEvent(
      pointerEvent("pointerup", { pointerId: 1, clientX: 52, clientY: 70, timeStamp: clock }),
    );
    expect(drag.types).toEqual(["start", "move", "end"]);
  });

  it("re-measures before colliding on a move, not only on a frame", () => {
    const drag = fixture();
    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(52, 40);
    expect(drag.controller.snapshot.overId).toBe("a");

    // The list scrolls under the drag and the frame has not run: the snapshot still holds the
    // pre-scroll answer, because nothing has resolved the change yet.
    drag.space.place("a", { x: 0, y: -200, width: 100, height: 100 });
    drag.space.place("c", { x: 0, y: 0, width: 100, height: 100 });
    drag.scroll();
    expect(drag.controller.snapshot.overId).toBe("a");

    // A move is a stronger commitment than a frame: it collides against the fresh rects.
    // Past c's new middle the slot algebra resolves c where the stale rects said a.
    drag.moveTo(52, 80);
    expect(drag.controller.snapshot.overId).toBe("c");
    expect(drag.types.slice(-2)).toEqual(["move", "over"]);
    // No frame ran, so nothing had to re-measure through the space: the move itself did.
    expect(drag.space.invalidations).toBe(0);
  });

  it("resolves the drop against fresh rects when the release arrives before a frame", () => {
    const drag = fixture();
    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(52, 40);
    expect(drag.controller.snapshot.overId).toBe("a");

    drag.space.place("a", { x: 0, y: -200, width: 100, height: 100 });
    drag.space.place("c", { x: 0, y: 0, width: 100, height: 100 });
    drag.scroll();

    drag.releaseTo(52, 80);

    // The drop the host receives names c, not the row the drag was over before the scroll:
    // a release that lands before the frame must not commit the stale target.
    expect(drag.types.at(-1)).toBe("end");
    expect(drag.controller.snapshot).toMatchObject({
      phase: "settling",
      activeId: "b",
      overId: "c",
      order: ["a", "c", "b"],
    });
    expect(drag.space.invalidations).toBe(0);
  });

  it("publishes nothing when a re-measure changes neither the target nor the order", () => {
    const drag = fixture();
    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(52, 40);
    const announced = drag.types.length;

    // One row moves 10 px down: b is still over a, and the order the list would take is the
    // same ids in the same places. Re-measuring is work; announcing it would be a render for
    // nothing.
    drag.space.place("a", { x: 0, y: 10, width: 100, height: 100 });
    drag.scroll();
    drag.loop.advance(16);

    expect(drag.controller.snapshot.overId).toBe("a");
    expect(drag.controller.snapshot.order).toEqual(["b", "a", "c"]);
    expect(drag.types).toHaveLength(announced);
    // It did re-measure: the space was invalidated exactly once by the frame.
    expect(drag.space.invalidations).toBe(1);
  });

  it("publishes move when a re-measure changes only the order", () => {
    // A host ordering that can change its mind without the target moving. Nonsense as a
    // policy; it exists to prove the order channel is compared, not only the over id.
    let reversed = false;
    const drag = fixture({
      ordering: ({ order }) => (reversed ? [...order].reverse() : order),
    });
    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(52, 40);
    expect(drag.controller.snapshot.overId).toBe("a");
    expect(drag.controller.snapshot.order).toEqual(["a", "b", "c"]);

    reversed = true;
    drag.scroll();
    drag.loop.advance(16);

    expect(drag.types.at(-1)).toBe("move");
    expect(drag.controller.snapshot.overId).toBe("a");
    expect(drag.controller.snapshot.order).toEqual(["c", "b", "a"]);
  });

  it("measures only what it can, and never counts one row twice", () => {
    const drag = fixture();
    // Three registrations a drag has to answer around: a row with no rect yet, a droppable
    // that cannot be measured, and a droppable sharing a row's id.
    drag.space.registerDraggable({ id: "ghost", element: mount() });
    drag.space.registerDroppable({ id: "phantom", element: mount() });
    drag.space.registerDroppable({ id: "a", element: mount() });

    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(52, 40);

    expect(drag.controller.snapshot.overId).toBe("a");
    // No ghost row in the order, and a appears once: the list is what the engine measured.
    expect(drag.controller.snapshot.order).toEqual(["b", "a", "c"]);
    // The droppable "a" declares no container, so the answer is the root's.
    expect(drag.controller.snapshot.overContainerId).toBeUndefined();
  });

  it("measures nothing on a scroll or a frame while no drag is in flight", () => {
    const drag = fixture();

    drag.scroll();
    drag.loop.advance(16);

    // A stale-rect notification with no drag to re-resolve is not work worth a measurement.
    expect(drag.space.invalidations).toBe(0);
    expect(drag.events).toEqual([]);
  });

  it("settles silently, and only for a drag that is settling", () => {
    const drag = fixture({ collision: () => undefined });
    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(52, 170);
    expect(drag.controller.snapshot.phase).toBe("dragging");

    // The host's animation finished after nothing: there is no settle to apply.
    drag.controller.settle();
    expect(drag.controller.snapshot.phase).toBe("dragging");
    expect(drag.types).toEqual(["start", "move"]);

    drag.releaseTo(52, 170);
    expect(drag.controller.snapshot.phase).toBe("settling");
    drag.controller.settle();
    expect(drag.controller.snapshot.phase).toBe("idle");

    // After dispose a late settle call is inert rather than a resurrection.
    drag.controller.dispose();
    drag.controller.settle();
    expect(drag.controller.snapshot.phase).toBe("idle");
  });

  it("reports no cancel for a cancel with no drag in flight", () => {
    const drag = fixture({ collision: () => undefined });

    // An unmount handler calls cancel() unconditionally; the host must not hear a drag it
    // never had announced as cancelled.
    drag.controller.cancel("route-change");
    expect(drag.events).toEqual([]);
    expect(drag.controller.snapshot.phase).toBe("idle");

    // And the next press still starts normally.
    drag.press("a");
    drag.moveTo(52, 40);
    expect(drag.types).toEqual(["start"]);
  });

  it("reports a zero viewport when it was built without a document", () => {
    const loop = createManualFrameLoop();
    loops.push(loop);
    const element = mount();
    const viewports: Size[] = [];
    const modifier: Modifier = (state) => {
      viewports.push(state.viewport);
      return state.point;
    };

    // A controller can be created before any document exists (a server render, a worker): the
    // global is only the fallback, and a viewport with no window to read is zero rather than
    // a throw. The press still works, because the element carries its own document.
    vi.stubGlobal("document", undefined);
    const controller = createDragController({ frame: loop, modifiers: [modifier] });
    try {
      const events: DragLifecycleEvent[] = [];
      const stop = controller.attach({ id: "only", element });
      controller.subscribe((event) => {
        events.push(event as unknown as DragLifecycleEvent);
      });

      element.dispatchEvent(
        pointerEvent("pointerdown", { clientX: 0, clientY: 0, timeStamp: clock }),
      );
      clock += 10;
      element.ownerDocument.dispatchEvent(
        pointerEvent("pointermove", { clientX: 4, clientY: 0, timeStamp: clock }),
      );
      clock += 10;
      element.ownerDocument.dispatchEvent(
        pointerEvent("pointermove", { clientX: 4, clientY: 20, timeStamp: clock }),
      );

      expect(events.map((event) => event.type)).toEqual(["start", "move"]);
      expect(viewports).toEqual([{ width: 0, height: 0 }]);
      stop();
      controller.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lets the host's ordering decide the order the list would take", () => {
    // Reversing is nonsense as a policy; it exists to prove the hook is consulted rather than
    // applySort being hardwired into the controller.
    const drag = fixture({ ordering: ({ order }) => [...order].reverse() });

    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(52, 40);

    expect(drag.controller.snapshot.overId).toBe("a");
    expect(drag.controller.snapshot.order).toEqual(["c", "b", "a"]);
  });
});

describe("the order an idle controller reports", () => {
  // The gap this closes: an idle controller used to answer with an empty order until a drag had
  // measured the list, so a host rendering "the order the list would have" had to special-case
  // "before the first drag". The order is now derived from the registry when nothing has been
  // measured, from the committed result after a drop, and reconciled when rows come and go.

  it("is the registered list before any drag has measured it", () => {
    const drag = fixture();
    expect(drag.controller.snapshot.order).toEqual(["a", "b", "c"]);
  });

  it("is the order the drop left behind, not the order the rows registered in", () => {
    const drag = fixture();
    drag.press("b");
    drag.moveTo(52, 150);
    drag.moveTo(52, 40);
    drag.releaseTo(52, 40);
    drag.controller.settle();

    expect(drag.controller.snapshot.phase).toBe("idle");
    expect(drag.controller.snapshot.order).toEqual(["b", "a", "c"]);
  });

  it("gains a row registered while idle, without announcing a drag event", () => {
    const drag = fixture();
    const late: DraggableNode = { id: "d", element: mount() };
    drag.space.registerDraggable(late);
    drag.space.place("d", { x: 0, y: 300, width: 100, height: 100 });
    drag.loop.advance(16);

    expect(drag.controller.snapshot.order).toEqual(["a", "b", "c", "d"]);
    // A page that mounted a row is not a drag: no event, only an answer when asked.
    expect(drag.events).toEqual([]);
  });

  it("loses a row that unregisters while idle", () => {
    const drag = fixture();
    const unregister = drag.space.registerDraggable({ id: "d", element: mount() });
    drag.space.place("d", { x: 0, y: 300, width: 100, height: 100 });
    drag.loop.advance(16);
    expect(drag.controller.snapshot.order).toContain("d");

    unregister();
    expect(drag.controller.snapshot.order).toEqual(["a", "b", "c"]);
  });

  it("answers with the same object while nothing about the list changed", () => {
    const drag = fixture();
    const first = drag.controller.snapshot;
    // Hosts put this in dependency arrays: a fresh object per read would re-render for nothing.
    expect(drag.controller.snapshot).toBe(first);
    expect(drag.controller.snapshot).toBe(first);
  });

  it("follows a host ordering with no drag in flight, once it has been resolved", () => {
    // The ordering is the host's: a reverse ordering means the idle answer after a drag is the
    // resolved one, not the registration order the space happens to hold.
    const drag = fixture({
      ordering: ({ order }) => [...order].reverse(),
    });
    drag.press("a");
    drag.moveTo(50, 120);
    drag.releaseTo(50, 120);
    drag.controller.settle();
    expect(drag.controller.snapshot.order).toEqual(["c", "b", "a"]);
  });
});

describe("attach on a space the controller did not build", () => {
  it("registers a node it was handed, so the drag can start", () => {
    // The bug this pins: `attach` used to register only when the controller had created its
    // own space (`ownsSpace`). A controller handed a space — which is what a `motion.div drag`
    // outside a DndContext does, and what a host does when two controllers share one space —
    // registered nothing, so `beginDrag` found no rect and dropped the press. The drag never
    // started: no start event, no move, no transform. Every existing test registered its nodes
    // by hand, which is why none of them caught it.
    const space = createFakeSpace();
    const cache = createFakeCache();
    const loop = createManualFrameLoop();
    loops.push(loop);
    const events: DragLifecycleEvent[] = [];
    const controller = createDragController({
      space,
      cache,
      frame: loop,
      document,
      collision: () => undefined,
      onEvent: (event) => {
        events.push(event as unknown as DragLifecycleEvent);
      },
    });
    controllers.push(controller);

    // The node is *not* registered: the controller is expected to do it.
    const element = mount();
    const node: DraggableNode = { id: "solo", element };
    space.place("solo", { x: 0, y: 0, width: 100, height: 100 });
    controller.attach(node);

    element.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 50 }));
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 80, clientY: 50, timeStamp: 1010 }));

    // `start` is the assertion: before the fix there was no event at all, because the press
    // was dropped for want of a rect. The travel of this first move is consumed by activation
    // (the origin is seeded at the press point), which is the same protocol the compat suite
    // documents — so the drag is confirmed started, not by a following `move`.
    expect(events.map((event) => event.type)).toEqual(["start"]);
  });

  it("leaves a node another controller already registered alone", () => {
    // The other half: registering unconditionally would put one element in the space twice,
    // and `draggables()` would report it twice. The registration that exists is kept.
    const space = createFakeSpace();
    const cache = createFakeCache();
    const loop = createManualFrameLoop();
    loops.push(loop);
    const controller = createDragController({ space, cache, frame: loop, document, collision: () => undefined });
    controllers.push(controller);

    const element = mount();
    const node: DraggableNode = { id: "shared", element };
    const unregister = space.registerDraggable(node);
    expect(space.draggables()).toHaveLength(1);

    const detach = controller.attach(node);
    // Attaching did not register a second copy.
    expect(space.draggables()).toHaveLength(1);

    detach();
    // And detaching did not unregister the host's own entry either.
    expect(space.draggables()).toHaveLength(1);
    unregister();
  });
});

describe("controller Phase 2A hardening", () => {
  it("ignores disabled droppables and supports pointerWithin directly", () => {
    const space = createFakeSpace();
    const cache = createFakeCache();
    const loop = createManualFrameLoop();
    loops.push(loop);

    const elA = mount();
    const elDisabled = mount();
    const elEnabled = mount();

    space.registerDraggable({ id: "a", element: elA });
    space.registerDroppable({ id: "zone-disabled", element: elDisabled, disabled: true });
    space.registerDroppable({ id: "zone-enabled", element: elEnabled, containerId: "col-1" });
    space.place("a", { x: 0, y: 0, width: 50, height: 50 });
    space.place("zone-disabled", { x: 40, y: 40, width: 40, height: 40 });
    space.place("zone-enabled", { x: 0, y: 0, width: 200, height: 200 });

    const controller = createDragController({
      space,
      cache,
      frame: loop,
      document,
      collision: pointerWithin,
    });
    controllers.push(controller);
    controller.attach({ id: "a", element: elA });

    elA.dispatchEvent(pointerEvent("pointerdown", { clientX: 10, clientY: 10 }));
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 55, clientY: 55, timeStamp: 1010 }));
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 60, clientY: 60, timeStamp: 1020 }));

    // Pointer (60, 60) is inside the smaller zone-disabled box, but disabled: true skips it
    // so the enabled outer zone wins and resolves its containerId.
    expect(controller.snapshot.overId).toBe("zone-enabled");
    expect(controller.snapshot.overContainerId).toBe("col-1");
  });

  it("skips overflow: hidden ancestors during autoscroll", () => {
    const loop = createManualFrameLoop();
    loops.push(loop);
    const space = createFakeSpace();
    const cache = createFakeCache();

    const clipped = document.createElement("div");
    Object.defineProperty(clipped, "clientHeight", { configurable: true, value: 100 });
    Object.defineProperty(clipped, "scrollHeight", { configurable: true, value: 500 });
    clipped.style.overflowY = "hidden";
    clipped.scrollTop = 50;
    document.body.appendChild(clipped);
    mounted.push(clipped);

    const item = document.createElement("div");
    clipped.appendChild(item);
    mounted.push(item);

    clipped.getBoundingClientRect = () =>
      ({ x: 0, y: 0, width: 200, height: 100, top: 0, left: 0, right: 200, bottom: 100, toJSON: () => ({}) }) as DOMRect;
    space.registerDraggable({ id: "item", element: item });
    space.place("item", { x: 0, y: 0, width: 100, height: 40 });

    const controller = createDragController({
      space,
      cache,
      frame: loop,
      document,
      autoScroll: { threshold: 30, maxSpeed: 600 },
    });
    controllers.push(controller);
    controller.attach({ id: "item", element: item });

    item.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 20 }));
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 95, timeStamp: 1010 }));
    loop.advance(16);
    loop.advance(32);

    expect(clipped.scrollTop).toBe(50);
  });
});
