/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { sortableBoardStrictPrimitive } from "../src/primitives/sortable-board-strict";
import { bindSortableBoard } from "../src/bindings/sortable-board";

function pointer(target: Element, type: string, x: number, y: number): PointerEvent {
  const event = new Event(type, { bubbles: true, cancelable: true }) as PointerEvent;
  for (const [key, value] of Object.entries({ pointerId: 1, clientX: x, clientY: y, button: 0, isPrimary: true, pointerType: "mouse" })) {
    Object.defineProperty(event, key, { value });
  }
  target.dispatchEvent(event);
  return event;
}

/** A board rendered by hand from the primitive's parts, the way any host would. */
function mount(board = [{ id: "left", items: ["a", "b"] }, { id: "right", items: [] as string[] }]) {
  const instance = sortableBoardStrictPrimitive({ defaultContainers: board });
  const root = document.createElement("div");
  const paint = (): void => {
    for (const [name, value] of Object.entries(instance.part("root")?.attrs ?? {})) {
      if (value !== undefined) root.setAttribute(name, String(value));
    }
  };
  paint();
  for (const column of board) {
    const container = document.createElement("div");
    container.setAttribute("data-container-id", column.id);
    column.items.forEach((id) => {
      const row = document.createElement("div");
      row.setAttribute("data-id", id);
      row.tabIndex = 0;
      container.append(row);
    });
    root.append(container);
  }
  document.body.append(root);
  return { instance, root, row: (id: string) => root.querySelector<HTMLElement>(`[data-id="${id}"]`)! };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("bindSortableBoard", () => {
  it("cancels a drag and removes the copy when disposed mid-drag, and binds again cleanly", () => {
    const { instance, root, row } = mount();
    const dispose = bindSortableBoard(root, instance, () => ({}));
    pointer(row("a"), "pointerdown", 10, 10);
    pointer(row("a"), "pointermove", 60, 10);
    expect(instance.get().phase).toBe("dragging");
    expect(document.querySelectorAll("[data-drag-overlay]")).toHaveLength(1);
    dispose();
    dispose();
    expect(instance.get().phase).toBe("idle");
    expect(document.querySelectorAll("[data-drag-overlay]")).toHaveLength(0);
    pointer(document.body, "pointerup", 60, 10);

    pointer(row("b"), "pointerdown", 10, 50);
    expect(instance.get().activeId).toBeUndefined();

    const again = bindSortableBoard(root, instance, () => ({}));
    pointer(row("b"), "pointerdown", 10, 50);
    expect(instance.get().activeId).toBe("b");
    pointer(row("b"), "pointerup", 10, 50);
    expect(instance.get().phase).toBe("idle");
    again();
  });

  it("lets a host veto a press with preventDefault", () => {
    const { instance, root, row } = mount();
    const dispose = bindSortableBoard(root, instance, () => ({}));
    row("a").addEventListener("pointerdown", (event) => event.preventDefault());
    pointer(row("a"), "pointerdown", 10, 10);
    expect(instance.get().activeId).toBeUndefined();
    dispose();
  });

  it("leaves a nested board's rows to the nested board", () => {
    const outer = mount();
    const inner = mount([{ id: "inner", items: ["x"] }]);
    outer.row("a").append(inner.root);
    const stopOuter = bindSortableBoard(outer.root, outer.instance, () => ({}));
    const stopInner = bindSortableBoard(inner.root, inner.instance, () => ({}));
    pointer(inner.row("x"), "pointerdown", 10, 10);
    expect(inner.instance.get().activeId).toBe("x");
    expect(outer.instance.get().activeId).toBeUndefined();
    pointer(inner.row("x"), "pointerup", 10, 10);
    stopInner();
    stopOuter();
  });

  it("follows the platform's reduced-motion answer unless the host gives its own", () => {
    const matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    vi.stubGlobal("matchMedia", matchMedia);
    const { instance, root } = mount();
    const dispose = bindSortableBoard(root, instance, () => ({}));
    expect(instance.options().reducedMotion).toBe(true);
    dispose();
    const host = mount();
    host.instance.update({ reducedMotion: false });
    const stop = bindSortableBoard(host.root, host.instance, () => ({ reducedMotion: false }));
    expect(host.instance.options().reducedMotion).toBe(false);
    stop();
    vi.unstubAllGlobals();
  });
});
