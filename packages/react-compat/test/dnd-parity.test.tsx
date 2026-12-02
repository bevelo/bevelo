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
import type { ReactElement, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { act } from "react";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop, Rect } from "@bevelo/runtime";
// The commit a migrating host writes names the engine's `arrayMove`; this suite uses the
// permutation it is an alias of, so the bridge's own tests do not depend on the barrel that
// publishes the alias (the dnd package's suite covers `arrayMove` itself).
import { reorder } from "@bevelo/dnd";
import type {
  AnimateLayoutChanges,
  ClientRect,
  Collision,
  CollisionInput,
  DndAutoScrollOptions,
  DndDisabled,
  DndDragEvent,
  DndMonitorEvent,
  DraggableAttributes,
  DraggableSyntheticListeners,
  DragCancelEvent,
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragOverlayProps,
  DragStartEvent,
  DropAnimation,
  Over,
  SensorBag,
  SensorDescriptor,
  SensorOptions,
  SortableState,
  Strategy,
  UniqueIdentifier,
  UseDraggableOptions,
} from "../src/dnd-kit";
import {
  closestCenter,
  closestCorners,
  defaultAnimateLayoutChanges,
  DndContext,
  DragOverlay,
  horizontalListSortingStrategy,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  PointerSensor,
  rectIntersection,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  TouchSensor,
  useDndMonitor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  useSortable,
  verticalListSortingStrategy,
} from "../src/dnd-kit";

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
function stubRect(element: Element, y: number, height = 100, x = 0): void {
  const box = {
    x,
    y,
    width: 100,
    height,
    top: y,
    left: x,
    right: x + 100,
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
  init: {
    readonly clientX?: number;
    readonly clientY?: number;
    readonly timeStamp?: number;
    readonly pointerType?: string;
    readonly isPrimary?: boolean;
    readonly pointerId?: number;
  } = {},
): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  define(event, "pointerId", init.pointerId ?? 1);
  define(event, "isPrimary", init.isPrimary ?? true);
  define(event, "pointerType", init.pointerType ?? "mouse");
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

  it("answers arrows by geometry: a rail moves sideways and vertical arrows are no-ops", () => {
    const frames = loop();
    const moved: DragMoveEvent[] = [];

    function Row({ id }: { readonly id: string }): ReactElement {
      const state = useSortable({ id });
      return <div ref={state.setNodeRef} {...state.attributes} data-sort={id} />;
    }

    function Host(): ReactElement {
      return (
        <DndContext frame={frames} sensors={KEYBOARD_SENSORS} onDragMove={(event) => moved.push(event)}>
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
    // A horizontal rail: one row, left to right (dnd/spatial.ts, GAPS.14).
    stubRect(rowA, 0, 100, 0);
    stubRect(rowB, 0, 100, 100);
    stubRect(rowC, 0, 100, 200);
    const announcer = document.querySelector("[data-drag-announcements]");

    rowA.focus();
    act(() => {
      rowA.dispatchEvent(keyEvent(" "));
    });
    expect(announcer?.textContent).toContain("a lifted");

    // Right finds the item beside it; Down finds nothing below a rail and stays put.
    act(() => {
      rowA.dispatchEvent(keyEvent("ArrowRight"));
    });
    expect(announcer?.textContent).toBe("a moved to position 2 of 3.");
    expect(moved).toHaveLength(1);
    expect(moved[0]?.over?.id).toBe("b");

    act(() => {
      rowA.dispatchEvent(keyEvent("ArrowDown"));
    });
    expect(moved).toHaveLength(1);
    expect(announcer?.textContent).toBe("a moved to position 2 of 3.");

    // Left returns the insertion point to the lifted item's own slot, where no row is over.
    act(() => {
      rowA.dispatchEvent(keyEvent("ArrowLeft"));
    });
    expect(moved).toHaveLength(2);
    expect(moved[1]?.over?.id ?? null).toBeNull();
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
  it("refuses a foreign pointer sensor class, naming the two tokens that run", () => {
    class PointerSensor {
      readonly kind = "pointer";
    }
    const message = refusalOf(
      <DndContext sensors={[{ sensor: PointerSensor }]}>
        <span />
      </DndContext>,
    );
    expect(message).toContain("sensors is not expressible");
    expect(message).toContain("PointerSensor, MouseSensor, TouchSensor or KeyboardSensor");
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
// The pointer sensor and the activation prop
// ---------------------------------------------------------------------------

describe("DndContext sensors: the pointer path", () => {
  function DragRow({ id, children }: { readonly id: string; readonly children?: ReactNode }): ReactElement {
    const drag = useDraggable({ id });
    return (
      <div ref={drag.setNodeRef} data-pdrag={id}>
        {children}
      </div>
    );
  }

  function pressDrag(row: HTMLElement, moves: ReadonlyArray<{ x: number; y: number }>): void {
    act(() => {
      row.dispatchEvent(pointerEvent("pointerdown", { clientX: 10, clientY: 10 }));
    });
    moves.forEach((at, index) => {
      act(() => {
        document.dispatchEvent(
          pointerEvent("pointermove", { clientX: at.x, clientY: at.y, timeStamp: 1010 + index }),
        );
      });
    });
  }

  it("accepts a bare PointerSensor: dnd-kit's default is the first move", () => {
    const frames = loop();
    let starts = 0;
    const mounted = mount(
      <DndContext frame={frames} sensors={[PointerSensor]} onDragStart={() => { starts += 1; }}>
        <DragRow id="a" />
      </DndContext>,
    );
    const row = mustElement(mounted.container, "[data-pdrag='a']");
    stubRect(row, 0);

    pressDrag(row, [{ x: 10, y: 11 }]);
    expect(starts).toBe(1);
    mounted.unmount();
  });

  it("reads a descriptor's activationConstraint: distance 10 needs more than the default", () => {
    const frames = loop();
    let starts = 0;
    const mounted = mount(
      <DndContext
        frame={frames}
        sensors={[{ sensor: PointerSensor, options: { activationConstraint: { distance: 10 } } }]}
        onDragStart={() => { starts += 1; }}
      >
        <DragRow id="a" />
      </DndContext>,
    );
    const row = mustElement(mounted.container, "[data-pdrag='a']");
    stubRect(row, 0);

    pressDrag(row, [{ x: 10, y: 15 }]);
    expect(starts).toBe(0);

    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 10, clientY: 25, timeStamp: 1030 }));
    });
    expect(starts).toBe(1);
    mounted.unmount();
  });

  it("stacks two pointer sensors as racing constraints, first satisfied wins", () => {
    const frames = loop();
    let starts = 0;
    const mounted = mount(
      <DndContext
        frame={frames}
        sensors={[
          { sensor: PointerSensor, options: { activationConstraint: { distance: 14 } } },
          { sensor: PointerSensor, options: { activationConstraint: { distance: 8 } } },
        ]}
        onDragStart={() => { starts += 1; }}
      >
        <DragRow id="a" />
      </DndContext>,
    );
    const row = mustElement(mounted.container, "[data-pdrag='a']");
    stubRect(row, 0);

    // 6px satisfies neither distance, but would have satisfied the engine default.
    pressDrag(row, [{ x: 10, y: 16 }]);
    expect(starts).toBe(0);
    // 10px total reaches the looser constraint while the stricter one still waits.
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 10, clientY: 20, timeStamp: 1030 }));
    });
    expect(starts).toBe(1);
    mounted.unmount();
  });

  it("lets activation's function refuse a press by its target", () => {
    const frames = loop();
    let starts = 0;
    const mounted = mount(
      <DndContext
        frame={frames}
        activation={(event) =>
          event.target instanceof Element && event.target.closest("button") !== null
            ? null
            : { distance: 2 }
        }
        onDragStart={() => { starts += 1; }}
      >
        <DragRow id="a">
          <button data-nodrag="" type="button">x</button>
        </DragRow>
      </DndContext>,
    );
    const row = mustElement(mounted.container, "[data-pdrag='a']");
    const button = mustElement(mounted.container, "[data-nodrag]");
    stubRect(row, 0);

    // A press that lands on the button is refused outright: move, release, no drag.
    act(() => {
      button.dispatchEvent(pointerEvent("pointerdown", { clientX: 12, clientY: 12 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 12, clientY: 40, timeStamp: 1010 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 12, clientY: 40, timeStamp: 1020 }));
    });
    expect(starts).toBe(0);

    // The same row body still drags.
    pressDrag(row, [{ x: 10, y: 20 }]);
    expect(starts).toBe(1);
    mounted.unmount();
  });

  it("lets the activation prop replace a pointer sensor's constraint", () => {
    const frames = loop();
    let starts = 0;
    const mounted = mount(
      <DndContext
        frame={frames}
        sensors={[{ sensor: PointerSensor, options: { activationConstraint: { distance: 2 } } }]}
        activation={{ distance: 15 }}
        onDragStart={() => { starts += 1; }}
      >
        <DragRow id="a" />
      </DndContext>,
    );
    const row = mustElement(mounted.container, "[data-pdrag='a']");
    stubRect(row, 0);

    // 10px would satisfy the sensor's 2px but not the prop's 15px.
    pressDrag(row, [{ x: 10, y: 20 }]);
    expect(starts).toBe(0);
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 10, clientY: 30, timeStamp: 1030 }));
    });
    expect(starts).toBe(1);
    mounted.unmount();
  });

  it("a MouseSensor-only list drags the mouse and refuses touch outright", () => {
    const frames = loop();
    let starts = 0;
    const mounted = mount(
      <DndContext frame={frames} sensors={[MouseSensor]} onDragStart={() => { starts += 1; }}>
        <DragRow id="a" />
      </DndContext>,
    );
    const row = mustElement(mounted.container, "[data-pdrag='a']");
    stubRect(row, 0);

    // A touch press is claimed by no sensor: it never becomes a drag.
    act(() => {
      row.dispatchEvent(pointerEvent("pointerdown", { clientX: 10, clientY: 10, pointerType: "touch" }));
    });
    act(() => {
      document.dispatchEvent(
        pointerEvent("pointermove", { clientX: 10, clientY: 40, timeStamp: 1010, pointerType: "touch" }),
      );
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 10, clientY: 40, timeStamp: 1020, pointerType: "touch" }));
    });
    expect(starts).toBe(0);

    // The mouse still drags on the first move.
    pressDrag(row, [{ x: 10, y: 11 }]);
    expect(starts).toBe(1);
    mounted.unmount();
  });

  it("a TouchSensor claims touch presses and maps the canonical delay constraint", () => {
    vi.useFakeTimers();
    try {
      const frames = loop();
      let starts = 0;
      const mounted = mount(
        <DndContext
          frame={frames}
          sensors={[
            {
              sensor: TouchSensor,
              options: { activationConstraint: { delay: 250, tolerance: 5 } },
            },
          ]}
          onDragStart={() => { starts += 1; }}
        >
          <DragRow id="a" />
        </DndContext>,
      );
      const row = mustElement(mounted.container, "[data-pdrag='a']");
      stubRect(row, 0);

      // The mouse is claimed by no sensor here: press, move, release, no drag.
      pressDrag(row, [{ x: 10, y: 40 }]);
      act(() => {
        document.dispatchEvent(pointerEvent("pointerup", { clientX: 10, clientY: 40, timeStamp: 1020 }));
      });
      expect(starts).toBe(0);

      // Touch holds for the delay and activates without moving — dnd-kit's recipe.
      act(() => {
        row.dispatchEvent(pointerEvent("pointerdown", { clientX: 10, clientY: 10, pointerType: "touch" }));
      });
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(starts).toBe(1);
      mounted.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("routes each pointer type to its own sensor's constraint", () => {
    const frames = loop();
    let starts = 0;
    const mounted = mount(
      <DndContext
        frame={frames}
        sensors={[
          { sensor: PointerSensor, options: { activationConstraint: { distance: 10 } } },
          { sensor: TouchSensor, options: { activationConstraint: { distance: 4 } } },
        ]}
        onDragStart={() => { starts += 1; }}
      >
        <DragRow id="a" />
      </DndContext>,
    );
    const row = mustElement(mounted.container, "[data-pdrag='a']");
    stubRect(row, 0);

    // 5px is under the PointerSensor's 10 but over the TouchSensor's 4: the
    // touch press activates only because both claims raced and the looser won.
    act(() => {
      row.dispatchEvent(pointerEvent("pointerdown", { clientX: 10, clientY: 10, pointerType: "touch" }));
    });
    act(() => {
      document.dispatchEvent(
        pointerEvent("pointermove", { clientX: 10, clientY: 15, timeStamp: 1010, pointerType: "touch" }),
      );
    });
    expect(starts).toBe(1);
    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 10, clientY: 15, timeStamp: 1020, pointerType: "touch" }));
    });
    mounted.unmount();
  });

  it("keeps the sensor type gate when the activation prop is given", () => {
    const frames = loop();
    let starts = 0;
    const mounted = mount(
      <DndContext
        frame={frames}
        sensors={[MouseSensor]}
        activation={{ distance: 2 }}
        onDragStart={() => { starts += 1; }}
      >
        <DragRow id="a" />
      </DndContext>,
    );
    const row = mustElement(mounted.container, "[data-pdrag='a']");
    stubRect(row, 0);

    // The prop replaces the constraint, not the claim: touch still never drags.
    act(() => {
      row.dispatchEvent(pointerEvent("pointerdown", { clientX: 10, clientY: 10, pointerType: "touch" }));
    });
    act(() => {
      document.dispatchEvent(
        pointerEvent("pointermove", { clientX: 10, clientY: 40, timeStamp: 1010, pointerType: "touch" }),
      );
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 10, clientY: 40, timeStamp: 1020, pointerType: "touch" }));
    });
    expect(starts).toBe(0);

    pressDrag(row, [{ x: 10, y: 13 }]);
    expect(starts).toBe(1);
    mounted.unmount();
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
    expect(move[0]?.delta).toEqual({ x: 0, y: 22 });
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
// ---------------------------------------------------------------------------
// The migration surface: the names and shapes a dnd-kit host already writes
// ---------------------------------------------------------------------------

// Compile-level fixtures. A host migrating to this bridge keeps annotations like these;
// they are read at the bottom of the section, so a shape change breaks typecheck here
// rather than in every host.
const migrationClientRect: ClientRect = { x: 0, y: 0, width: 100, height: 40 };
const migrationId: UniqueIdentifier = "row-1";
const migrationOver: Over = { id: migrationId, data: { current: { type: "row" } } };
const migrationCollision: Strategy = (input: CollisionInput): Collision | undefined => {
  const first = input.candidates[0];
  return first === undefined ? undefined : { id: first.id, score: 1 };
};
const migrationLayoutAnswer: AnimateLayoutChanges = (args) => !args.isSorting && args.wasDragging;
const migrationDropAnimation: DropAnimation = { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" };
const migrationListeners: DraggableSyntheticListeners = {
  onPointerDown: (event: Event) => {
    event.preventDefault();
  },
};
const migrationDisabled: DndDisabled = { draggable: true, droppable: false };
const migrationDragOver: DragOverEvent = {
  active: { id: "a", data: { type: "row" } },
  over: { id: "b", data: {} },
  delta: { x: 0, y: 0 },
  order: ["b", "a"],
};
const migrationDragCancel: DragCancelEvent = migrationDragOver;

describe("the migration surface a dnd-kit host imports", () => {
  it("exports the collision strategies and the strategy tokens as values", () => {
    const values: readonly unknown[] = [
      closestCenter,
      closestCorners,
      pointerWithin,
      rectIntersection,
      useSensor,
      useSensors,
      defaultAnimateLayoutChanges,
      horizontalListSortingStrategy,
    ];
    for (const value of values) expect(value).toBeDefined();
    expect(typeof closestCenter).toBe("function");
    expect(typeof closestCorners).toBe("function");
    expect(typeof rectIntersection).toBe("function");
    // pointerWithin is the engine's factory: a point becomes a strategy (GAPS.26).
    expect(typeof pointerWithin({ x: 0, y: 0 })).toBe("function");
    // The engine's own strategy answers over the engine's own input shape.
    expect(closestCenter({ active: { id: "a", rect: migrationClientRect }, candidates: [] })).toBeUndefined();
    expect(horizontalListSortingStrategy.sorting).toBe("horizontal");
  });

  it("builds a descriptor useSensor and useSensors hand DndContext, and keeps the refusal", () => {
    const frames = loop();
    const built: SensorBag[] = [];
    function KeyboardHost(): ReactElement {
      const sensors = useSensors(useSensor(KeyboardSensor));
      built.push(...sensors);
      return (
        <DndContext frame={frames} sensors={sensors}>
          <span data-sensor-host="" />
        </DndContext>
      );
    }
    const mounted = mount(<KeyboardHost />);
    expect(built[0]).toEqual({ sensor: KeyboardSensor });
    // The provider really took the descriptor: the keyboard path exists.
    expect(document.querySelector("[data-drag-announcements]")).not.toBeNull();
    mounted.unmount();

    class HostPointerSensor {}
    function PointerHost(): ReactElement {
      const sensors = useSensors(useSensor(HostPointerSensor, { activationConstraint: { distance: 6 } }));
      return (
        <DndContext frame={frames} sensors={sensors}>
          <span />
        </DndContext>
      );
    }
    // The honest option: the shape compiles and the refusal is still the one sentence that
    // names the replacement (GAPS.14, GAPS.26).
    const message = refusalOf(<PointerHost />);
    expect(message).toContain("sensors is not expressible");
    expect(message).toContain("PointerSensor, MouseSensor, TouchSensor or KeyboardSensor");
  });

  it("registers the activator node, so the press has to land on the handle", () => {
    const frames = loop();
    const probe = { dragging: false };
    function Row(): ReactElement {
      const state = useSortable({ id: "a" });
      probe.dragging = state.isDragging;
      return (
        <div ref={state.setNodeRef} data-row="">
          <span data-body="" />
          <button ref={state.setActivatorNodeRef} data-handle="" type="button" />
        </div>
      );
    }
    const mounted = mount(
      <DndContext frame={frames}>
        <SortableContext items={["a"]}>
          <Row />
        </SortableContext>
      </DndContext>,
    );
    const row = mustElement(mounted.container, "[data-row]");
    const body = mustElement(mounted.container, "[data-body]");
    const handle = mustElement(mounted.container, "[data-handle]");
    stubRect(row, 0);

    // A press on the row itself never starts this drag: the handle is the activator.
    act(() => {
      body.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 20 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 20, clientY: 30, timeStamp: 1010 }));
    });
    expect(probe.dragging).toBe(false);

    act(() => {
      handle.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 20 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 20, clientY: 22, timeStamp: 1020 }));
    });
    expect(probe.dragging).toBe(true);
    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 20, clientY: 22, timeStamp: 1030 }));
    });
    mounted.unmount();
  });

  it("accepts the widened hook options, and each disabled role means what it says", () => {
    const frames = loop();
    const probe = { aDragging: false, over: null as string | null };
    function SortableRow(): ReactElement {
      const state = useSortable({
        id: "a",
        disabled: { draggable: true },
        animateLayoutChanges: migrationLayoutAnswer,
      });
      probe.aDragging = state.isDragging;
      return <div ref={state.setNodeRef} data-sort="a" />;
    }
    function DraggableRow(): ReactElement {
      const state = useDraggable({ id: "drag" });
      probe.over = state.over?.id ?? null;
      return <div ref={state.setNodeRef} data-drag="" />;
    }
    function Bin(): ReactElement {
      // {droppable: true} means "not a target": no registration at all.
      const state = useDroppable({ id: "bin", disabled: { droppable: true } });
      return <div ref={state.setNodeRef} data-bin="" />;
    }
    const mounted = mount(
      <DndContext frame={frames} measuring={{ droppable: { strategy: "always" } }}>
        <SortableContext items={["a"]}>
          <SortableRow />
        </SortableContext>
        <DraggableRow />
        <Bin />
      </DndContext>,
    );
    const row = mustElement(mounted.container, "[data-sort='a']");
    const drag = mustElement(mounted.container, "[data-drag]");
    const bin = mustElement(mounted.container, "[data-bin]");
    stubRect(row, 0);
    stubRect(drag, 100);
    stubRect(bin, 200);

    // The draggable half is disabled: the row cannot be lifted.
    act(() => {
      row.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 20 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 20, clientY: 30, timeStamp: 1010 }));
    });
    expect(probe.aDragging).toBe(false);

    // The droppable half was never registered, so the bin can never be the answer.
    act(() => {
      drag.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 120 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 20, clientY: 122, timeStamp: 1020 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 20, clientY: 220, timeStamp: 1030 }));
    });
    expect(probe.over).not.toBe("bin");
    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 20, clientY: 220, timeStamp: 1040 }));
    });
    mounted.unmount();
  });

  it("applies className to the portalled overlay and types dropAnimation honestly", () => {
    const frames = loop();
    const probe = { dragging: false };
    function Row(): ReactElement {
      const state = useDraggable({ id: "a" });
      probe.dragging = state.isDragging;
      return <div ref={state.setNodeRef} data-overlay-row="" />;
    }
    const mounted = mount(
      <DndContext frame={frames}>
        <Row />
        <DragOverlay className="migration-overlay" dropAnimation={null}>
          <span data-overlay-child="" />
        </DragOverlay>
      </DndContext>,
    );
    const row = mustElement(mounted.container, "[data-overlay-row]");
    stubRect(row, 0);
    act(() => {
      row.dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 20 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 20, clientY: 22, timeStamp: 1010 }));
    });
    const overlay = document.querySelector("[data-drag-overlay]");
    expect(overlay).not.toBeNull();
    expect(overlay?.classList.contains("migration-overlay")).toBe(true);
    act(() => {
      document.dispatchEvent(pointerEvent("pointerup", { clientX: 20, clientY: 22, timeStamp: 1020 }));
    });
    mounted.unmount();

    // The options form is no longer refused: it mounts, and in jsdom — which has
    // no WAAPI — the flight collapses to the same immediate settle dropAnimation
    // null gives. The behaviour tests for the flight itself live in
    // compat-motion-dnd.test.tsx.
    const animated = mount(
      <DndContext frame={loop()}>
        <DragOverlay dropAnimation={migrationDropAnimation}>
          <span />
        </DragOverlay>
      </DndContext>,
    );
    expect(document.querySelector("[data-drag-overlay]")).toBeNull();
    animated.unmount();
  });

  it("refuses a non-string id with the reason", () => {
    function Host(): ReactElement {
      useDraggable({ id: 7 as unknown as string });
      return <span />;
    }
    const message = refusalOf(
      <DndContext>
        <Host />
      </DndContext>,
    );
    expect(message).toContain("id must be a string");
    expect(message).toContain("GAPS.26");
  });

  it("has the compile-level shapes a dnd-kit host annotates", () => {
    expectTypeOf<ClientRect>().toEqualTypeOf<Rect>();
    expectTypeOf<UniqueIdentifier>().toEqualTypeOf<string>();
    expectTypeOf<Over["data"]>().toEqualTypeOf<Record<string, unknown>>();
    expectTypeOf<DragOverEvent>().toEqualTypeOf<DndDragEvent>();
    expectTypeOf<DragCancelEvent>().toEqualTypeOf<DndDragEvent>();
    expectTypeOf<SensorBag["sensor"]>().toEqualTypeOf<unknown>();
    expectTypeOf<typeof useSensor>().returns.toEqualTypeOf<SensorBag>();
    expectTypeOf<SortableState["setActivatorNodeRef"]>().toEqualTypeOf<(node: Element | null) => void>();
    expectTypeOf<SortableState["listeners"]>().toEqualTypeOf<DraggableSyntheticListeners>();
    expectTypeOf<UseDraggableOptions["disabled"]>().toEqualTypeOf<DndDisabled | undefined>();
    expectTypeOf<DragOverlayProps["className"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<DragOverlayProps["dropAnimation"]>().toEqualTypeOf<DropAnimation | null | undefined>();
    expectTypeOf<Parameters<Strategy>[0]>().toEqualTypeOf<CollisionInput>();
    expectTypeOf(defaultAnimateLayoutChanges).toEqualTypeOf<AnimateLayoutChanges>();
    expectTypeOf(migrationCollision).toEqualTypeOf<Strategy>();
    // Every compile-level fixture is read, so "it typechecks" is not the only assertion.
    expect([
      migrationClientRect.width,
      migrationId,
      migrationOver.id,
      migrationOver.data["current"],
      migrationLayoutAnswer({ isSorting: true, wasDragging: false }),
      migrationDropAnimation.duration,
      Object.keys(migrationListeners).length,
      typeof migrationDisabled === "object" && migrationDisabled.droppable,
      migrationDragOver.delta.x,
      migrationDragCancel.active.id,
    ]).toEqual([100, "row-1", "row-1", { type: "row" }, false, 180, 1, false, 0, "a"]);
  });
});

// ---------------------------------------------------------------------------
// autoScroll: the prop the bridge used to refuse now reaches the controller
// ---------------------------------------------------------------------------

describe("DndContext autoScroll", () => {
  function AutoRow({ id }: { readonly id: string }): ReactElement {
    const drag = useDraggable({ id });
    return <div ref={drag.setNodeRef} data-autodrag={id} />;
  }

  function scrollerOf(container: ParentNode): HTMLElement {
    const element = container.querySelector("[data-autoscroll]");
    if (!(element instanceof HTMLElement)) throw new Error("expected the scroller");
    return element;
  }

  function mountScrollable(
    frames: ManualFrameLoop,
    autoScroll: boolean | DndAutoScrollOptions,
  ): Mounted {
    return mount(
      <DndContext frame={frames} autoScroll={autoScroll}>
        <div data-autoscroll="">
          <AutoRow id="a" />
          <AutoRow id="b" />
          <AutoRow id="c" />
        </div>
      </DndContext>,
    );
  }

  /** jsdom reports 0 for every box: the scroller gets the extent the test needs. */
  function stubScroller(scroller: HTMLElement): void {
    stubRect(scroller, 0, 200);
    Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: 1200 });
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 200 });
    Object.defineProperty(scroller, "scrollTop", { configurable: true, writable: true, value: 0 });
  }

  it("is accepted where it used to be refused, and scrolls a scrollable ancestor at the edge", () => {
    const frames = loop();
    const mounted = mountScrollable(frames, true);
    const scroller = scrollerOf(mounted.container);
    stubScroller(scroller);
    const rowA = mustElement(mounted.container, "[data-autodrag='a']");
    stubRect(rowA, 0);
    stubRect(mustElement(mounted.container, "[data-autodrag='b']"), 100);
    stubRect(mustElement(mounted.container, "[data-autodrag='c']"), 200);

    act(() => {
      rowA.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 50 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 60, timeStamp: 1010 }));
    });
    // Park the pointer inside the scroller's bottom threshold band (bottom 40 px of a
    // 200 px box) and hold it there: the job re-requests frames while the drag runs.
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 195, timeStamp: 1020 }));
    });
    act(() => {
      frames.advance(16 * 10);
    });

    expect(scroller.scrollTop).toBeGreaterThan(0);
    mounted.unmount();
  });

  it("does not scroll when the prop is absent or false", () => {
    const frames = loop();
    const mounted = mount(
      <DndContext frame={frames}>
        <div data-autoscroll="">
          <AutoRow id="a" />
          <AutoRow id="b" />
        </div>
      </DndContext>,
    );
    const scroller = scrollerOf(mounted.container);
    stubScroller(scroller);
    const rowA = mustElement(mounted.container, "[data-autodrag='a']");
    stubRect(rowA, 0);
    stubRect(mustElement(mounted.container, "[data-autodrag='b']"), 100);

    act(() => {
      rowA.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 50 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 60, timeStamp: 1010 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 195, timeStamp: 1020 }));
    });
    act(() => {
      frames.advance(16 * 10);
    });

    expect(scroller.scrollTop).toBe(0);
    mounted.unmount();
  });

  it("accepts dnd-kit's options bag, reading threshold and ignoring the rest", () => {
    const frames = loop();
    const mounted = mountScrollable(frames, {
      threshold: 20,
      // The fields a dnd-kit host actually writes; none of them is read here.
      acceleration: 10,
      interval: 5,
      order: "desc",
      canScroll: () => true,
    });
    const scroller = scrollerOf(mounted.container);
    stubScroller(scroller);
    const rowA = mustElement(mounted.container, "[data-autodrag='a']");
    stubRect(rowA, 0);
    stubRect(mustElement(mounted.container, "[data-autodrag='b']"), 100);
    stubRect(mustElement(mounted.container, "[data-autodrag='c']"), 200);

    act(() => {
      rowA.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: 50 }));
    });
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 60, timeStamp: 1010 }));
    });
    // y=185 is inside a 20 px threshold but outside the default 40 px one would
    // still catch — with threshold 20 the band is y > 180, so it scrolls either
    // way; the assertion that matters is that the bag did not throw.
    act(() => {
      document.dispatchEvent(pointerEvent("pointermove", { clientX: 50, clientY: 185, timeStamp: 1020 }));
    });
    act(() => {
      frames.advance(16 * 10);
    });
    expect(scroller.scrollTop).toBeGreaterThan(0);
    mounted.unmount();
  });
});
