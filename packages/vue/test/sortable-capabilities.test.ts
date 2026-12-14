// The sortable list and board on Vue against what the React compositions
// offer: host-placed instructions, live region, rows and drag handles, with the
// same ARIA and callback payloads.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import {
  SortableAnnouncerPart,
  SortableHandlePart,
  SortableInstructionsPart,
  SortableItemPart,
  SortableRootPart,
} from "../src/sortable-parts";
import { StrictSortableBoard } from "../src/sortable-board-strict";
import { Sortable } from "../src/sortable";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? "mouse";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

afterEach(() => {
  document.body.innerHTML = "";
});

const ITEMS = ["a", "b", "c"] as const;

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return { x, y, top: y, left: x, width, height, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect;
}

function row(root: ParentNode, id: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(`[data-id="${id}"]`);
  if (found === null) throw new Error(`no row ${id}`);
  return found;
}

function key(target: Element, name: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
}

function pointer(type: string, target: Element, x: number, y: number, timeStamp: number): void {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    button: 0,
    isPrimary: true,
    pointerType: "mouse",
    clientX: x,
    clientY: y,
    timeStamp,
  } as PointerEventInit));
}

describe("Sortable facade on Vue", () => {
  it("renders rich row content, exposes handle props and announces item labels", async () => {
    const richItems = [
      { id: "a", label: "Alpha", detail: "first" },
      { id: "b", label: "Beta", detail: "second" },
    ];
    const wrapper = mount(Sortable, {
      attachTo: document.body,
      props: {
        items: richItems,
        handleOnly: true,
        reducedMotion: true,
      },
      slots: {
        item: ({ item, state, handleProps }: {
          readonly item: { readonly id: string; readonly label: string; readonly detail?: unknown };
          readonly state: { readonly index: number };
          readonly handleProps: Record<string, unknown>;
        }) => [
          h("span", { ...handleProps, class: "grip" }, "grip"),
          h("span", `${item.label}:${String(item.detail)}:${state.index}`),
        ],
      },
    });
    await nextTick();
    const root = wrapper.element as HTMLElement;
    const a = row(root, "a");
    const grip = a.querySelector<HTMLElement>('[data-part="handle"]');
    expect(grip?.getAttribute("data-handle-for")).toBe("a");
    expect(grip?.className).toBe("grip");
    expect(a.textContent).toContain("Alpha:first:0");

    key(a, " ");
    await nextTick();
    expect(root.querySelector('[data-part="announcer"]')?.textContent).toContain("Picked up Alpha");
    key(a, "Escape");
    wrapper.unmount();
  });

  it("applies itemClassName to generated rows", async () => {
    const wrapper = mount(Sortable, {
      attachTo: document.body,
      props: {
        items: [
          { id: "a", label: "Alpha" },
          { id: "b", label: "Beta" },
        ],
        itemClassName: (item: { readonly id: string }) => `row-${item.id}`,
      },
    });
    await nextTick();
    expect(row(wrapper.element as HTMLElement, "a").className).toContain("row-a");
    expect(row(wrapper.element as HTMLElement, "b").className).toContain("row-b");
    wrapper.unmount();
  });
});

describe("Sortable composition on Vue", () => {
  it("capability(sortable-root.parts) composes instructions, live region, rows and handles with the list's ARIA and order", async () => {
    const onSortChange = vi.fn();
    const Host = defineComponent({
      setup: () => () =>
        h(SortableRootPart, {
          items: [...ITEMS],
          label: "Sections",
          id: "sections",
          handleOnly: true,
          onSortChange,
          tag: "ul",
        }, {
          default: () => [
            h(SortableInstructionsPart),
            h(SortableAnnouncerPart),
            ...ITEMS.map((id) =>
              h(SortableItemPart, { itemId: id, key: id, tag: "li" }, {
                default: () => [h(SortableHandlePart, { itemId: id }, { default: () => "Grip" }), "Row " + id],
              }),
            ),
          ],
        }),
    });
    const wrapper = mount(Host, { attachTo: document.body });
    await nextTick();
    const root = wrapper.element as HTMLElement;
    expect(root.tagName).toBe("UL");
    expect(root.getAttribute("role")).toBe("list");
    expect(root.getAttribute("aria-label")).toBe("Sections");
    expect(root.getAttribute("aria-describedby")).toBe("sections-instructions");
    expect(root.querySelector("#sections-instructions")?.textContent).toContain("Space");
    const announcer = root.querySelector<HTMLElement>('[data-part="announcer"]');
    expect(announcer?.getAttribute("aria-live")).toBe("polite");

    const a = row(root, "a");
    expect(a.tagName).toBe("LI");
    expect(a.getAttribute("role")).toBe("listitem");
    expect(a.getAttribute("aria-roledescription")).toBe("sortable item");
    expect(a.getAttribute("tabindex")).toBe("0");
    const grip = a.querySelector<HTMLElement>('[data-part="handle"]');
    expect(grip?.getAttribute("data-handle-for")).toBe("a");
    expect(grip?.getAttribute("aria-hidden")).toBe("true");

    for (const [index, id] of ITEMS.entries()) row(root, id).getBoundingClientRect = () => rect(0, index * 40, 160, 40);
    window.dispatchEvent(new Event("scroll"));

    pointer("pointerdown", a, 20, 20, 1000);
    pointer("pointermove", a, 20, 60, 1016);
    await nextTick();
    expect(root.getAttribute("data-state")).toBe("idle");
    pointer("pointerup", a, 20, 60, 1032);
    pointer("pointerdown", grip as HTMLElement, 20, 20, 2000);
    pointer("pointermove", a, 20, 30, 2016);
    await nextTick();
    expect(root.getAttribute("data-state")).toBe("dragging");
    key(a, "Escape");
    await nextTick();
    expect(root.getAttribute("data-state")).not.toBe("dragging");

    key(a, " ");
    await nextTick();
    key(a, "ArrowDown");
    await nextTick();
    key(a, "Enter");
    await nextTick();
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(announcer?.textContent).toContain("a dropped, moved position 2 of 3");
    wrapper.unmount();
  });
});

describe("StrictSortableBoard host markup on Vue", () => {
  it("capability(sortable-board.parts) projects instructions, live region, containers, empty placeholders, rows and handles onto host markup", async () => {
    const onBoardChange = vi.fn();
    const Host = defineComponent({
      setup: () => () =>
        h(StrictSortableBoard, {
          containers: [{ id: "todo", items: ["a", "b"] }, { id: "done", items: [] }],
          label: "Board",
          id: "board",
          handleOnly: true,
          onBoardChange,
        }, {
          default: () => [
            h("ul", { "data-container-id": "todo" }, [
              h("li", { "data-id": "a" }, [h("span", { "data-part": "handle" }, "Grip"), "Card a"]),
              h("li", { "data-id": "b" }, [h("span", { "data-part": "handle" }, "Grip"), "Card b"]),
            ]),
            h("ul", { "data-container-id": "done" }, [h("li", { "data-empty-for": "done" }, "Drop cards here")]),
          ],
        }),
    });
    const wrapper = mount(Host, { attachTo: document.body });
    await nextTick();
    const root = wrapper.element as HTMLElement;
    expect(root.getAttribute("aria-label")).toBe("Board");
    expect(root.getAttribute("aria-describedby")).toBe("board-instructions");
    expect(root.querySelector("#board-instructions")?.textContent).toContain("Space");
    const announcer = root.querySelector<HTMLElement>('[data-part="announcer"]');
    expect(announcer?.getAttribute("aria-live")).toBe("polite");

    const todo = root.querySelector<HTMLElement>('[data-container-id="todo"]');
    const done = root.querySelector<HTMLElement>('[data-container-id="done"]');
    expect(todo?.getAttribute("role")).toBe("list");
    expect(done?.getAttribute("data-empty")).toBe("");
    expect(root.querySelector('[data-empty-for="done"]')?.getAttribute("data-part")).toBe("empty");
    const b = row(root, "b");
    expect(b.getAttribute("role")).toBe("listitem");
    expect(b.querySelector('[data-part="handle"]')?.getAttribute("data-handle-for")).toBe("b");

    (todo as HTMLElement).getBoundingClientRect = () => rect(0, 0, 200, 200);
    (done as HTMLElement).getBoundingClientRect = () => rect(250, 0, 200, 200);
    row(root, "a").getBoundingClientRect = () => rect(0, 0, 160, 40);
    b.getBoundingClientRect = () => rect(0, 50, 160, 40);

    key(b, "Enter");
    key(b, "ArrowRight");
    expect(done?.getAttribute("data-drop-target")).toBe("");
    key(b, "Enter");
    await nextTick();
    expect(onBoardChange).toHaveBeenCalledWith([
      { id: "todo", items: ["a"] },
      { id: "done", items: ["b"] },
    ]);
    expect(announcer?.textContent).not.toBe("");
    wrapper.unmount();
  });
});
