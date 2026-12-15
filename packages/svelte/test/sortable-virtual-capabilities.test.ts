// VirtualList, the sortable composition and the strict board on Svelte against
// what the React wrappers offer: host-rendered rows and the imperative api,
// host-placed sortable parts, and board parts on host markup.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import VirtualList from "../src/virtual-list.svelte";
import SortablePartsHarness from "./sortable-parts-harness.svelte";
import SortableFacadeHarness from "./sortable-facade-harness.svelte";
import BoardPartsHarness from "./sortable-board-parts-harness.svelte";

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

let app: Record<string, unknown> | undefined;
afterEach(() => {
  if (app !== undefined) {
    unmount(app);
    app = undefined;
  }
  document.body.innerHTML = "";
});

function target(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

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

describe("VirtualList on Svelte", () => {
  it("capability(virtual-list.renderRow) renders each row's content from its data index", () => {
    const host = target();
    app = mount(VirtualList, {
      target: host,
      props: {
        count: 100,
        itemSize: 20,
        height: 200,
        label: "Invoices",
        renderRow: (index: number) => ({ tag: "strong", attrs: { class: "invoice" }, children: ["INV-" + String(index)] }),
      },
    });
    flushSync();
    const list = host.querySelector<HTMLElement>('[role="list"]');
    expect(list?.getAttribute("aria-label")).toBe("Invoices");
    const rows = [...host.querySelectorAll<HTMLElement>('[role="listitem"]')];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.querySelector("strong.invoice")?.textContent).toBe("INV-0");
    expect(rows[3]?.textContent).toBe("INV-3");
  });

  it("capability(virtual-list.controller) scrolls to an index and reads the window through api()", async () => {
    const host = target();
    const component = mount(VirtualList, {
      target: host,
      props: { count: 100, itemSize: 20, height: 200, label: "Rows" },
    });
    app = component;
    flushSync();
    await frame();
    const list = host.querySelector<HTMLElement>('[role="list"]') as HTMLElement;
    stub(list, "clientHeight", 200);
    stub(list, "scrollTop", 0);

    const api = component.api();
    api.scrollToIndex(10);
    await frame();
    expect(list.scrollTop).toBe(200);
    expect(api.visibleRange()).toEqual({ start: 7, end: 23 });

    api.scrollToIndex(50, "center");
    await frame();
    expect(list.scrollTop).toBe(50 * 20 - 100 + 10);
  });
});

describe("Sortable facade on Svelte", () => {
  it("renders rich row content, exposes handle props and announces item labels", () => {
    const host = target();
    app = mount(SortableFacadeHarness, {
      target: host,
      props: {
        items: [
          { id: "a", label: "Alpha", detail: "first" },
          { id: "b", label: "Beta", detail: "second" },
        ],
        itemClassName: (item: { readonly id: string }) => `row-${item.id}`,
      },
    });
    flushSync();
    const root = host.querySelector<HTMLElement>('[role="list"]') as HTMLElement;
    const a = row(root, "a");
    expect(a.className).toContain("row-a");
    expect(row(root, "b").className).toContain("row-b");
    const grip = a.querySelector<HTMLElement>('[data-part="handle"]');
    expect(grip?.getAttribute("data-handle-for")).toBe("a");
    expect(grip?.className).toBe("grip");
    expect(a.textContent).toContain("Alpha:first:0");

    key(a, " ");
    flushSync();
    expect(root.querySelector('[data-part="announcer"]')?.textContent).toContain("Picked up Alpha");
    key(a, "Escape");
    flushSync();
  });
});

describe("Sortable composition on Svelte", () => {
  it("capability(sortable-root.parts) composes instructions, live region, rows and handles with the list's ARIA and order", () => {
    const onSortChange = vi.fn();
    const host = target();
    app = mount(SortablePartsHarness, { target: host, props: { items: ["a", "b", "c"], onSortChange } });
    flushSync();
    const root = host.querySelector<HTMLElement>('[role="list"]') as HTMLElement;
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

    for (const [index, id] of ["a", "b", "c"].entries()) row(root, id).getBoundingClientRect = () => rect(0, index * 40, 160, 40);
    window.dispatchEvent(new Event("scroll"));

    pointer("pointerdown", a, 20, 20, 1000);
    pointer("pointermove", a, 20, 60, 1016);
    flushSync();
    expect(root.getAttribute("data-state")).toBe("idle");
    pointer("pointerup", a, 20, 60, 1032);
    pointer("pointerdown", grip, 20, 20, 2000);
    pointer("pointermove", a, 20, 30, 2016);
    flushSync();
    expect(root.getAttribute("data-state")).toBe("dragging");
    key(a, "Escape");
    flushSync();
    expect(root.getAttribute("data-state")).not.toBe("dragging");

    key(a, " ");
    flushSync();
    key(a, "ArrowDown");
    flushSync();
    key(a, "Enter");
    flushSync();
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(announcer?.textContent).toContain("a dropped, moved position 2 of 3");
  });
});

describe("StrictSortableBoard host markup on Svelte", () => {
  it("capability(sortable-board.parts) projects instructions, live region, containers, empty placeholders, rows and handles onto host markup", () => {
    const onBoardChange = vi.fn();
    const host = target();
    app = mount(BoardPartsHarness, { target: host, props: { onBoardChange } });
    flushSync();
    const root = host.querySelector<HTMLElement>("[data-sortable-board]") as HTMLElement;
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
    flushSync();
    expect(onBoardChange).toHaveBeenCalledWith([
      { id: "todo", items: ["a"] },
      { id: "done", items: ["b"] },
    ]);
    expect(announcer?.textContent).not.toBe("");
    expect(row(root, "b").getAttribute("role")).toBe("listitem");
  });
});
