// <bevelo-virtual-list>, <bevelo-sortable> and <bevelo-strict-sortable-board>
// against what the React wrappers offer: host-rendered rows and the imperative
// api, a host-marked drag handle, and board parts on host markup.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements/virtual-list";
import "../src/elements/sortable";
import "../src/sortable-board-strict";
import type { StrictSortableBoardElement } from "../src/sortable-board-strict";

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

describe("<bevelo-virtual-list>", () => {
  it("capability(virtual-list.renderRow) renders each row's content from its data index", () => {
    const list = document.createElement("bevelo-virtual-list");
    list.count = 100;
    list.itemSize = 20;
    list.height = 200;
    list.label = "Invoices";
    const strong = (index: number): HTMLElement => {
      const node = document.createElement("strong");
      node.className = "invoice";
      node.textContent = "INV-" + String(index);
      return node;
    };
    list.renderRow = (index) => (index === 0 ? strong(index) : { tag: "strong", attrs: { class: "invoice" }, children: ["INV-" + String(index)] });
    document.body.append(list);
    flush();
    const rows = [...list.querySelectorAll<HTMLElement>('[role="listitem"]')];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.querySelector("strong.invoice")?.textContent).toBe("INV-0");
    expect(rows[3]?.textContent).toBe("INV-3");
  });

  it("capability(virtual-list.controller) scrolls to an index and reads the window through the element's api", async () => {
    const list = document.createElement("bevelo-virtual-list");
    list.count = 100;
    list.itemSize = 20;
    list.height = 200;
    list.label = "Rows";
    document.body.append(list);
    flush();
    await frame();
    const scroller = list.querySelector<HTMLElement>('[role="list"]') as HTMLElement;
    stub(scroller, "clientHeight", 200);
    stub(scroller, "scrollTop", 0);

    list.api.scrollToIndex(10);
    scroller.dispatchEvent(new Event("scroll"));
    await frame();
    expect(scroller.scrollTop).toBe(200);
    expect(list.api.visibleRange()).toEqual({ start: 7, end: 23 });

    list.api.scrollToIndex(50, "center");
    scroller.dispatchEvent(new Event("scroll"));
    await frame();
    expect(scroller.scrollTop).toBe(50 * 20 - 100 + 10);
  });
});

describe("<bevelo-sortable>", () => {
  it("capability(sortable-root.parts) renders instructions and live region, and binds a host-marked handle with the list's ARIA and order", () => {
    const list = document.createElement("bevelo-sortable");
    list.items = ["a", "b", "c"];
    list.label = "Sections";
    list.setAttribute("id", "sections-host");
    list.handleOnly = true;
    list.innerHTML = ["a", "b", "c"].map((id) => `<div><span data-part="handle">Grip</span>Row ${id}</div>`).join("");
    const changes: unknown[] = [];
    const commits: unknown[] = [];
    list.addEventListener("bevelo-sort-change", (event) => changes.push(event.detail));
    list.addEventListener("bevelo-sort-commit", (event) => commits.push(event.detail));
    document.body.append(list);
    flush();

    const root = list.querySelector<HTMLElement>('[role="list"]') as HTMLElement;
    expect(root.getAttribute("aria-label")).toBe("Sections");
    const described = root.getAttribute("aria-describedby") ?? "";
    expect(described).not.toBe("");
    expect(list.querySelector(`[id="${described}"]`)?.textContent).toContain("Space");
    const announcer = root.querySelector<HTMLElement>('[data-part="announcer"]');
    expect(announcer?.getAttribute("aria-live")).toBe("polite");

    const a = row(root, "a");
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
    flush();
    expect(root.getAttribute("data-state")).toBe("idle");
    pointer("pointerup", a, 20, 60, 1032);
    pointer("pointerdown", grip, 20, 20, 2000);
    pointer("pointermove", a, 20, 30, 2016);
    flush();
    expect(root.getAttribute("data-state")).toBe("dragging");
    key(a, "Escape");
    flush();
    expect(root.getAttribute("data-state")).not.toBe("dragging");

    key(a, " ");
    flush();
    key(a, "ArrowDown");
    flush();
    key(a, "Enter");
    flush();
    expect(changes).toEqual([["b", "a", "c"]]);
    expect(commits).toEqual([{ ids: ["b", "a", "c"], activeIds: ["a"] }]);
    expect(announcer?.textContent).toContain("a dropped, moved position 2 of 3");
  });
});

describe("<bevelo-strict-sortable-board>", () => {
  it("capability(sortable-board.parts) projects instructions, live region, containers, empty placeholders, rows and handles onto host markup", () => {
    const board = document.createElement("bevelo-strict-sortable-board") as StrictSortableBoardElement;
    board.setAttribute("label", "Board");
    board.setAttribute("board-id", "board");
    board.setAttribute("handle-only", "");
    board.containers = [{ id: "todo", items: ["a", "b"] }, { id: "done", items: [] }];
    board.innerHTML = `
      <div data-part="instructions"></div>
      <div data-part="announcer"></div>
      <ul data-container-id="todo">
        <li data-id="a"><span data-part="handle">Grip</span>Card a</li>
        <li data-id="b"><span data-part="handle">Grip</span>Card b</li>
      </ul>
      <ul data-container-id="done"><li data-empty-for="done">Drop cards here</li></ul>`;
    const changes: unknown[] = [];
    board.addEventListener("board-change", (event) => changes.push((event as CustomEvent).detail));
    document.body.append(board);

    expect(board.getAttribute("aria-label")).toBe("Board");
    expect(board.getAttribute("aria-describedby")).toBe("board-instructions");
    expect(board.querySelector("#board-instructions")?.textContent).toContain("Space");
    const announcer = board.querySelector<HTMLElement>('[data-part="announcer"]');
    expect(announcer?.getAttribute("aria-live")).toBe("polite");

    const todo = board.querySelector<HTMLElement>('[data-container-id="todo"]') as HTMLElement;
    const done = board.querySelector<HTMLElement>('[data-container-id="done"]') as HTMLElement;
    expect(todo.getAttribute("role")).toBe("list");
    expect(done.getAttribute("data-empty")).toBe("");
    expect(board.querySelector('[data-empty-for="done"]')?.getAttribute("data-part")).toBe("empty");
    const b = row(board, "b");
    expect(b.getAttribute("role")).toBe("listitem");
    expect(b.querySelector('[data-part="handle"]')?.getAttribute("data-handle-for")).toBe("b");

    todo.getBoundingClientRect = () => rect(0, 0, 200, 200);
    done.getBoundingClientRect = () => rect(250, 0, 200, 200);
    row(board, "a").getBoundingClientRect = () => rect(0, 0, 160, 40);
    b.getBoundingClientRect = () => rect(0, 50, 160, 40);

    key(b, "Enter");
    key(b, "ArrowRight");
    expect(done.getAttribute("data-drop-target")).toBe("");
    key(b, "Enter");
    expect(changes).toEqual([[
      { id: "todo", items: ["a"] },
      { id: "done", items: ["b"] },
    ]]);
    expect(announcer?.textContent).not.toBe("");
  });
});
