// Strict board proof as a Web Component: host light DOM composes the board,
// the custom element binds it, and the primitive owns pure board state.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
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

function mountBoard(options: { handleOnly?: boolean; multiSelect?: boolean } = {}): StrictSortableBoardElement {
  const element = document.createElement("bevelo-strict-sortable-board") as StrictSortableBoardElement;
  element.setAttribute("label", "Board");
  element.setAttribute("board-id", "board");
  if (options.handleOnly === true) element.setAttribute("handle-only", "");
  if (options.multiSelect === true) element.setAttribute("multi-select", "");
  element.innerHTML = `
    <section data-container-id="left">
      <div data-id="a">Card a</div>
      <div data-id="b">${options.handleOnly === true ? '<span data-part="handle">Grip</span>' : ""}Card b</div>
    </section>
    <section data-container-id="right">
      <div data-id="c">Card c</div>
    </section>`;
  document.body.append(element);
  return element;
}

function row(root: ParentNode, id: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(`[data-id="${id}"]`);
  if (found === null) throw new Error(`no row ${id}`);
  return found;
}

function column(root: ParentNode, id: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(`[data-container-id="${id}"]`);
  if (found === null) throw new Error(`no container ${id}`);
  return found;
}

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    top: y,
    left: x,
    width,
    height,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  } as DOMRect;
}

function stubLayout(root: ParentNode): void {
  column(root, "left").getBoundingClientRect = () => rect(0, 0, 200, 200);
  column(root, "right").getBoundingClientRect = () => rect(250, 0, 200, 200);
  row(root, "a").getBoundingClientRect = () => rect(0, 0, 160, 40);
  row(root, "b").getBoundingClientRect = () => rect(0, 50, 160, 40);
  row(root, "c").getBoundingClientRect = () => rect(250, 0, 160, 40);
}

function key(target: Element, keyName: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true }));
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

describe("StrictSortableBoardElement", () => {
  it("projects primitive part contracts onto host light DOM", () => {
    const element = mountBoard();
    expect(element.getAttribute("data-sortable-board")).toBe("");
    expect(element.getAttribute("aria-label")).toBe("Board");
    expect(element.getAttribute("aria-describedby")).toBe("board-instructions");
    expect(element.querySelector("#board-instructions")?.textContent).toContain("Space");
    expect(row(element, "a").getAttribute("tabindex")).toBe("0");
    expect(row(element, "b").getAttribute("tabindex")).toBe("-1");
    expect(column(element, "right").getAttribute("role")).toBe("list");
  });

  it("runs a cross-container keyboard drag and emits the committed board", () => {
    const element = mountBoard();
    const onBoardChange = vi.fn();
    const onBoardCommit = vi.fn();
    element.addEventListener("board-change", (event) => onBoardChange((event as CustomEvent).detail));
    element.addEventListener("board-commit", (event) => onBoardCommit((event as CustomEvent).detail));
    stubLayout(element);
    const active = row(element, "b");

    key(active, "Enter");
    expect(element.getAttribute("data-state")).toBe("dragging");
    key(active, "ArrowRight");
    expect(column(element, "right").getAttribute("data-drop-target")).toBe("");
    key(active, "Enter");

    expect(onBoardChange).toHaveBeenCalledTimes(1);
    expect(onBoardChange).toHaveBeenCalledWith([
      { id: "left", items: ["a"] },
      { id: "right", items: ["c", "b"] },
    ]);
    expect(onBoardCommit).toHaveBeenCalledWith({
      containers: [
        { id: "left", items: ["a"] },
        { id: "right", items: ["c", "b"] },
      ],
      activeIds: ["b"],
    });
    expect(element.getAttribute("data-state")).not.toBe("dragging");
  });

  it("carries multi-select cargo under one lifted copy on light-DOM rows", async () => {
    const element = mountBoard({ multiSelect: true });
    element.selectedIds = ["b", "c"];
    stubLayout(element);
    const active = row(element, "b");

    pointer("pointerdown", active, 20, 60, 1000);
    pointer("pointermove", active, 20, 70, 1016);
    pointer("pointermove", active, 300, 20, 1024);
    await new Promise((resolve) => setTimeout(resolve, 40));

    // One lifted copy follows the pointer; every travelling row hides in its slot.
    expect(document.querySelectorAll("[data-drag-preview]")).toHaveLength(1);
    expect(row(element, "b").getAttribute("style")).toContain("visibility: hidden");
    expect(row(element, "c").getAttribute("style")).toContain("visibility: hidden");
    expect(row(element, "a").getAttribute("style")).not.toContain("visibility: hidden");
  });

  it("uses handle-only activation without core inspecting DOM targets", () => {
    const element = mountBoard({ handleOnly: true });
    stubLayout(element);
    const active = row(element, "b");

    pointer("pointerdown", active, 20, 60, 1000);
    pointer("pointermove", active, 300, 10, 1016);
    pointer("pointermove", active, 300, 10, 1024);
    expect(element.getAttribute("data-state")).not.toBe("dragging");
    pointer("pointerup", active, 300, 10, 1032);

    const handle = active.querySelector<HTMLElement>('[data-part="handle"]');
    expect(handle).not.toBeNull();
    pointer("pointerdown", handle as HTMLElement, 20, 60, 2000);
    pointer("pointermove", handle as HTMLElement, 300, 10, 2016);
    pointer("pointermove", handle as HTMLElement, 300, 10, 2024);
    expect(element.getAttribute("data-state")).toBe("dragging");
  });

  it("reflects properties, emits selection, rereads host light DOM, and survives reconnect", () => {
    const element = mountBoard({ multiSelect: true });
    element.label = "Project board";
    element.multiSelect = false;
    element.handleOnly = true;
    element.disabled = true;
    element.setAttribute("activation-distance", "not a number");
    element.setAttribute("drag-overlay", "false");

    expect(element.getAttribute("label")).toBe("Project board");
    expect(element.multiSelect).toBe(false);
    expect(element.handleOnly).toBe(true);
    expect(element.disabled).toBe(true);

    const left = column(element, "left");
    const right = column(element, "right");
    right.append(row(element, "b"));
    element.syncContainersFromDom();
    expect(element.containers).toEqual([
      { id: "left", items: ["a"] },
      { id: "right", items: ["c", "b"] },
    ]);

    element.remove();
    document.body.append(element);
    expect(element.querySelector('[data-part="instructions"]')).not.toBeNull();
    expect(element.querySelector('[data-part="announcer"]')).not.toBeNull();
    expect(left.isConnected).toBe(true);
  });
});
