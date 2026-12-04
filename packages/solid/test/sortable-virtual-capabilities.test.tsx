// VirtualList, the strict sortable composition and the strict board on Solid
// against what the React wrappers offer: host-rendered rows and the controller,
// and host-placed sortable and board parts with the same ARIA and payloads.

import { For, Show, createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { VirtualList, createVirtualListController } from "../src/virtual-list";
import {
  SortableStrictAnnouncer,
  SortableStrictHandle,
  SortableStrictInstructions,
  SortableStrictItem,
  SortableStrictRoot,
} from "../src/sortable-strict";
import {
  SortableBoardStrictAnnouncer,
  SortableBoardStrictContainer,
  SortableBoardStrictEmpty,
  SortableBoardStrictHandle,
  SortableBoardStrictInstructions,
  SortableBoardStrictItem,
  SortableBoardStrictRoot,
} from "../src/sortable-board-strict";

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

let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

const frame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 25);
  });

function stub(element: Element, name: string, value: number): void {
  Object.defineProperty(element, name, { value, configurable: true, writable: true });
}

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return { x, y, top: y, left: x, width, height, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect;
}

function row(root: ParentNode, id: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(`[data-id="${id}"]`);
  if (found === null) throw new Error(`no row ${id}`);
  return found;
}

function key(element: Element, name: string): void {
  element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
}

function pointer(type: string, element: Element, x: number, y: number, timeStamp: number): void {
  element.dispatchEvent(new PointerEvent(type, {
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

describe("VirtualList on Solid", () => {
  it("capability(virtual-list.renderRow) renders each row's content from its data index", () => {
    const view = renderView(() => (
      <VirtualList
        count={100}
        itemSize={20}
        height={200}
        label="Invoices"
        renderRow={(index) => <strong class="invoice">INV-{index}</strong>}
      />
    ));
    const rows = [...view.querySelectorAll<HTMLElement>('[role="listitem"]')];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.querySelector("strong.invoice")?.textContent).toBe("INV-0");
    expect(rows[3]?.textContent).toBe("INV-3");
  });

  it("capability(virtual-list.controller) scrolls to an index and reads the window through the controller", async () => {
    const controller = createVirtualListController();
    const view = renderView(() => (
      <VirtualList count={100} itemSize={20} height={200} label="Rows" controller={controller} />
    ));
    await frame();
    const list = view.querySelector<HTMLElement>('[role="list"]') as HTMLElement;
    stub(list, "clientHeight", 200);
    stub(list, "scrollTop", 0);

    controller.scrollToIndex(10);
    await frame();
    expect(list.scrollTop).toBe(200);
    expect(controller.visibleRange()).toEqual({ start: 7, end: 23 });

    controller.scrollToIndex(50, "center");
    await frame();
    expect(list.scrollTop).toBe(50 * 20 - 100 + 10);
  });
});

describe("SortableStrict composition on Solid", () => {
  it("capability(sortable-root.parts) composes instructions, live region, rows and handles with the list's ARIA and order", () => {
    const onSortChange = vi.fn();
    const items = ["a", "b", "c"];
    const view = renderView(() => (
      <SortableStrictRoot items={items} label="Sections" id="sections" handleOnly onSortChange={onSortChange} tag="ul">
        <SortableStrictInstructions />
        <SortableStrictAnnouncer />
        <For each={items}>
          {(id, index) => (
            <SortableStrictItem index={index()} tag="li">
              <SortableStrictHandle index={index()}>Grip</SortableStrictHandle>
              Row {id}
            </SortableStrictItem>
          )}
        </For>
      </SortableStrictRoot>
    ));
    const root = view.querySelector<HTMLElement>('[role="list"]') as HTMLElement;
    expect(root.tagName).toBe("UL");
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
    const grip = a.querySelector<HTMLElement>('[data-part="handle"]') as HTMLElement;
    expect(grip.getAttribute("data-handle-for")).toBe("a");
    expect(grip.getAttribute("aria-hidden")).toBe("true");

    for (const [index, id] of items.entries()) row(root, id).getBoundingClientRect = () => rect(0, index * 40, 160, 40);
    window.dispatchEvent(new Event("scroll"));

    pointer("pointerdown", a, 20, 20, 1000);
    pointer("pointermove", a, 20, 60, 1016);
    expect(root.getAttribute("data-state")).toBe("idle");
    pointer("pointerup", a, 20, 60, 1032);
    pointer("pointerdown", grip, 20, 20, 2000);
    pointer("pointermove", a, 20, 30, 2016);
    expect(root.getAttribute("data-state")).toBe("dragging");
    key(a, "Escape");
    expect(root.getAttribute("data-state")).not.toBe("dragging");

    key(a, " ");
    key(a, "ArrowDown");
    key(a, "Enter");
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(announcer?.textContent).toContain("a dropped, moved position 2 of 3");
  });
});

describe("SortableBoardStrict composition on Solid", () => {
  it("capability(sortable-board.parts) composes instructions, live region, containers, empty placeholders, rows and handles", () => {
    const onBoardChange = vi.fn();
    const [board, setBoard] = createSignal<readonly { readonly id: string; readonly items: readonly string[] }[]>([
      { id: "todo", items: ["a", "b"] },
      { id: "done", items: [] },
    ]);
    const view = renderView(() => (
      <SortableBoardStrictRoot
        containers={board()}
        label="Board"
        id="board"
        handleOnly
        onBoardChange={(next) => {
          onBoardChange(next);
          setBoard(next);
        }}
      >
        <SortableBoardStrictInstructions />
        <SortableBoardStrictAnnouncer />
        <For each={board()}>
          {(column) => (
            <SortableBoardStrictContainer containerId={column.id} tag="ul">
              <For each={column.items}>
                {(id, index) => (
                  <SortableBoardStrictItem containerId={column.id} index={index()} tag="li">
                    <SortableBoardStrictHandle containerId={column.id} index={index()}>Grip</SortableBoardStrictHandle>
                    Card {id}
                  </SortableBoardStrictItem>
                )}
              </For>
              <Show when={column.items.length === 0}>
                <SortableBoardStrictEmpty containerId={column.id} tag="li">Drop cards here</SortableBoardStrictEmpty>
              </Show>
            </SortableBoardStrictContainer>
          )}
        </For>
      </SortableBoardStrictRoot>
    ));
    const root = view.querySelector<HTMLElement>("[data-sortable-board]") as HTMLElement;
    expect(root.getAttribute("aria-label")).toBe("Board");
    expect(root.getAttribute("aria-describedby")).toBe("board-instructions");
    expect(root.querySelector("#board-instructions")?.textContent).toContain("Space");
    const announcer = root.querySelector<HTMLElement>('[data-part="announcer"]');
    expect(announcer?.getAttribute("aria-live")).toBe("polite");

    const todo = root.querySelector<HTMLElement>('[data-container-id="todo"]') as HTMLElement;
    const done = root.querySelector<HTMLElement>('[data-container-id="done"]') as HTMLElement;
    expect(todo.getAttribute("role")).toBe("list");
    expect(done.getAttribute("data-empty")).toBe("");
    expect(root.querySelector('[data-empty-for="done"]')?.getAttribute("data-part")).toBe("empty");
    const b = row(root, "b");
    expect(b.getAttribute("role")).toBe("listitem");
    expect(b.querySelector('[data-part="handle"]')?.getAttribute("data-handle-for")).toBe("b");

    todo.getBoundingClientRect = () => rect(0, 0, 200, 200);
    done.getBoundingClientRect = () => rect(250, 0, 200, 200);
    row(root, "a").getBoundingClientRect = () => rect(0, 0, 160, 40);
    b.getBoundingClientRect = () => rect(0, 50, 160, 40);

    key(b, "Enter");
    key(b, "ArrowRight");
    expect(done.getAttribute("data-drop-target")).toBe("");
    key(b, "Enter");
    expect(onBoardChange).toHaveBeenCalledWith([
      { id: "todo", items: ["a"] },
      { id: "done", items: ["b"] },
    ]);
    expect(announcer?.textContent).not.toBe("");
    expect(root.querySelector('[data-empty-for="done"]')).toBeNull();
  });
});
