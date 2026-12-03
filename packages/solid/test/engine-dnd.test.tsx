// The ./dnd primitives in a real Solid tree: a list or a board renders from a signal, the
// app applies each drop in `onDrop`, and Solid's DOM update is the commit the engine waits
// for. jsdom has no layout, so rows report a rect from their place among their siblings,
// and a manual frame loop decides when frames run.

import { applyBoardDrop } from "@bevelo/dnd/apply";
import { boardZones, operations } from "@bevelo/dnd/dom";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { For, createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { createDragDrop, createDragItem, createDropZone } from "../src/dnd";
import type { Dnd, DndOptions, DropResult } from "../src/dnd";

type Op = "move" | "copy";
type Columns = Record<string, string[]>;

const ROW = 20;
const WIDTH = 100;

const rect = (x: number, y: number, width: number, height: number): DOMRect =>
  ({ x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({}) }) as DOMRect;

/** A zone sits at its `data-left`; a row is stacked by its index among the zone's rows. */
function layout(el: HTMLElement): DOMRect {
  if (el.dataset.left !== undefined) return rect(Number(el.dataset.left), 0, WIDTH, 400);
  const zone = el.parentElement;
  if (zone?.dataset.left === undefined) return rect(0, 0, 0, 0);
  return rect(Number(zone.dataset.left), [...zone.children].indexOf(el) * ROW - zone.scrollTop, WIDTH, ROW);
}

const original = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    return layout(this);
  };
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = original;
});

// jsdom has no PointerEvent: the pointer fields go on a MouseEvent.
function pointer(type: string, x: number, y: number): PointerEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
  for (const [name, value] of [["pointerId", 1], ["isPrimary", true], ["pointerType", "mouse"]] as const) {
    Object.defineProperty(event, name, { value });
  }
  return event as unknown as PointerEvent;
}

const press = (target: Element, key: string): void => {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
};

let frame: ManualFrameLoop;
let dispose: (() => void) | undefined;
const tick = (ms = 16): void => frame.advance(ms);

function Board(props: { dnd: Dnd<Op>; columns: () => Columns }) {
  return (
    <For each={Object.keys(props.columns())}>
      {(id, index) => {
        const items = () => props.columns()[id] ?? [];
        const zone = createDropZone(props.dnd, () => ({ id, items: items() }));
        return (
          <ul ref={zone.ref} id={id} data-left={index() * 200} data-over={zone.over() ? "" : undefined}>
            <For each={items()}>
              {(key) => {
                const item = createDragItem(props.dnd, () => key);
                return (
                  <li ref={item.ref} {...item.attrs()} data-key={key} data-dragging={item.dragging() ? "" : undefined}>
                    {key}
                  </li>
                );
              }}
            </For>
          </ul>
        );
      }}
    </For>
  );
}

function mount(initial: Columns, options: Partial<Omit<DndOptions<Op>, "plugins">> = {}) {
  frame = createManualFrameLoop();
  const [columns, setColumns] = createSignal(initial);
  const drops: DropResult<Op>[] = [];
  let dnd!: Dnd<Op>;
  const host = document.createElement("div");
  document.body.append(host);
  dispose = render(() => {
    dnd = createDragDrop(() => ({
      plugins: [boardZones(), operations(["move", "copy"])],
      frame,
      onDrop(result) {
        drops.push(result);
        setColumns((current) => applyBoardDrop(current, result, { key: (k) => k, copy: (k) => k + "-copy" }));
      },
      ...options,
    }));
    return <Board dnd={dnd} columns={columns} />;
  }, host);
  const row = (key: string): HTMLElement => host.querySelector<HTMLElement>(`[data-key="${key}"]`)!;
  const order = (zone: string): string[] => [...host.querySelectorAll<HTMLElement>(`#${zone} > li`)].map((li) => li.dataset.key!);
  return { dnd, drops, columns, row, order, host };
}

/** Presses at a row centre and drags by (dx, dy), a frame after each move. Returns the end point. */
function drag(row: HTMLElement, dx: number, dy: number): { x: number; y: number } {
  const box = row.getBoundingClientRect();
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  row.dispatchEvent(pointer("pointerdown", start.x, start.y));
  document.dispatchEvent(pointer("pointermove", start.x, start.y + 3));
  tick();
  const end = { x: start.x + dx, y: start.y + dy };
  document.dispatchEvent(pointer("pointermove", end.x, end.y));
  tick();
  return end;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

describe("Solid dnd in one list", () => {
  it("reorders by pointer and settles once Solid has rendered the new order", () => {
    const { dnd, row, order } = mount({ list: ["a", "b", "c"] });
    const end = drag(row("a"), 0, 35);
    expect(row("a").hasAttribute("data-dragging")).toBe(true);
    expect(row("a").getAttribute("aria-pressed")).toBe("true");
    document.dispatchEvent(pointer("pointerup", end.x, end.y));
    expect(order("list")).toEqual(["b", "a", "c"]);
    tick();
    tick();
    expect(dnd.state.get().phase).toBe("idle");
    expect(row("a").hasAttribute("data-dragging")).toBe(false);
    expect(row("a").getAttribute("aria-pressed")).toBe("false");
    expect(row("b").style.transform).toBe("");
  });

  it("reorders by keyboard: Space lifts, arrows step, Space drops", () => {
    const { dnd, drops, row, order } = mount({ list: ["a", "b", "c"] });
    const a = row("a");
    expect(a.getAttribute("role")).toBe("button");
    expect(a.getAttribute("aria-describedby")).toBe(dnd.instructionsId);
    a.focus();
    press(a, " ");
    expect(dnd.state.get()).toMatchObject({ phase: "dragging", input: "keyboard" });
    press(a, "ArrowDown");
    press(a, "ArrowDown");
    press(a, " ");
    expect(drops[0]).toMatchObject({ operation: "move", ids: ["a"], to: { parentId: "list", before: null } });
    expect(order("list")).toEqual(["b", "c", "a"]);
    tick();
    tick();
    expect(dnd.state.get().phase).toBe("idle");
  });
});

describe("Solid dnd across two zones", () => {
  it("moves by pointer and marks the zone under the pointer", () => {
    const { drops, row, order, host } = mount({ todo: ["a", "b"], done: ["x", "y"] });
    const end = drag(row("a"), 200, 20);
    expect(host.querySelector("#done")!.hasAttribute("data-over")).toBe(true);
    expect(host.querySelector("#todo")!.hasAttribute("data-over")).toBe(false);
    document.dispatchEvent(pointer("pointerup", end.x, end.y));
    expect(drops[0]).toMatchObject({ zone: "done", to: { parentId: "done", before: "y" } });
    expect(order("todo")).toEqual(["b"]);
    expect(order("done")).toEqual(["x", "a", "y"]);
  });

  it("moves by keyboard with the cross-axis arrow", () => {
    const { drops, row, order } = mount({ todo: ["a", "b"], done: ["x", "y"] });
    const a = row("a");
    press(a, " ");
    press(a, "ArrowRight");
    press(a, " ");
    expect(drops[0]?.to.parentId).toBe("done");
    expect(order("todo")).toEqual(["b"]);
    expect(order("done")).toContain("a");
  });

  it("copies through the drop policy and leaves the source in place", () => {
    const { drops, row, order } = mount({ todo: ["a", "b"], done: ["x", "y"] }, { policy: () => "copy" });
    const end = drag(row("a"), 200, 20);
    document.dispatchEvent(pointer("pointerup", end.x, end.y));
    expect(drops[0]?.operation).toBe("copy");
    expect(order("todo")).toEqual(["a", "b"]);
    expect(order("done")).toEqual(["x", "a-copy", "y"]);
  });
});
