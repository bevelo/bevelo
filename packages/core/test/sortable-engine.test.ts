// The strict sortables on @bevelo/dnd's createDnd, rendered by hand from their parts the
// way any host would: keyboard and pointer drags, the announcements, the roving tab stop,
// the board's lifted copy and an uncontrolled board adopting its drop. jsdom has no layout,
// so every rect is declared.

import { inPlacePreview, treeZones } from "@bevelo/dnd/dom";
import type { DropResult } from "@bevelo/dnd/state";
import { outline } from "@bevelo/dnd/tree";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { sortableStrictPrimitive } from "../src/primitives/sortable-strict";
import { sortableBoardStrictPrimitive } from "../src/primitives/sortable-board-strict";
import { bindSortableList } from "../src/bindings/sortable-list";
import { bindSortableBoard } from "../src/bindings/sortable-board";
import { createSortableEngine } from "../src/bindings/sortable-dnd";

function box(x: number, y: number, width: number, height: number): DOMRect {
  return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect;
}

function pointer(target: EventTarget, type: string, x: number, y: number): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
  for (const [key, value] of Object.entries({ pointerId: 1, isPrimary: true, pointerType: "mouse" })) {
    Object.defineProperty(event, key, { value });
  }
  target.dispatchEvent(event);
}

function key(target: EventTarget, name: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
}

const frame = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 40));

type Instance = { part(name: string, address?: { scope?: string; index?: number }): { attrs: Record<string, unknown> } | undefined };

function paint(element: HTMLElement, instance: Instance, name: string, address?: { scope?: string; index?: number }): void {
  for (const [attr, value] of Object.entries(instance.part(name, address)?.attrs ?? {})) {
    if (value === undefined || value === false || value === null) element.removeAttribute(attr);
    else element.setAttribute(attr, value === true ? "" : String(value));
  }
}

afterEach(() => {
  document.body.replaceChildren();
});

function mountList(items = ["a", "b", "c"], options: Record<string, unknown> = {}) {
  const onSortChange = vi.fn();
  const onSortCommit = vi.fn();
  const instance = sortableStrictPrimitive({ items, label: "Rows", id: "rows", onSortChange, onSortCommit, ...options });
  const root = document.createElement("div");
  const announcer = document.createElement("div");
  const rows = items.map((id, index) => {
    const row = document.createElement("div");
    row.textContent = id;
    // Painted rects, as a browser reports them: the engine's translate included.
    const drag = (axis: "x" | "y"): number => parseFloat(row.style.getPropertyValue("--bevelo-drag-" + axis)) || 0;
    row.getBoundingClientRect = () => box(drag("x"), index * 40 + drag("y"), 160, 40);
    return row;
  });
  root.getBoundingClientRect = () => box(0, 0, 200, 400);
  const repaint = (): void => {
    paint(root, instance, "root");
    paint(announcer, instance, "announcer");
    rows.forEach((row, index) => paint(row, instance, "item", { index }));
  };
  repaint();
  root.append(announcer, ...rows);
  document.body.append(root);
  instance.subscribe(repaint);
  const unbind = bindSortableList(root, instance as never);
  return { instance, root, rows, announcer, onSortChange, onSortCommit, unbind };
}

describe("sortable list on createDnd", () => {
  it("keeps a repeated item part bound to its stable identity", () => {
    const instance = sortableStrictPrimitive({ items: ["a", "b", "c"], label: "Rows", id: "rows" });
    expect(instance.part("item", { id: "b" })?.attrs["data-id"]).toBe("b");
    expect(instance.part("item", { id: "b" })?.state["index"]).toBe(1);

    let notifications = 0;
    const unsubscribe = instance.subscribePart("item", () => {
      notifications += 1;
    }, { id: "b" });
    instance.update({ items: ["b", "a", "c"] });
    expect(notifications).toBe(1);
    expect(instance.part("item", { id: "b" })?.attrs["data-id"]).toBe("b");
    expect(instance.part("item", { id: "b" })?.state["index"]).toBe(0);
    unsubscribe();
    instance.dispose();
  });

  it("lifts, steps and drops from the keyboard, announcing through dnd's messages", () => {
    const view = mountList();
    const [a] = view.rows;
    key(a!, " ");
    expect(view.root.getAttribute("data-state")).toBe("dragging");
    expect(view.announcer.textContent).toContain("Picked up a");
    key(a!, "ArrowDown");
    expect(view.instance.get().order).toEqual(["b", "a", "c"]);
    expect(view.instance.get().overId).toBe("b");
    key(a!, "Enter");
    expect(view.onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(view.onSortCommit).toHaveBeenCalledWith({ ids: ["b", "a", "c"], activeIds: ["a"] });
    expect(view.announcer.textContent).toContain("a dropped");
    view.unbind();
  });

  it("reorders by pointer and leaves no drag styles or flags behind", async () => {
    const view = mountList();
    const [a] = view.rows;
    pointer(a!, "pointerdown", 20, 20);
    pointer(document, "pointermove", 20, 30);
    expect(view.root.getAttribute("data-state")).toBe("dragging");
    pointer(document, "pointermove", 20, 80);
    await frame();
    expect(a!.style.getPropertyValue("--bevelo-drag-y")).toBe("60px");
    expect(a!.getAttribute("style")).toContain("translate: var(--bevelo-drag-x");
    pointer(document, "pointerup", 20, 80);
    expect(view.onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(view.onSortCommit).toHaveBeenCalledWith({ ids: ["b", "a", "c"], activeIds: ["a"] });
    await new Promise((resolve) => setTimeout(resolve, 600));
    await frame();
    expect(view.root.getAttribute("data-state")).toBe("idle");
    for (const row of view.rows) {
      expect(row.style.getPropertyValue("--bevelo-drag-y")).toBe("");
      expect(row.hasAttribute("data-drag-hidden")).toBe(false);
      expect(row.hasAttribute("data-dragging")).toBe(false);
    }
    view.unbind();
  });

  it("moves the roving tab stop with the arrows while idle", () => {
    const view = mountList();
    const [a, b] = view.rows;
    expect(a!.getAttribute("tabindex")).toBe("0");
    a!.focus();
    key(a!, "ArrowDown");
    expect(document.activeElement).toBe(b);
    expect(b!.getAttribute("tabindex")).toBe("0");
    view.unbind();
  });

  it("uses row labels in announcements", () => {
    const view = mountList(["a", "b"], { itemLabel: (id: string) => (id === "a" ? "Alpha row" : id) });
    const [a] = view.rows;
    key(a!, " ");
    expect(view.announcer.textContent).toContain("Picked up Alpha row");
    view.instance.api.cancel();
    view.unbind();
  });

  it("does not lift a row listed in disabledIds", () => {
    const view = mountList(["a", "b"], { disabledIds: ["a"] });
    const [a, b] = view.rows;
    expect(a!.getAttribute("aria-disabled")).toBe("true");
    expect(a!.getAttribute("data-disabled")).toBe("");
    expect(b!.hasAttribute("aria-disabled")).toBe(false);
    expect(b!.hasAttribute("data-disabled")).toBe(false);
    key(a!, " ");
    expect(view.root.getAttribute("data-state")).toBe("idle");
    key(b!, " ");
    expect(view.root.getAttribute("data-state")).toBe("dragging");
    view.instance.api.cancel();
    view.unbind();
  });

  it("keeps every row disabled when the root is disabled", () => {
    const view = mountList(["a", "b"], { disabled: true, disabledIds: [] });
    const [a, b] = view.rows;
    key(a!, " ");
    expect(view.root.getAttribute("data-state")).toBe("idle");
    key(b!, " ");
    expect(view.root.getAttribute("data-state")).toBe("idle");
    view.unbind();
  });

  it("honors the host hysteresis before leaving the prior slot", async () => {
    // Rows are 40 px and a is grabbed at its centre: the leading edge passes b's midpoint at a
    // pointer of 40, and the hysteresis of 30 holds the swap off until the margin clears it.
    const view = mountList(["a", "b", "c"], { hysteresis: 30 });
    const [a] = view.rows;
    pointer(a!, "pointerdown", 20, 20);
    pointer(document, "pointermove", 20, 30);
    pointer(document, "pointermove", 20, 60);
    await frame();
    expect(view.instance.get().order).toEqual(["a", "b", "c"]);
    pointer(document, "pointermove", 20, 75);
    await frame();
    expect(view.instance.get().order).toEqual(["b", "a", "c"]);
    pointer(document, "pointermove", 20, 115);
    await frame();
    expect(view.instance.get().order).toEqual(["b", "c", "a"]);
    pointer(document, "pointerup", 20, 115);
    view.unbind();
  });

  it("uses the host preview strategy", () => {
    const preview = vi.fn(inPlacePreview);
    const view = mountList(["a", "b"], { preview });
    const [a] = view.rows;
    pointer(a!, "pointerdown", 20, 20);
    pointer(document, "pointermove", 20, 30);
    expect(view.root.getAttribute("data-state")).toBe("dragging");
    expect(preview).toHaveBeenCalledOnce();
    view.instance.api.cancel();
    pointer(document, "pointerup", 20, 30);
    view.unbind();
  });

  it("starts a pointer drag only from the handle when handleOnly is set", () => {
    const view = mountList(["a", "b"], { handleOnly: true });
    const [a] = view.rows;
    const grip = document.createElement("span");
    grip.setAttribute("data-part", "handle");
    a!.append(grip);
    pointer(a!, "pointerdown", 20, 20);
    pointer(document, "pointermove", 20, 40);
    expect(view.root.getAttribute("data-state")).toBe("idle");
    pointer(document, "pointerup", 20, 40);
    pointer(grip, "pointerdown", 20, 20);
    pointer(document, "pointermove", 20, 40);
    expect(view.root.getAttribute("data-state")).toBe("dragging");
    view.instance.api.cancel();
    expect(view.root.getAttribute("data-state")).not.toBe("dragging");
    view.unbind();
  });
});

describe("sortable engine tree zones", () => {
  it("projects a pointer drop through tree rules instead of list placement", async () => {
    const ids = ["alpha", "alpha-child", "beta", "gamma"];
    const depths: Record<string, number> = { alpha: 0, "alpha-child": 1, beta: 0, gamma: 0 };
    const root = document.createElement("div");
    root.getBoundingClientRect = () => box(0, 0, 200, 100);
    for (const [index, id] of ids.entries()) {
      const row = document.createElement("div");
      row.setAttribute("data-id", id);
      row.textContent = id;
      row.getBoundingClientRect = () => box(0, index * 20, 200, 20);
      root.append(row);
    }
    document.body.append(root);
    const drops: DropResult<"move">[] = [];
    const settings = {
      disabled: false,
      handleOnly: false,
      preview: inPlacePreview,
      commitTimeoutMs: 500,
      board: false,
      plugins: [treeZones(outline)],
    } as const;
    const engine = createSortableEngine({
      root,
      zones: () => [{
        id: "tree",
        el: root,
        items: ids,
        axis: "y",
        tree: {
          indent: 24,
          depthOf: (id) => depths[id] ?? 0,
          canNest: (parentId) => parentId === null || parentId === "alpha",
        },
      }],
      rows: (zone) => [...zone.querySelectorAll<HTMLElement>("[data-id]")],
      settings: () => settings,
      announcer: () => undefined,
      change: () => undefined,
      drop: (result) => drops.push(result),
    });

    const gamma = root.querySelector<HTMLElement>('[data-id="gamma"]')!;
    pointer(gamma, "pointerdown", 10, 70);
    pointer(document, "pointermove", 10, 76);
    pointer(document, "pointermove", 34, 39);
    await frame();
    pointer(document, "pointerup", 34, 39);

    expect(drops).toHaveLength(1);
    expect(drops[0]?.to).toEqual({ parentId: "alpha", before: null });
    expect(drops[0]?.depth).toBe(1);
    engine.dispose();
  });
});

function mountBoard(options: Record<string, unknown> = {}) {
  const board = [{ id: "left", items: ["a", "b"] }, { id: "right", items: ["c"] }];
  const onBoardChange = vi.fn();
  const instance = sortableBoardStrictPrimitive({ defaultContainers: board, label: "Board", id: "board", onBoardChange, ...options });
  const root = document.createElement("div");
  const announcer = document.createElement("div");
  announcer.setAttribute("data-part", "announcer");
  root.append(announcer);
  const render = (): void => {
    for (const column of root.querySelectorAll("[data-container-id]")) column.remove();
    instance.api.value().forEach((column, columnIndex) => {
      const container = document.createElement("div");
      container.setAttribute("data-container-id", column.id);
      container.getBoundingClientRect = () => box(columnIndex * 250, 0, 200, 300);
      column.items.forEach((id, index) => {
        const row = document.createElement("div");
        row.setAttribute("data-id", id);
        row.textContent = id;
        row.getBoundingClientRect = () => box(columnIndex * 250, index * 50, 160, 40);
        container.append(row);
      });
      root.append(container);
    });
  };
  const repaint = (): void => {
    paint(root, instance, "root");
    for (const column of instance.api.value()) {
      const container = root.querySelector<HTMLElement>(`[data-container-id="${column.id}"]`);
      if (container === null) continue;
      paint(container, instance, "container", { scope: column.id });
      column.items.forEach((id, index) => {
        const row = container.querySelector<HTMLElement>(`[data-id="${id}"]`);
        if (row !== null) paint(row, instance, "item", { scope: column.id, index });
      });
    }
  };
  render();
  repaint();
  document.body.append(root);
  let shown = instance.api.value();
  instance.subscribe(() => {
    if (instance.api.value() !== shown) {
      shown = instance.api.value();
      render();
    }
    repaint();
  });
  const unbind = bindSortableBoard(root, instance);
  const row = (id: string): HTMLElement => root.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
  return { instance, root, row, announcer, onBoardChange, unbind };
}

describe("sortable board on createDnd", () => {
  it("keeps a repeated card part bound to its stable identity across containers", () => {
    const instance = sortableBoardStrictPrimitive({
      defaultContainers: [{ id: "left", items: ["a", "b"] }, { id: "right", items: ["c"] }],
      label: "Board",
      id: "board",
    });
    expect(instance.part("item", { scope: "left", id: "b" })?.attrs["data-id"]).toBe("b");
    expect(instance.part("item", { scope: "left", id: "b" })?.state["index"]).toBe(1);

    let notifications = 0;
    const unsubscribe = instance.subscribePart("item", () => {
      notifications += 1;
    }, { scope: "right", id: "b" });
    instance.update({ containers: [{ id: "left", items: ["a"] }, { id: "right", items: ["c", "b"] }] });
    expect(notifications).toBe(1);
    expect(instance.part("item", { scope: "right", id: "b" })?.attrs["data-id"]).toBe("b");
    expect(instance.part("item", { scope: "right", id: "b" })?.state["index"]).toBe(1);
    unsubscribe();
    instance.dispose();
  });

  it("moves a card to the next container from the keyboard and adopts the drop when uncontrolled", () => {
    const view = mountBoard();
    key(view.row("b"), "Enter");
    key(view.row("b"), "ArrowRight");
    expect(view.instance.get().overContainerId).toBe("right");
    expect(view.root.querySelector('[data-container-id="right"]')?.getAttribute("data-drop-target")).toBe("");
    key(view.row("b"), "Enter");
    const next = [
      { id: "left", items: ["a"] },
      { id: "right", items: ["c", "b"] },
    ];
    expect(view.onBoardChange).toHaveBeenCalledWith(next);
    expect(view.instance.api.value()).toEqual(next);
    view.unbind();
  });

  it("grows the lane a card from elsewhere hovers and restores it when the drag ends", async () => {
    const view = mountBoard();
    const right = (): HTMLElement => view.root.querySelector<HTMLElement>('[data-container-id="right"]')!;
    expect(right().style.paddingBottom).toBe("");
    pointer(view.row("a"), "pointerdown", 20, 20);
    pointer(document, "pointermove", 20, 30);
    pointer(document, "pointermove", 300, 100);
    await frame();
    expect(right().style.paddingBottom).toBe("40px");
    pointer(document, "pointerup", 300, 100);
    await frame();
    expect(right().style.paddingBottom).toBe("");
    view.unbind();
  });

  it("puts a card released outside every lane back, or in the nearest lane when asked", async () => {
    for (const [dropOutside, right] of [[undefined, ["c"]], ["cancel", ["c"]], ["nearest", ["c", "a"]]] as const) {
      const view = mountBoard(dropOutside === undefined ? {} : { dropOutside });
      pointer(view.row("a"), "pointerdown", 20, 20);
      pointer(document, "pointermove", 20, 30);
      pointer(document, "pointermove", 900, 280);
      await frame();
      pointer(document, "pointerup", 900, 280);
      await frame();
      expect(view.instance.api.value().find((lane) => lane.id === "right")?.items).toEqual(right);
      view.unbind();
      view.root.remove();
    }
  });

  it("shows a lifted copy, hides the card, and cleans both up when disposed mid-drag", async () => {
    const view = mountBoard();
    pointer(view.row("a"), "pointerdown", 20, 20);
    pointer(document, "pointermove", 60, 20);
    expect(view.instance.get().phase).toBe("dragging");
    const copy = document.querySelector<HTMLElement>("[data-drag-preview]");
    expect(copy).not.toBeNull();
    expect(copy?.style.translate).toContain("--bevelo-drag-x");
    expect(view.row("a").getAttribute("style")).toContain("visibility: hidden");
    view.unbind();
    expect(view.instance.get().phase).toBe("idle");
    expect(document.querySelectorAll("[data-drag-preview]")).toHaveLength(0);
    pointer(document, "pointerup", 60, 20);

    const again = bindSortableBoard(view.root, view.instance);
    key(view.row("a"), " ");
    expect(view.instance.get().phase).toBe("dragging");
    key(view.row("a"), "Escape");
    await frame();
    expect(view.instance.get().phase).toBe("idle");
    again();
  });

  it("reads vertical containers as one focus sequence", () => {
    const instance = sortableBoardStrictPrimitive({
      containers: [{ id: "shown", items: ["a", "b"] }, { id: "hidden", items: ["c"] }],
      containerFlow: "vertical",
      label: "Groups",
      id: "groups",
    });
    expect(instance.api.keyDown({ key: "ArrowDown", id: "b" }).focusItem).toBe("c");
    expect(instance.api.keyDown({ key: "ArrowUp", id: "c" }).focusItem).toBe("b");
    expect(instance.api.keyDown({ key: "Home", id: "c" }).focusItem).toBe("a");
    expect(instance.api.keyDown({ key: "End", id: "a" }).focusItem).toBe("c");
    instance.dispose();
  });

  it("continues a vertical container keyboard drag past a container edge", () => {
    const view = mountBoard({ containerFlow: "vertical" });
    key(view.row("b"), " ");
    key(view.row("b"), "ArrowDown");
    expect(view.instance.get().overContainerId).toBe("right");
    key(view.row("b"), "Escape");
    view.unbind();
  });

  it("uses card labels in board announcements", () => {
    const view = mountBoard({ itemLabel: (id: string) => (id === "a" ? "Alpha card" : id) });
    key(view.row("a"), " ");
    expect(view.announcer.textContent).toContain("Picked up Alpha card");
    key(view.row("a"), "Escape");
    view.unbind();
  });

  it("does not lift a card listed in disabledIds", () => {
    const view = mountBoard({ disabledIds: ["a"] });
    expect(view.row("a").getAttribute("aria-disabled")).toBe("true");
    expect(view.row("a").getAttribute("data-disabled")).toBe("");
    expect(view.row("b").hasAttribute("aria-disabled")).toBe(false);
    expect(view.row("b").hasAttribute("data-disabled")).toBe(false);
    key(view.row("a"), " ");
    expect(view.instance.get().phase).toBe("idle");
    key(view.row("b"), " ");
    expect(view.instance.get().phase).toBe("dragging");
    key(view.row("b"), "Escape");
    view.unbind();
  });

  it("collapses the selection to an unselected card it lifts", () => {
    const onSelectionChange = vi.fn();
    const view = mountBoard({ multiSelect: true, selectedIds: ["b", "c"], onSelectionChange });
    key(view.row("a"), " ");
    expect(onSelectionChange).toHaveBeenCalledWith(["a"]);
    expect(view.instance.get().draggingIds).toEqual(["a"]);
    key(view.row("a"), "Escape");
    view.unbind();
  });

  it("carries the selection when the lifted card is in it", () => {
    const view = mountBoard({ multiSelect: true, selectedIds: ["a", "b"] });
    key(view.row("a"), " ");
    expect(view.instance.get().draggingIds).toEqual(["a", "b"]);
    key(view.row("a"), "ArrowRight");
    key(view.row("a"), "Enter");
    expect(view.onBoardChange).toHaveBeenCalledWith([
      { id: "left", items: [] },
      { id: "right", items: ["a", "b", "c"] },
    ]);
    view.unbind();
  });
});
