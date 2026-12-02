/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ManualFrameLoop, RectCache } from "@bevelo/runtime";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { Strategy } from "../src/pure/collision";
import type { Point, Rect } from "../src/pure/geometry";
import { createDragController } from "../src/live/controller";
import { createDragSelection } from "../src/live/multi";
import type { DragSelection, DragSelectionDrop } from "../src/live/multi";
import type {
  DragController,
  DragLifecycleEvent,
  DragSnapshot,
  DragSpace,
  DraggableNode,
  DroppableNode,
  Plan,
  PlanEntry,
} from "../src/live/types";

// jsdom 26 has no PointerEvent, so the pointer-only fields are defined on a MouseEvent, the
// way the controller's suite does it: the tracker reads only those fields, and a real
// browser needs none of this.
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

/** A registry over a map of rects: jsdom lays nothing out, so the space is faked. */
interface FakeSpace extends DragSpace {
  place(id: string, rect: Rect): void;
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
    cache: () => cacheStub,
    rectOf: (id) => rects.get(id),
    invalidate: () => { },
    dispose: () => {
      draggables.clear();
      droppables.clear();
    },
    place(id, rect) {
      rects.set(id, rect);
    },
  };
}

/** The cache the controller listens to; the space owns measuring, so this only goes stale. */
interface FakeCache extends RectCache {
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
const selections: DragSelection[] = [];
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
  readonly events: DragLifecycleEvent[];
  /** The event types so far, in order. */
  readonly types: readonly string[];
  /** The centre of a row's measured rect: where a press lands. */
  center(id: string): Point;
  press(id: string): void;
  moveTo(x: number, y: number): void;
  releaseTo(x: number, y: number): void;
}

interface FixtureOptions {
  readonly collision?: Strategy;
  /** Attach the three rows to the controller; the listener test opts out. */
  readonly autoAttach?: boolean;
}

function fixture(options: FixtureOptions = {}): Fixture {
  const space = createFakeSpace();
  const cache = createFakeCache();
  const loop = createManualFrameLoop();
  loops.push(loop);
  const events: DragLifecycleEvent[] = [];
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
    ...(options.collision === undefined ? {} : { collision: options.collision }),
  });
  controllers.push(controller);
  controller.subscribe((event) => {
    events.push(event);
  });

  if (options.autoAttach !== false) {
    for (const node of nodes.values()) controller.attach(node);
  }

  const center = (id: string): Point => {
    const rect = space.rectOf(id);
    if (rect === undefined) throw new Error("the fixture has no rect for " + id);
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  };

  return {
    controller,
    events,
    get types(): readonly string[] {
      return events.map((event) => event.type);
    },
    center,
    press(id) {
      const node = nodeFor(nodes, id);
      const at = center(id);
      node.element.dispatchEvent(pointerEvent("pointerdown", { clientX: at.x, clientY: at.y, timeStamp: clock }));
    },
    moveTo(x, y) {
      clock += 10;
      document.dispatchEvent(pointerEvent("pointermove", { clientX: x, clientY: y, timeStamp: clock }));
    },
    releaseTo(x, y) {
      clock += 10;
      document.dispatchEvent(pointerEvent("pointerup", { clientX: x, clientY: y, timeStamp: clock }));
    },
  };
}

/**
 * A controller plus the selection layer a host would keep beside it.
 *
 * A real controller over real divs, a fake space for the rects: jsdom measures every box as
 * zero, and the point of the fake is the layout, not the elements.
 */
interface SelectionFixture {
  readonly drag: Fixture;
  readonly selection: DragSelection;
  /** What the host's selection state says; mutable so a test can change it mid-drag. */
  select(ids: readonly string[]): void;
  /** The ids each start reported, in order. */
  readonly started: (readonly string[])[];
  /** Every drop, in order. */
  readonly drops: DragSelectionDrop[];
  /** How many times the layer read the host's selection. */
  readonly reads: number;
}

function selectionFixture(
  options: FixtureOptions & { readonly selected?: readonly string[] } = {},
): SelectionFixture {
  const drag = fixture(options);
  const started: (readonly string[])[] = [];
  const drops: DragSelectionDrop[] = [];
  let selected = options.selected ?? [];
  let reads = 0;
  const selection = createDragSelection({
    controller: drag.controller,
    ids: () => {
      reads += 1;
      return selected;
    },
  });
  selections.push(selection);
  selection.onDragStart((ids) => started.push(ids));
  selection.onDrop((drop) => drops.push(drop));

  return {
    drag,
    selection,
    select: (ids) => {
      selected = ids;
    },
    started,
    drops,
    get reads(): number {
      return reads;
    },
  };
}

/**
 * Presses the row and travels by (dx, dy) from the activation point.
 *
 * Activation is a 2 px move along x, because the tracker will not call a press a drag until
 * it travels; the drag's delta is measured from that activation point, so the second move is
 * an exact delta rather than an almost-exact one.
 */
function dragBy(drag: Fixture, id: string, dx: number, dy: number): void {
  const at = drag.center(id);
  drag.press(id);
  drag.moveTo(at.x + 2, at.y);
  drag.moveTo(at.x + 2 + dx, at.y + dy);
}

/**
 * A controller the test drives event by event.
 *
 * The cases below are contract violations the real controller cannot produce — a start with
 * no primary, an end nobody started, a measured order that leaves the primary out — so the
 * layer's defence against them can only be pinned by a controller that emits what the real one
 * promises never to. Everything else in this file uses a real controller over real divs.
 */
interface ScriptedController extends DragController {
  emit(event: DragLifecycleEvent): void;
}

function snapshotWith(
  phase: DragSnapshot["phase"],
  activeId: string | undefined,
  order: readonly string[],
): DragSnapshot {
  return {
    phase,
    activeId,
    delta: { x: 0, y: 0 },
    compensation: { x: 0, y: 0 },
    overId: undefined,
    overContainerId: undefined,
    order,
  };
}

function scriptedController(): ScriptedController {
  const listeners = new Set<(event: DragLifecycleEvent) => void>();
  let snapshot: DragSnapshot = snapshotWith("idle", undefined, []);
  return {
    attach: () => () => { },
    get snapshot(): DragSnapshot {
      return snapshot;
    },
    subscribe: (listener: (event: DragLifecycleEvent) => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    cancel: () => { },
    settle: () => { },
    plan: () => new Map<string, PlanEntry>(),
    dispose: () => {
      listeners.clear();
    },
    emit(event) {
      snapshot = event.snapshot;
      // A copy, the way the real controller iterates: a listener may unsubscribe mid-notify.
      for (const listener of [...listeners]) listener(event);
    },
  };
}

afterEach(() => {
  for (const selection of selections.splice(0)) selection.dispose();
  for (const controller of controllers.splice(0)) controller.dispose();
  for (const loop of loops.splice(0)) loop.dispose();
  for (const element of mounted.splice(0)) element.remove();
  vi.restoreAllMocks();
});

describe("createDragSelection", () => {
  it("moves every selected item by one delta, with one plan entry per travelling item", () => {
    const fx = selectionFixture({ collision: () => undefined, selected: ["a", "b"] });

    dragBy(fx.drag, "a", 0, 200);

    expect(fx.started).toEqual([["a", "b"]]);
    expect(fx.selection.travelling()).toEqual(["a", "b"]);
    // Both rows take the primary's travel exactly: the group keeps its relative layout.
    // The 2 px the activating sample crossed is part of the travel too.
    expect([...fx.selection.plan().entries()]).toEqual([
      ["a", { x: 2, y: 200 }],
      ["b", { x: 2, y: 200 }],
    ]);
  });

  it("collapses the selection to the pressed item when the drag starts outside it", () => {
    const fx = selectionFixture({ collision: () => undefined, selected: ["a", "b"] });

    dragBy(fx.drag, "c", 0, -100);

    // The rule hosts forget: a press outside the selection carries that one item, not the
    // selection the host still has in state.
    expect(fx.started).toEqual([["c"]]);
    expect(fx.selection.travelling()).toEqual(["c"]);
    expect([...fx.selection.plan().entries()]).toEqual([["c", { x: 2, y: -100 }]]);
  });

  it("reports one drop with the target once and every travelling id", () => {
    const fx = selectionFixture({ selected: ["a", "b"] });

    dragBy(fx.drag, "a", 0, 250);
    // The primary is over c: its own rect has been taken 250 px down, onto the third row.
    expect(fx.drag.controller.snapshot.overId).toBe("c");
    fx.drag.releaseTo(52, 300);

    expect(fx.drops).toHaveLength(1);
    expect(fx.drops[0]).toEqual({
      primaryId: "a",
      ids: ["a", "b"],
      overId: "c",
      overContainerId: undefined,
    });
    // The set is cleared with the drag; the payload is what a host acts on.
    expect(fx.selection.travelling()).toEqual([]);
    expect(fx.drag.controller.snapshot.phase).toBe("settling");
  });

  it("carries the whole selection past the controller's slot plan for the cargo", () => {
    const fx = selectionFixture({ selected: ["a", "b"] });

    dragBy(fx.drag, "a", 0, 250);

    const controllerPlan = new Map(fx.drag.controller.plan());
    // The controller moves the rows that change slot: b closes the gap a left, c too.
    expect(controllerPlan.get("b")).toEqual({ x: 0, y: -100 });
    expect(controllerPlan.get("c")).toEqual({ x: 0, y: -100 });

    const plan = fx.selection.plan();
    // b travels with the pointer, so the slot movement is overridden by the group's delta...
    expect(plan.get("b")).toEqual({ x: 2, y: 250 });
    // ...while a row that is not travelling keeps the controller's answer untouched.
    expect(plan.get("c")).toEqual(controllerPlan.get("c"));
    // One entry per travelling item, plus the rows left behind.
    expect([...plan.keys()]).toEqual(["a", "b", "c"]);
  });

  it("adds no cargo when exactly one item is selected", () => {
    const fx = selectionFixture({ selected: ["a"] });

    dragBy(fx.drag, "a", 0, 250);

    expect(fx.started).toEqual([["a"]]);
    expect(fx.selection.travelling()).toEqual(["a"]);
    const plan: Plan = fx.selection.plan();
    const controllerPlan = fx.drag.controller.plan();
    const delta = fx.drag.controller.snapshot.delta;
    // The only entry beyond the controller's plan is the primary's own drag — the entry a
    // single-item host writes itself. No other row is treated as cargo.
    expect(plan.get("a")).toEqual(delta);
    for (const [id, entry] of controllerPlan) {
      expect(plan.get(id)).toEqual(entry);
    }
    expect(plan.size).toBe(controllerPlan.size + 1);

    fx.drag.releaseTo(52, 300);
    expect(fx.drops[0]?.ids).toEqual(["a"]);
  });

  it("adds no DOM listeners and starts nothing of its own", () => {
    const drag = fixture({ collision: () => undefined, autoAttach: false });
    const attach = vi.spyOn(drag.controller, "attach");
    const listenOnElement = vi.spyOn(Element.prototype, "addEventListener");
    const listenOnDocument = vi.spyOn(document, "addEventListener");

    const selection = createDragSelection({ controller: drag.controller, ids: () => ["a", "b"] });
    selections.push(selection);

    // The layer only observes the controller: it attaches nothing and installs no listener,
    // so a host that never attached anything sees no drag at all.
    expect(attach).not.toHaveBeenCalled();
    expect(listenOnElement).not.toHaveBeenCalled();
    expect(listenOnDocument).not.toHaveBeenCalled();

    drag.press("a");
    drag.moveTo(52, 50);
    drag.moveTo(52, 250);
    expect(drag.events).toEqual([]);
    expect(selection.travelling()).toEqual([]);
    expect(selection.plan().size).toBe(0);
  });

  it("disposes without touching the controller", () => {
    const fx = selectionFixture({ collision: () => undefined, selected: ["a", "b"] });

    fx.selection.dispose();
    // Idempotence is part of the contract every other live object has.
    fx.selection.dispose();

    // The host's controller is still the one drag engine in the page.
    dragBy(fx.drag, "b", 0, 100);
    expect(fx.drag.types).toEqual(["start", "move"]);
    expect(fx.drag.controller.snapshot.delta).toEqual({ x: 2, y: 100 });
    fx.drag.releaseTo(52, 250);
    expect(fx.drag.types).toEqual(["start", "move", "end"]);

    // The disposed layer heard none of it, and reports nothing.
    expect(fx.started).toEqual([]);
    expect(fx.drops).toEqual([]);
    expect(fx.selection.travelling()).toEqual([]);
    expect(fx.selection.plan().size).toBe(0);
  });

  it("freezes the travelling set when the drag starts", () => {
    const fx = selectionFixture({ collision: () => undefined, selected: ["a", "b"] });

    dragBy(fx.drag, "a", 0, 0);
    expect(fx.selection.travelling()).toEqual(["a", "b"]);
    expect(fx.reads).toBe(1);

    // The host's selection changes mid-drag (a keyboard shortcut, a remote update). The set
    // the pointer is carrying must not change under it: b is still being dragged.
    fx.select(["a"]);
    fx.drag.moveTo(52, 250);
    expect(fx.selection.travelling()).toEqual(["a", "b"]);
    expect(fx.selection.plan().has("b")).toBe(true);
    expect(fx.reads).toBe(1);
  });

  it("ignores selected ids the drag engine never measured", () => {
    const fx = selectionFixture({ collision: () => undefined, selected: ["a", "ghost", "b"] });

    dragBy(fx.drag, "a", 0, 200);
    expect(fx.selection.travelling()).toEqual(["a", "b"]);
    expect([...fx.selection.plan().keys()]).toEqual(["a", "b"]);

    fx.drag.releaseTo(52, 250);
    // A deleted row, a virtualised one or one from another list is not cargo: it never
    // moved, so it is not in the drop the host will reorder.
    expect(fx.drops[0]?.ids).toEqual(["a", "b"]);
  });

  it("treats a cancel as no drop, and starts the next drag from scratch", () => {
    const fx = selectionFixture({ selected: ["a", "b"] });

    dragBy(fx.drag, "a", 0, 40);
    expect(fx.selection.travelling()).toEqual(["a", "b"]);

    // Escape aborts through the controller; the host hears the abort from the controller it
    // already subscribes to, and a drop with a null target is exactly what it must not hear.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

    expect(fx.drag.types.at(-1)).toBe("cancel");
    expect(fx.drops).toEqual([]);
    expect(fx.selection.travelling()).toEqual([]);
    expect(fx.selection.plan().size).toBe(0);

    // The host's selection never changed, so the next drag carries it again, read afresh.
    dragBy(fx.drag, "a", 0, 40);
    expect(fx.started).toEqual([["a", "b"], ["a", "b"]]);
    expect(fx.reads).toBe(2);
  });

  it("stops delivering to a listener that unsubscribed before the drag", () => {
    const fx = selectionFixture({ selected: ["a", "b"] });
    const late = vi.fn();
    const stopStart = fx.selection.onDragStart(late);
    const stopDrop = fx.selection.onDrop(late);
    stopStart();
    stopDrop();

    dragBy(fx.drag, "a", 0, 40);
    fx.drag.releaseTo(52, 90);

    expect(late).not.toHaveBeenCalled();
    // Only that listener stopped hearing it: the layer still froze the set and still reported
    // the one drop, so an effect cleanup cannot silence the host's own channel.
    expect(fx.started).toEqual([["a", "b"]]);
    expect(fx.drops).toHaveLength(1);
  });

  it("registers no listener once disposed, and hands back a callable unsubscribe", () => {
    const fx = selectionFixture({ selected: ["a"] });
    const listener = vi.fn();
    fx.selection.dispose();

    // A host effect that runs after unmount gets an inert layer, not a callback no event can
    // ever reach — and its own cleanup is still safe to call.
    const stopStart = fx.selection.onDragStart(listener);
    const stopDrop = fx.selection.onDrop(listener);
    expect(typeof stopStart).toBe("function");
    stopStart();
    stopDrop();

    dragBy(fx.drag, "a", 0, 40);
    expect(listener).not.toHaveBeenCalled();
  });

  it("reports no drop for an end it never saw start", () => {
    const controller = scriptedController();
    const drops: DragSelectionDrop[] = [];
    const selection = createDragSelection({ controller, ids: () => ["a", "b"] });
    selections.push(selection);
    selection.onDrop((drop) => drops.push(drop));

    // A layer created mid-drag hears the end but never the start: there is no primary and no
    // travelling set, so there is nothing to report — and nothing for the host to act on.
    controller.emit({ type: "end", snapshot: snapshotWith("settling", "a", ["a", "b"]) });

    expect(drops).toEqual([]);
    expect(selection.travelling()).toEqual([]);
  });

  it("clears the travelling set when a start names no primary", () => {
    const controller = scriptedController();
    const started: (readonly string[])[] = [];
    const drops: DragSelectionDrop[] = [];
    const selection = createDragSelection({ controller, ids: () => ["a", "b"] });
    selections.push(selection);
    selection.onDragStart((ids) => started.push(ids));
    selection.onDrop((drop) => drops.push(drop));

    controller.emit({ type: "start", snapshot: snapshotWith("dragging", "a", ["a", "b"]) });
    expect(started).toEqual([["a", "b"]]);
    expect(selection.travelling()).toEqual(["a", "b"]);

    // A start with no primary is the controller breaking its contract: the safe answer is to
    // clear, because a travelling set nobody is moving would be a plan for a ghost.
    controller.emit({ type: "start", snapshot: snapshotWith("dragging", undefined, ["a", "b"]) });
    expect(selection.travelling()).toEqual([]);
    expect(started).toHaveLength(1);

    controller.emit({ type: "end", snapshot: snapshotWith("settling", undefined, ["a", "b"]) });
    expect(drops).toEqual([]);
  });

  it("carries the primary even when the measured order leaves it out", () => {
    const controller = scriptedController();
    const selection = createDragSelection({ controller, ids: () => ["b"] });
    selections.push(selection);

    // "A drag always carries its primary" is the rule that outranks the measured order: an
    // order that does not name the primary would otherwise plan a block that never moved.
    controller.emit({ type: "start", snapshot: snapshotWith("dragging", "b", ["a"]) });

    expect(selection.travelling()).toEqual(["b"]);
    expect(selection.plan().get("b")).toEqual({ x: 0, y: 0 });
  });
});
