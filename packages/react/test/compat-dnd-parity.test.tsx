/** @vitest-environment jsdom */
//
// The dnd-kit surface a migrating host actually writes, proven where it would notice: a
// keyboard drag from lift to drop, the sensors list, the type aliases, the sortable
// strategies a host passes by habit, and useDndMonitor. The dnd package's own suite covers
// arrayMove and transformCss as pure functions; this file uses them the way a host does.
//
// Every assertion is about behaviour a host can see: what changed in the live region, what
// the event carried, what the transform became. The refusals are tested too - a bridge that
// silently ignores a sensor class is the failure GAPS.14 exists to prevent.

import { useCallback, useState } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@ui-kit/runtime";
import type { ManualFrameLoop } from "@ui-kit/runtime";
// The commit a migrating host writes names the engine's `arrayMove`; this suite uses the
// permutation it is an alias of, so the bridge's own tests do not depend on the barrel that
// publishes the alias (the dnd package's suite covers `arrayMove` itself).
import { reorder } from "@ui-kit/dnd";
import type {
  DndMonitorEvent,
  DndDragEvent,
  DragEndEvent,
  DragMoveEvent,
  DragStartEvent,
  DraggableAttributes,
  SensorDescriptor,
  SensorOptions,
} from "../src/compat";
import {
  DndContext,
  KeyboardSensor,
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useDndMonitor,
  useDraggable,
  useSortable,
  verticalListSortingStrategy,
} from "../src/compat";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  for (const loop of loops.splice(0)) loop.dispose();
});

const loops: ManualFrameLoop[] = [];

function loop(): ManualFrameLoop {
  const created = createManualFrameLoop();
  loops.push(created);
  return created;
}

interface Mounted {
  readonly container: HTMLElement;
  readonly root: Root;
  rerender(element: ReactElement): void;
  unmount(): void;
}

function mount(element: ReactElement): Mounted {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(element));
  return {
    container,
    root,
    rerender(next: ReactElement): void {
      act(() => root.render(next));
    },
    unmount(): void {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function mustElement(container: ParentNode, selector: string): HTMLElement {
  const element = container.querySelector(selector);
  if (!(element instanceof HTMLElement)) throw new Error("expected an element matching " + selector);
  return element;
}

/** jsdom has no layout: each row is given the box the test wants it to have. */
function stubRect(element: Element, y: number, height = 100): void {
  const box = {
    x: 0,
    y,
    width: 100,
    height,
    top: y,
    left: 0,
    right: 100,
    bottom: y + height,
    toJSON: (): unknown => box,
  };
  Object.defineProperty(element, "getBoundingClientRect", { configurable: true, value: () => box });
}

function define(event: Event, property: string, value: unknown): void {
  Object.defineProperty(event, property, { configurable: true, value });
}

function pointerEvent(
  type: string,
  init: { readonly clientX?: number; readonly clientY?: number; readonly timeStamp?: number } = {},
): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  define(event, "pointerId", 1);
  define(event, "isPrimary", true);
  define(event, "pointerType", "mouse");
  define(event, "timeStamp", init.timeStamp ?? 1000);
  return event as unknown as PointerEvent;
}

function keyEvent(key: string, shiftKey = false): KeyboardEvent {
  return new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true });
}

/** The message a refused render threw, with React's own error log silenced. */
function refusalOf(element: ReactElement): string {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  let message = "";
  try {
    act(() => root.render(element));
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  } finally {
    spy.mockRestore();
    act(() => root.unmount());
    container.remove();
  }
  return message;
}

const KEYBOARD_SENSORS = [
  { sensor: KeyboardSensor, options: { coordinateGetter: sortableKeyboardCoordinates } },
];

// ---------------------------------------------------------------------------
// The keyboard path
// ---------------------------------------------------------------------------

interface RowProbe {
  transform: string;
  isDragging: string;
}

describe("DndContext sensors: the keyboard path", () => {
  it("lifts, moves and drops with the engine's keyboard sensor, announcing every step", () => {
    const frames = loop();
    const started: DragStartEvent[] = [];
    const moved: DragMoveEvent[] = [];
    const ended: DragEndEvent[] = [];
    const monitored: DndMonitorEvent[] = [];
    const probe: RowProbe = { transform: "none", isDragging: "false" };

    function Row({ id }: { readonly id: string }): ReactElement {
      const state = useSortable({ id });
      probe.transform = state.transform === null ? "none" : state.transform.x + "," + state.transform.y;
      probe.isDragging = String(state.isDragging);
      // The bag a host spreads: this is what makes the row reachable by keyboard.
      return (
        <div
          ref={state.setNodeRef}
          {...state.attributes}
          data-sort={id}
          data-transform={probe.transform}
          data-dragging={probe.isDragging}
        />
      );
    }

    function Host(): ReactElement {
      const [items, setItems] = useState<readonly string[]>(["a", "b", "c"]);
      const handleEnd = useCallback((event: DragEndEvent): void => {
        const { active, over } = event;
        ended.push(event);
        // The commit a dnd-kit host writes, with nothing but the import renamed (a host
        // writes arrayMove here; reorder is the permutation it is an alias of).
        if (over !== null && active.id !== over.id) {
          setItems((current) =>
            reorder(current, current.indexOf(active.id), current.indexOf(over.id)),
          );
        }
      }, []);
      return (
        <DndContext
          frame={frames}
          sensors={KEYBOARD_SENSORS}
          onDragStart={(event) => started.push(event)}
          onDragMove={(event) => moved.push(event)}
          onDragEnd={handleEnd}
        >
          <Monitor log={monitored} />
          <SortableContext items={items} strategy={verticalListSortingStrategy}>
            {items.map((id) => (
              <Row key={id} id={id} />
            ))}
          </SortableContext>
        </DndContext>
      );
    }

    const mounted = mount(<Host />);
    const rowA = mustElement(mounted.container, "[data-sort='a']");
    const rowB = mustElement(mounted.container, "[data-sort='b']");
    const rowC = mustElement(mounted.container, "[data-sort='c']");
    stubRect(rowA, 0);
    stubRect(rowB, 100);
    stubRect(rowC, 200);

    // The attributes bag is what the keyboard path advertises: a role, a tabIndex, and the
    // instructions element the provider renders beside the live region (GAPS.16).
    const announcer = document.querySelector("[data-drag-announcements]");
    const instructions = document.querySelector("[data-drag-instructions]");
    expect(announcer).not.toBeNull();
    expect(instructions?.textContent).toContain("press the space bar");
    expect(rowA.getAttribute("role")).toBe("button");
    expect(rowA.getAttribute("tabindex")).toBe("0");
    expect(rowA.getAttribute("aria-roledescription")).toBe("draggable");
    expect(rowA.getAttribute("aria-describedby")).toBe(instructions?.id);

    rowB.focus();
    act(() => {
      rowB.dispatchEvent(keyEvent(" "));
    });

    expect(started).toHaveLength(1);
    expect(started[0]?.active.id).toBe("b");
    expect(announcer?.textContent).toBe(
      "b lifted. Position 2 of 3. Use the arrow keys to move, Space to drop, Escape to cancel.",
    );
    expect(rowB.getAttribute("data-dragging")).toBe("true");

    act(() => {
      rowB.dispatchEvent(keyEvent("ArrowDown"));
    });

    // One arrow is one slot: the insertion point moved to last, the announcement says so,
    // and the plan displaced the row that was there (GAPS.14).
    expect(announcer?.textContent).toBe("b moved to position 3 of 3.");
    expect(rowB.getAttribute("data-transform")).toBe("0,100");
    expect(rowC.getAttribute("data-transform")).toBe("0,-100");
    expect(rowA.getAttribute("data-transform")).toBe("none");
    expect(moved).toHaveLength(1);
    expect(moved[0]?.over?.id).toBe("c");
    expect(moved[0]?.delta).toEqual({ x: 0, y: 100 });

    act(() => {
      rowB.dispatchEvent(keyEvent(" "));
    });

    // The drop reports what the host needs to commit, and the announcement says the result.
    expect(ended).toHaveLength(1);
    expect(ended[0]?.active.id).toBe("b");
    expect(ended[0]?.over?.id).toBe("c");
    expect(announcer?.textContent).toBe("b dropped at position 3 of 3.");
    expect(rowB.getAttribute("data-dragging")).toBe("false");
    expect(rowB.getAttribute("data-transform")).toBe("none");
    // The order really changed: the host committed the event's answer.
    expect([...mounted.container.querySelectorAll("[data-sort]")].map((row) => row.getAttribute("data-sort"))).toEqual([
      "a",
      "c",
      "b",
    ]);

    // A monitor hears the same lift, once per moment, in the provider's order.
    expect(monitored.map((event) => event.type)).toEqual(["start", "move", "over", "end"]);
    expect(monitored[0]?.snapshot.phase).toBe("dragging");
    expect(monitored[monitored.length - 1]?.snapshot.order).toEqual(["a", "c", "b"]);
    mounted.unmount();
  });

  it("cancels a lift on Escape, saying where the row stayed", () => {
    const frames = loop();
    const cancelled: DndDragEvent[] = [];
    const probe: RowProbe = { transform: "none", isDragging: "false" };

    function Row({ id }: { readonly id: string }): ReactElement {
      const state = useSortable({ id });
      probe.transform = state.transform === null ? "none" : state.transform.x + "," + state.transform.y;
      probe.isDragging = String(state.isDragging);
      return <div ref={state.setNodeRef} {...state.attributes} data-sort={id} data-transform={probe.transform} />;
    }

    function Host(): ReactElement {
      return (
        <DndContext
          frame={frames}
          sensors={[KeyboardSensor]}
          onDragCancel={(event) => cancelled.push(event)}
        >
          <SortableContext items={["a", "b", "c"]}>
            <Row id="a" />
            <Row id="b" />
            <Row id="c" />
          </SortableContext>
        </DndContext>
      );
    }

    const mounted = mount(<Host />);
    const rowA = mustElement(mounted.container, "[data-sort='a']");
    const rowB = mustElement(mounted.container, "[data-sort='b']");
    const rowC = mustElement(mounted.container, "[data-sort='c']");
    stubRect(rowA, 0);
    stubRect(rowB, 100);
    stubRect(rowC, 200);
    const announcer = document.querySelector("[data-drag-announcements]");

    rowB.focus();
    act(() => {
      rowB.dispatchEvent(keyEvent(" "));
    });
    act(() => {
      rowB.dispatchEvent(keyEvent("ArrowDown"));
    });
    expect(rowC.getAttribute("data-transform")).toBe("0,-100");

    act(() => {
      rowB.dispatchEvent(keyEvent("Escape"));
    });

    expect(cancelled).toHaveLength(1);
    expect(cancelled[0]?.active.id).toBe("b");
    expect(cancelled[0]?.over).toBeNull();
    expect(announcer?.textContent).toBe("Reordering cancelled. b stays at position 2.");
    // The plan is gone with the lift: no row is displaced any more.
    expect(rowA.getAttribute("data-transform")).toBe("none");
    expect(rowC.getAttribute("data-transform")).toBe("none");
    mounted.unmount();
  });

  it("accepts the bare keyboard sensor, and a descriptor with no options", () => {
    const frames = loop();
    const bare = mount(
      <DndContext frame={frames} sensors={[KeyboardSensor]}>
        <span data-bare="" />
      </DndContext>,
    );
    expect(mustElement(bare.container, "[data-bare]")).toBeDefined();
    expect(document.querySelector("[data-drag-announcements]")).not.toBeNull();
    bare.unmount();

    const descriptor = mount(
      <DndContext frame={frames} sensors={[{ sensor: KeyboardSensor }]}>
        <span data-descriptor="" />
      </DndContext>,
    );
    expect(mustElement(descriptor.container, "[data-descriptor]")).toBeDefined();
    descriptor.unmount();
  });

  it("advertises nothing when no keyboard sensor was passed", () => {
    const frames = loop();
    const attributes: DraggableAttributes[] = [];
    function Row(): ReactElement {
      const state = useDraggable({ id: "a" });
      attributes.push(state.attributes);
      return <div ref={state.setNodeRef} data-row="" />;
    }
    const mounted = mount(
      <DndContext frame={frames}>
        <Row />
      </DndContext>,
    );
    expect(Object.keys(attributes[0] ?? {})).toEqual([]);
    expect(document.querySelector("[data-drag-announcements]")).toBeNull();
    mounted.unmount();
  });
});

// ---------------------------------------------------------------------------
// The sensors list is refused, not filtered
// ---------------------------------------------------------------------------

describe("DndContext sensors: refused with the activation hint", () => {
  it("refuses a pointer sensor class", () => {
    class PointerSensor {
      readonly kind = "pointer";
    }
    const message = refusalOf(
      <DndContext sensors={[{ sensor: PointerSensor }]}>
        <span />
      </DndContext>,
    );
    expect(message).toContain("sensors is not expressible");
    expect(message).toContain("activation={distance, delayMs, tolerance}");
    expect(message).toContain("GAPS.14");
  });

  it("refuses an activation constraint carried on a descriptor, naming the prop that replaces it", () => {
    const message = refusalOf(
      <DndContext sensors={[{ sensor: KeyboardSensor, options: { activationConstraint: { distance: 5 } } }]}>
        <span />
      </DndContext>,
    );
    expect(message).toContain("activationConstraint");
    expect(message).toContain("activation={distance, delayMs, tolerance}");
  });

  it("refuses a coordinate getter that is not the sortable one", () => {
    const message = refusalOf(
      <DndContext sensors={[{ sensor: KeyboardSensor, options: { coordinateGetter: () => null } }]}>
        <span />
      </DndContext>,
    );
    expect(message).toContain("coordinateGetter");
    expect(message).toContain("sortableKeyboardCoordinates");
  });

  it("refuses a keyboard option it does not read", () => {
    const message = refusalOf(
      <DndContext sensors={[{ sensor: KeyboardSensor, options: { scrollBehavior: "instant" } }]}>
        <span />
      </DndContext>,
    );
    expect(message).toContain("scrollBehavior");
  });
});

// ---------------------------------------------------------------------------
// The type aliases are honest
// ---------------------------------------------------------------------------

// The two sensor aliases refuse by type: a host that imports them gets a compile error and a
// migration decision, not an interface full of fields this bridge never reads (GAPS.14).
type IsNever<T> = [T] extends [never] ? true : false;
const sensorOptionsAreRefused: IsNever<SensorOptions> = true;
const sensorDescriptorIsRefused: IsNever<SensorDescriptor> = true;

describe("the dnd-kit aliases describe values this bridge really produces", () => {
  it("hands DragStartEvent, DragMoveEvent and DragEndEvent the same shape it produces", () => {
    const frames = loop();
    const start: DragStartEvent[] = [];
    const move: DragMoveEvent[] = [];
    const end: DragEndEvent[] = [];
    function Row(): ReactElement {
      const state = useDraggable({ id: "a", data: { kind: "row" } });
      return <div ref={state.setNodeRef} data-row="" />;
    }
    const mounted = mount(
      <DndContext
        frame={frames}
        onDragStart={(event: DragStartEvent) => start.push(event)}
        onDragMove={(event: DragMoveEvent) => move.push(event)}
        onDragEnd={(event: DragEndEvent) => end.push(event)}
      >
        <Row />
      </DndContext>,
    );
    const row = mustElement(mounted.container, "[data-row]");
    stubRect(row, 0);

    act(() => {
      row.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 50 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 52, timeStamp: 1010 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 72, timeStamp: 1020 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 50, clientY: 72, timeStamp: 1030 }));
    });

    // active.id, over (null) and delta are the three fields the alias promises, and the
    // registered data comes back as the value itself, not dnd-kit's {current} wrapper.
    expect(start).toHaveLength(1);
    expect(start[0]?.active.id).toBe("a");
    expect(start[0]?.active.data).toEqual({ kind: "row" });
    expect(start[0]?.over).toBeNull();
    expect(move[0]?.delta).toEqual({ x: 0, y: 20 });
    expect(end).toHaveLength(1);
    expect(end[0]?.active.id).toBe("a");
    expect(sensorOptionsAreRefused && sensorDescriptorIsRefused).toBe(true);
    mounted.unmount();
  });

  it("describes the attributes bag a host spreads", () => {
    const frames = loop();
    function Row(): ReactElement {
      const state = useDraggable({ id: "a" });
      const attributes: DraggableAttributes = state.attributes;
      return <div ref={state.setNodeRef} {...attributes} data-row="" />;
    }
    const mounted = mount(
      <DndContext frame={frames} sensors={[KeyboardSensor]}>
        <Row />
      </DndContext>,
    );
    const row = mustElement(mounted.container, "[data-row]");
    expect(row.getAttribute("role")).toBe("button");
    expect(row.tabIndex).toBe(0);
    expect(row.getAttribute("aria-roledescription")).toBe("draggable");
    mounted.unmount();
  });
});

// ---------------------------------------------------------------------------
// Sorting strategies are accepted and ignored, and the plan still runs
// ---------------------------------------------------------------------------

describe("sortable strategies are accepted and ignored", () => {
  it("keeps planning from measured slots when SortableContext and collisionDetection name a strategy", () => {
    const frames = loop();
    function Row({ id }: { readonly id: string }): ReactElement {
      const state = useSortable({ id });
      return (
        <div
          ref={state.setNodeRef}
          data-sort={id}
          data-transform={state.transform === null ? "none" : state.transform.x + "," + state.transform.y}
        />
      );
    }
    const mounted = mount(
      <DndContext frame={frames} collisionDetection={verticalListSortingStrategy}>
        <SortableContext items={["a", "b", "c"]} strategy={rectSortingStrategy}>
          <Row id="a" />
          <Row id="b" />
          <Row id="c" />
        </SortableContext>
      </DndContext>,
    );
    const rowA = mustElement(mounted.container, "[data-sort='a']");
    const rowB = mustElement(mounted.container, "[data-sort='b']");
    const rowC = mustElement(mounted.container, "[data-sort='c']");
    stubRect(rowA, 0);
    stubRect(rowB, 100);
    stubRect(rowC, 200);

    act(() => {
      rowB.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 150 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 148, timeStamp: 1010 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 50, timeStamp: 1020 }));
    });

    // Neither token changed the answer: the controller's own strategy decided the target and
    // the measured plan displaced a onto b's slot, exactly as with no strategy at all.
    expect(rowA.getAttribute("data-transform")).toBe("0,100");
    expect(rowC.getAttribute("data-transform")).toBe("none");
    mounted.unmount();
  });
});

// ---------------------------------------------------------------------------
// useDndMonitor
// ---------------------------------------------------------------------------

function Monitor({ log }: { readonly log: DndMonitorEvent[] }): null {
  useDndMonitor({
    onDragStart: (event) => log.push(event),
    onDragMove: (event) => log.push(event),
    onDragOver: (event) => log.push(event),
    onDragEnd: (event) => log.push(event),
    onDragCancel: (event) => log.push(event),
  });
  return null;
}

function MonitorRow({ id }: { readonly id: string }): ReactElement {
  const state = useDraggable({ id });
  return <div ref={state.setNodeRef} data-monitor-row={id} />;
}

describe("useDndMonitor", () => {
  it("hears a drag's start and end exactly once, and nothing after unmounting", () => {
    const frames = loop();
    const log: DndMonitorEvent[] = [];
    function Host({ show }: { readonly show: boolean }): ReactElement {
      return (
        <DndContext frame={frames}>
          {show ? <Monitor log={log} /> : null}
          <MonitorRow id="a" />
        </DndContext>
      );
    }
    const mounted = mount(<Host show />);
    const row = mustElement(mounted.container, "[data-monitor-row='a']");
    stubRect(row, 0);

    act(() => {
      row.dispatchEvent(pointerEvent("pointerdown", { clientX: 10, clientY: 10 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 10, clientY: 12, timeStamp: 1010 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 10, clientY: 30, timeStamp: 1020 }));
    });

    expect(log.map((event) => event.type)).toEqual(["start", "move"]);

    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 10, clientY: 30, timeStamp: 1020 }));
    });
    expect(log.map((event) => event.type)).toEqual(["start", "move", "end"]);

    // Unmounted mid-life: the subscription goes with the element.
    mounted.rerender(<Host show={false} />);
    act(() => {
      row.dispatchEvent(pointerEvent("pointerdown", { clientX: 10, clientY: 10 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 10, clientY: 12, timeStamp: 1030 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 10, clientY: 30, timeStamp: 1040 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 10, clientY: 30, timeStamp: 1050 }));
    });
    expect(log.map((event) => event.type)).toEqual(["start", "move", "end"]);
    mounted.unmount();
  });

  it("reads the handlers through a ref instead of resubscribing, so the newest one hears once", () => {
    const frames = loop();
    const counts: Record<string, number> = { first: 0, second: 0 };
    function CountingMonitor({ label }: { readonly label: string }): null {
      useDndMonitor({
        onDragStart: () => {
          counts[label] = (counts[label] ?? 0) + 1;
        },
      });
      return null;
    }
    function Host({ label }: { readonly label: string }): ReactElement {
      return (
        <DndContext frame={frames}>
          <CountingMonitor label={label} />
          <MonitorRow id="a" />
        </DndContext>
      );
    }
    const mounted = mount(<Host label="first" />);
    const row = mustElement(mounted.container, "[data-monitor-row='a']");
    stubRect(row, 0);

    // A rerender with a fresh bag: no resubscribe, and the new handlers are the ones used.
    mounted.rerender(<Host label="second" />);
    act(() => {
      row.dispatchEvent(pointerEvent("pointerdown", { clientX: 10, clientY: 10 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 10, clientY: 30, timeStamp: 1010 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 10, clientY: 30, timeStamp: 1020 }));
    });

    expect(counts.first).toBe(0);
    expect(counts.second).toBe(1);
    mounted.unmount();
  });

  it("does not double-deliver: a second provider's monitor hears nothing", () => {
    const frames = loop();
    const first: DndMonitorEvent[] = [];
    const second: DndMonitorEvent[] = [];
    const mounted = mount(
      <>
        <DndContext frame={frames}>
          <Monitor log={first} />
          <MonitorRow id="a" />
        </DndContext>
        <DndContext frame={frames}>
          <Monitor log={second} />
        </DndContext>
      </>,
    );
    const row = mustElement(mounted.container, "[data-monitor-row='a']");
    stubRect(row, 0);

    act(() => {
      row.dispatchEvent(pointerEvent("pointerdown", { clientX: 10, clientY: 10 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 10, clientY: 12, timeStamp: 1010 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 10, clientY: 30, timeStamp: 1020 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 10, clientY: 30, timeStamp: 1030 }));
    });

    expect(first.map((event) => event.type)).toEqual(["start", "move", "end"]);
    expect(second).toEqual([]);
    mounted.unmount();
  });
});
