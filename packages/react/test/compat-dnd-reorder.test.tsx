/** @vitest-environment jsdom */
import { act, useCallback, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createManualFrameLoop, type ManualFrameLoop } from "@ui-kit/runtime";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  SortableContext,
  useSensor,
  useSensors,
  useSortable,
  type DndDragEvent,
} from "../src/compat";

const loops: ManualFrameLoop[] = [];
afterEach(() => {
  document.body.innerHTML = "";
  for (const loop of loops.splice(0)) loop.dispose();
});

function loop(): ManualFrameLoop {
  const created = createManualFrameLoop();
  loops.push(created);
  return created;
}

function pointerEvent(type: string, init: { clientX?: number; clientY?: number; timeStamp?: number } = {}): PointerEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: init.clientX ?? 0, clientY: init.clientY ?? 0 });
  Object.defineProperty(event, "pointerId", { value: 1 });
  Object.defineProperty(event, "isPrimary", { value: true });
  Object.defineProperty(event, "pointerType", { value: "mouse" });
  Object.defineProperty(event, "timeStamp", { value: init.timeStamp ?? 1000 });
  return event as unknown as PointerEvent;
}

const Y: Record<string, number> = { a: 0, b: 100, c: 200, d: 300, e: 400 };
function stubRect(element: Element, id: string): void {
  const y = Y[id] ?? 0;
  const box = { x: 0, y, width: 100, height: 100, top: y, left: 0, right: 100, bottom: y + 100, toJSON: () => box };
  Object.defineProperty(element, "getBoundingClientRect", { configurable: true, value: () => box });
}

function Row({ id }: { id: string }): ReactElement {
  const { attributes, listeners, setNodeRef, transform } = useSortable({ id });
  const offset = transform === null ? undefined : `translate3d(${transform.x}px, ${transform.y}px, 0)`;
  return <li ref={setNodeRef} data-id={id} data-transform={offset ?? "none"} {...attributes} {...listeners} />;
}

function setup(): { container: HTMLElement; root: Root; ends: DndDragEvent[] } {
  const frames = loop();
  const ends: DndDragEvent[] = [];
  function Host(): ReactElement {
    const [items, setItems] = useState(["a", "b", "c", "d", "e"]);
    const sensors = useSensors(
      useSensor(PointerSensor, { activationConstraint: { distance: 3 } }),
      useSensor(KeyboardSensor),
    );
    const onDragEnd = useCallback((event: DndDragEvent): void => {
      ends.push(event);
      if (event.order.length > 0) setItems([...event.order]);
    }, []);
    return (
      <DndContext frame={frames} collisionDetection="closestCenter" sensors={sensors} onDragEnd={onDragEnd}>
        <SortableContext items={items}>
          <ul>{items.map((id) => <Row key={id} id={id} />)}</ul>
        </SortableContext>
        <DragOverlay>{null}</DragOverlay>
      </DndContext>
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root: Root = createRoot(container);
  act(() => root.render(<Host />));
  return { container, root, ends };
}

const order = (container: HTMLElement): string[] =>
  [...container.querySelectorAll("li")].map((el) => el.dataset.id!);
const stubAll = (container: HTMLElement): void => {
  for (const el of container.querySelectorAll("li")) stubRect(el, el.dataset.id!);
};

describe("a reorder commits before the next drag measures", () => {
  it("resolves collision and order against the reordered DOM, not the mount order", async () => {
    const { container, root, ends } = setup();
    stubAll(container);
    let t = 1000;
    const press = (id: string, y: number) => act(() => {
      container.querySelector(`li[data-id="${id}"]`)!.dispatchEvent(pointerEvent("pointerdown", { clientX: 50, clientY: y, timeStamp: t }));
    });
    const move = (x: number, y: number) => act(() => {
      t += 10;
      document.dispatchEvent(pointerEvent("pointermove", { clientX: x, clientY: y, timeStamp: t }));
    });
    const up = (x: number, y: number) => act(() => {
      t += 10;
      document.dispatchEvent(pointerEvent("pointerup", { clientX: x, clientY: y, timeStamp: t }));
    });

    // Drag 1: 'a' (index 0) down past 'c' -> expect b,c,a,d,e
    press("a", 50);
    move(50, 60); move(50, 160); move(50, 260);
    up(50, 260);
    // The space learns about the reorder from a MutationObserver, whose callback is a
    // microtask: yield so it lands before the next drag measures.
    await act(async () => {});
    // re-stub: rects follow the NEW visual positions? In jsdom stubRect is fixed per id —
    // after reorder, 'b' is at index0 visually y=0 but stubRect still says y=100. Restub by index.
    const ids = order(container);
    ids.forEach((id, i) => {
      const el = container.querySelector(`li[data-id="${id}"]`)!;
      const box = { x: 0, y: i * 100, width: 100, height: 100, top: i * 100, left: 0, right: 100, bottom: i * 100 + 100, toJSON: () => box };
      Object.defineProperty(el, "getBoundingClientRect", { configurable: true, value: () => box });
    });

    // Drag 2: 'a' is now index 2; drag it onto 'd' (index 3) center and release — adjacent flick
    press("a", 250);
    move(50, 300); move(50, 350);
    up(50, 350);
    expect(order(container)).toEqual(["b", "c", "d", "a", "e"]);
    act(() => root.unmount());
    container.remove();
  });
});
