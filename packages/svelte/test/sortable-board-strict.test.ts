// Strict board proof on Svelte: host-composed markup in the slot, shared DOM
// binding, and the DOM-free primitive's board state.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Harness from "./sortable-board-harness.svelte";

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

const BOARD = [
  { id: "left", items: ["a", "b"] },
  { id: "right", items: ["c"] },
] as const;

let app: ReturnType<typeof mount> | undefined;
afterEach(() => {
  if (app !== undefined) {
    unmount(app);
    app = undefined;
  }
  document.body.innerHTML = "";
});

function mountBoard(props: Record<string, unknown> = {}): HTMLElement {
  const target = document.createElement("div");
  document.body.append(target);
  app = mount(Harness, {
    target,
    props: {
      containers: BOARD,
      label: "Board",
      id: "board",
      ...props,
    },
  });
  flushSync();
  const root = target.querySelector<HTMLElement>("[data-sortable-board]");
  if (root === null) throw new Error("no strict board root");
  return root;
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

describe("StrictSortableBoard on Svelte", () => {
  it("projects primitive part contracts onto host-composed markup", () => {
    const root = mountBoard();
    expect(root.getAttribute("aria-label")).toBe("Board");
    expect(root.getAttribute("aria-describedby")).toBe("board-instructions");
    expect(root.querySelector("#board-instructions")?.textContent).toContain("Space");
    expect(row(root, "a").getAttribute("tabindex")).toBe("0");
    expect(row(root, "b").getAttribute("tabindex")).toBe("-1");
    expect(column(root, "right").getAttribute("role")).toBe("list");
  });

  it("runs a cross-container keyboard drag and reports the committed board", () => {
    const onBoardChange = vi.fn();
    const onBoardCommit = vi.fn();
    const root = mountBoard({ onBoardChange, onBoardCommit });
    stubLayout(root);
    const active = row(root, "b");

    key(active, "Enter");
    expect(root.getAttribute("data-state")).toBe("dragging");
    key(active, "ArrowRight");
    expect(column(root, "right").getAttribute("data-drop-target")).toBe("");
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
    expect(root.getAttribute("data-state")).not.toBe("dragging");
  });

  it("carries multi-select cargo under one lifted copy on Svelte-owned markup", async () => {
    const root = mountBoard({ multiSelect: true, selectedIds: ["b", "c"] });
    stubLayout(root);
    const active = row(root, "b");

    pointer("pointerdown", active, 20, 60, 1000);
    pointer("pointermove", active, 20, 70, 1016);
    pointer("pointermove", active, 300, 20, 1024);
    await new Promise((resolve) => setTimeout(resolve, 40));

    // One lifted copy follows the pointer; every travelling row hides in its slot.
    expect(document.querySelectorAll("[data-drag-preview]")).toHaveLength(1);
    expect(row(root, "b").getAttribute("style")).toContain("visibility: hidden");
    expect(row(root, "c").getAttribute("style")).toContain("visibility: hidden");
    expect(row(root, "a").getAttribute("style")).not.toContain("visibility: hidden");
  });

  it("uses handle-only activation without core inspecting DOM targets", () => {
    const root = mountBoard({ handleOnly: true });
    stubLayout(root);
    const active = row(root, "b");

    pointer("pointerdown", active, 20, 60, 1000);
    pointer("pointermove", active, 300, 10, 1016);
    pointer("pointermove", active, 300, 10, 1024);
    expect(root.getAttribute("data-state")).not.toBe("dragging");
    pointer("pointerup", active, 300, 10, 1032);

    const handle = active.querySelector<HTMLElement>('[data-part="handle"]');
    expect(handle).not.toBeNull();
    pointer("pointerdown", handle as HTMLElement, 20, 60, 2000);
    pointer("pointermove", handle as HTMLElement, 300, 10, 2016);
    pointer("pointermove", handle as HTMLElement, 300, 10, 2024);
    expect(root.getAttribute("data-state")).toBe("dragging");
  });
});
