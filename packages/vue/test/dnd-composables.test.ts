// The dnd composables on a mounted Vue board: pointer and keyboard reorders inside a
// column and across two, a copy chosen by policy, and teardown with the component. jsdom
// has no layout, so rows report boxes from their place among their siblings.

import { mount } from "@vue/test-utils";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick, shallowRef } from "vue";
import type { PropType } from "vue";
import { applyBoardDrop } from "@bevelo/dnd/apply";
import type { DropResult, Operation } from "@bevelo/dnd/state";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { boardZones, operations } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDragState, useDropZone } from "../src/dnd";
import type { Dnd, DndOptions } from "../src/dnd";

const ROW = 20;
const WIDTH = 100;
const COLUMN_GAP = 200;

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect;
}

const original = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const column = this.closest("ul");
    if (column === null) return rect(0, 0, 0, 0);
    const left = Number(column.dataset.left ?? 0);
    if (this === column) return rect(left, 0, WIDTH, 400);
    const index = [...column.children].indexOf(this);
    return rect(left, index * ROW - column.scrollTop, WIDTH, ROW);
  };
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = original;
});

function pointer(type: string, x: number, y: number): PointerEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
  for (const [name, value] of [["pointerId", 1], ["isPrimary", true], ["pointerType", "mouse"]] as const) {
    Object.defineProperty(event, name, { value });
  }
  return event as unknown as PointerEvent;
}

const press = (target: EventTarget, key: string, init: KeyboardEventInit = {}): void => {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
};

let frame: ManualFrameLoop;
const tick = (): void => frame.advance(16);

const Card = defineComponent({
  props: { dnd: { type: Object as PropType<Dnd<Operation>>, required: true }, id: { type: String, required: true } },
  setup(props) {
    const item = useDragItem(props.dnd, () => props.id);
    return () =>
      h("li", { ref: item.ref, ...item.attrs.value, "data-key": props.id, "data-dragging": item.dragging.value ? "" : undefined }, props.id);
  },
});

const Column = defineComponent({
  props: {
    dnd: { type: Object as PropType<Dnd<Operation>>, required: true },
    id: { type: String, required: true },
    cards: { type: Array as PropType<string[]>, required: true },
    left: { type: Number, required: true },
  },
  setup(props) {
    const zone = useDropZone(props.dnd, () => ({ id: props.id, items: props.cards }));
    return () =>
      h(
        "ul",
        { ref: zone.ref, id: props.id, "data-left": props.left, "data-over": zone.over.value ? "" : undefined, "data-op": zone.operation.value ?? undefined },
        props.cards.map((card) => h(Card, { key: card, dnd: props.dnd, id: card })),
      );
  },
});

type Columns = Record<string, string[]>;

/** A board whose columns are host state; each drop is applied through `applyBoardDrop`. */
function mountBoard(initial: Columns, options: Partial<Omit<DndOptions<"move" | "copy">, "plugins">> = {}) {
  frame = createManualFrameLoop();
  const drops: DropResult<"move" | "copy">[] = [];
  const phases: string[] = [];
  const columns = shallowRef(initial);
  const Board = defineComponent({
    setup() {
      const dnd = useDnd({
        plugins: [boardZones(), operations(["move", "copy"])],
        policy: ({ modifiers }) => (modifiers.alt ? "copy" : "move"),
        frame,
        onDrop(result) {
          drops.push(result);
          columns.value = applyBoardDrop(columns.value, result, { key: (card) => card, copy: (card) => card + "+" });
        },
        ...options,
      });
      const phase = useDragState(dnd, (state) => state.phase);
      return () =>
        h("div", { "data-phase": phase.value }, [
          Object.entries(columns.value).map(([id, cards], i) =>
            h(Column, { key: id, dnd: dnd as unknown as Dnd<Operation>, id, cards, left: i * COLUMN_GAP }),
          ),
        ]);
    },
  });
  const wrapper = mount(Board, { attachTo: document.body });
  const row = (key: string): HTMLElement => (wrapper.element as HTMLElement).querySelector<HTMLElement>(`[data-key="${key}"]`)!;
  const order = (id: string): string[] =>
    [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>(`#${id} > li`)].map((li) => li.dataset.key!);
  const phase = (): string => wrapper.element.getAttribute("data-phase")!;
  /** Lets Vue patch, then runs frames until the drop settles. */
  async function settle(): Promise<void> {
    await nextTick();
    await nextTick();
    for (let i = 0; i < 4; i += 1) tick();
    await nextTick();
    phases.push(phase());
  }
  /** Presses a row's centre and drags by (dx, dy). */
  function drag(key: string, dx: number, dy: number): { x: number; y: number } {
    const box = row(key).getBoundingClientRect();
    const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    row(key).dispatchEvent(pointer("pointerdown", start.x, start.y));
    document.dispatchEvent(pointer("pointermove", start.x, start.y + 3));
    tick();
    const end = { x: start.x + dx, y: start.y + dy };
    document.dispatchEvent(pointer("pointermove", end.x, end.y));
    tick();
    return end;
  }
  return { wrapper, drops, columns, row, order, phase, settle, drag };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("dnd composables on Vue", () => {
  it("reorders a column by pointer and settles once the host commits", async () => {
    const board = mountBoard({ todo: ["a", "b", "c"] });
    await nextTick();
    const end = board.drag("a", 0, 35);
    await nextTick();
    expect(board.phase()).toBe("dragging");
    expect(board.row("a").hasAttribute("data-dragging")).toBe(true);
    expect(board.row("a").getAttribute("aria-pressed")).toBe("true");
    expect((board.wrapper.element as HTMLElement).querySelector("#todo")!.hasAttribute("data-over")).toBe(true);
    document.dispatchEvent(pointer("pointerup", end.x, end.y));
    // At pointer y=45 the preview spans 35..55; its leading edge has passed c's
    // midpoint (50), so the drop lands after c.
    expect(board.drops).toEqual([
      { operation: "move", zone: "todo", ids: ["a"], from: [{ parentId: "todo", before: "b" }], to: { parentId: "todo", before: null }, depth: 0 },
    ]);
    await board.settle();
    expect(board.order("todo")).toEqual(["b", "c", "a"]);
    expect(board.phase()).toBe("idle");
    expect(board.row("b").style.transform).toBe("");
    expect(board.row("a").hasAttribute("data-dragging")).toBe(false);
    board.wrapper.unmount();
  });

  it("reorders by keyboard: lift, step, drop", async () => {
    const board = mountBoard({ todo: ["a", "b", "c"] });
    await nextTick();
    const a = board.row("a");
    expect(a.getAttribute("role")).toBe("button");
    expect(a.getAttribute("aria-roledescription")).toBe("draggable");
    a.focus();
    press(a, " ");
    press(a, "ArrowDown");
    press(a, "ArrowDown");
    tick();
    press(a, " ");
    expect(board.drops[0]?.to).toEqual({ parentId: "todo", before: null });
    await board.settle();
    expect(board.order("todo")).toEqual(["b", "c", "a"]);
    expect(board.phase()).toBe("idle");
  });

  it("moves across two zones by pointer and by keyboard", async () => {
    const board = mountBoard({ todo: ["a", "b"], done: ["x", "y"] });
    await nextTick();
    const end = board.drag("a", COLUMN_GAP, 20);
    await nextTick();
    expect((board.wrapper.element as HTMLElement).querySelector("#done")!.hasAttribute("data-over")).toBe(true);
    expect((board.wrapper.element as HTMLElement).querySelector("#todo")!.hasAttribute("data-over")).toBe(false);
    document.dispatchEvent(pointer("pointerup", end.x, end.y));
    await board.settle();
    expect(board.order("todo")).toEqual(["b"]);
    expect(board.order("done")).toEqual(["x", "a", "y"]);

    const y = board.row("y");
    y.focus();
    press(y, " ");
    press(y, "ArrowLeft");
    tick();
    press(y, " ");
    expect(board.drops[1]).toMatchObject({ operation: "move", ids: ["y"], to: { parentId: "todo" } });
    await board.settle();
    expect(board.order("done")).toEqual(["x", "a"]);
    expect(board.order("todo")).toContain("y");
    expect(board.phase()).toBe("idle");
  });

  it("copies through the policy while Alt is held, and the zone shows the operation", async () => {
    const board = mountBoard({ todo: ["a", "b", "c"] });
    await nextTick();
    const end = board.drag("a", 0, 50);
    await nextTick();
    expect((board.wrapper.element as HTMLElement).querySelector("#todo")!.getAttribute("data-op")).toBe("move");
    press(document, "Alt", { altKey: true });
    await nextTick();
    expect((board.wrapper.element as HTMLElement).querySelector("#todo")!.getAttribute("data-op")).toBe("copy");
    document.dispatchEvent(pointer("pointerup", end.x, end.y));
    expect(board.drops[0]?.operation).toBe("copy");
    await board.settle();
    expect(board.order("todo")).toEqual(["a", "b", "c", "a+"]);
  });

  it("drops nothing where the policy refuses, and unmounting disposes the coordinator", async () => {
    const board = mountBoard({ todo: ["a", "b", "c"] }, { policy: () => null });
    await nextTick();
    const end = board.drag("a", 0, 50);
    document.dispatchEvent(pointer("pointerup", end.x, end.y));
    await board.settle();
    expect(board.drops).toEqual([]);
    expect(board.order("todo")).toEqual(["a", "b", "c"]);
    const a = board.row("a");
    board.wrapper.unmount();
    press(a, " ");
    expect(document.querySelector("[data-dnd-live]")).toBeNull();
  });
});
