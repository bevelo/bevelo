import { createManualFrameLoop } from "@bevelo/runtime";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { bindCellSelection } from "../src/cell-selection";

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

function grid(rows = 3, columns = 3): HTMLElement {
  const scope = document.createElement("div");
  scope.tabIndex = 0;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const cell = document.createElement("div");
      cell.setAttribute("data-row", String(row));
      cell.setAttribute("data-col", String(column));
      scope.append(cell);
    }
  }
  document.body.append(scope);
  return scope;
}

function cell(scope: Element, row: number, column: number): HTMLElement {
  return scope.querySelector(`[data-row="${row}"][data-col="${column}"]`) as HTMLElement;
}

function key(target: Element, keyName: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function pointer(target: Element | Document, type: string, init: PointerEventInit = {}): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
    button: 0,
    clientX: 0,
    clientY: 0,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

describe("bindCellSelection", () => {
  it("owns the initial tab stop and selection attributes", () => {
    const scope = grid();
    const binding = bindCellSelection(scope, { rows: () => 3, columns: () => 3 });

    expect(cell(scope, 0, 0).tabIndex).toBe(0);
    expect(cell(scope, 1, 1).tabIndex).toBe(-1);
    expect(cell(scope, 0, 0).getAttribute("aria-selected")).toBe("false");
    expect(cell(scope, 0, 0).hasAttribute("data-active-cell")).toBe(false);
    binding.dispose();
  });

  it("uses the first enabled cell as the fallback tab stop", () => {
    const scope = grid();
    const binding = bindCellSelection(scope, {
      rows: () => 3,
      columns: () => 3,
      isDisabled: (row, column) => row === 0 && column < 2,
    });

    expect(cell(scope, 0, 0).tabIndex).toBe(-1);
    expect(cell(scope, 0, 1).tabIndex).toBe(-1);
    expect(cell(scope, 0, 2).tabIndex).toBe(0);
    binding.dispose();
  });

  it("activates a pressed cell and writes active range and aria facts", () => {
    const scope = grid();
    const changes: unknown[] = [];
    const binding = bindCellSelection(scope, {
      rows: () => 3,
      columns: () => 3,
      change: (state) => changes.push(state),
    });

    pointer(cell(scope, 1, 1), "pointerdown");
    pointer(document, "pointerup");

    expect(binding.pointerAnchor()).toBeUndefined();
    expect(binding.active()).toEqual({ row: 1, column: 1 });
    expect(cell(scope, 1, 1).tabIndex).toBe(0);
    expect(cell(scope, 1, 1).hasAttribute("data-active-cell")).toBe(true);
    expect(cell(scope, 1, 1).hasAttribute("data-in-range")).toBe(true);
    expect(cell(scope, 1, 1).getAttribute("aria-selected")).toBe("true");
    expect(cell(scope, 1, 2).getAttribute("aria-selected")).toBe("false");
    expect(changes.at(-1)).toEqual({
      active: { row: 1, column: 1 },
      range: { anchor: { row: 1, column: 1 }, end: { row: 1, column: 1 } },
    });
    binding.dispose();
  });

  it("does not activate or refocus selection from ignored controls", () => {
    const scope = grid();
    const control = document.createElement("button");
    control.setAttribute("data-row-drag-handle", "");
    cell(scope, 1, 1).append(control);
    const binding = bindCellSelection(scope, {
      rows: () => 3,
      columns: () => 3,
      ignore: "[data-row-drag-handle]",
    });

    control.focus();
    expect(binding.active()).toBeUndefined();

    binding.activate(0, 0, { focus: true });
    control.focus();
    pointer(control, "pointerup");

    expect(document.activeElement).toBe(control);
    expect(binding.active()).toEqual({ row: 0, column: 0 });
    binding.dispose();
  });

  it("moves selection by keyboard and keeps the pointer rectangle synchronized", () => {
    const scope = grid(5, 4);
    const binding = bindCellSelection(scope, { rows: () => 5, columns: () => 4 });
    binding.activate(1, 1, { focus: true });

    const event = key(cell(scope, 1, 1), "ArrowDown", { shiftKey: true });

    expect(event.defaultPrevented).toBe(true);
    expect(binding.active()).toEqual({ row: 2, column: 1 });
    expect(binding.range()).toEqual({
      anchor: { row: 1, column: 1 },
      end: { row: 2, column: 1 },
    });
    expect(cell(scope, 2, 1).tabIndex).toBe(0);
    expect(cell(scope, 1, 1).getAttribute("aria-selected")).toBe("true");
    expect(cell(scope, 2, 1).getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(cell(scope, 2, 1));
    binding.dispose();
  });

  it("lets the host consume type-specific keys before movement", () => {
    const scope = grid();
    const seen: (string | undefined)[] = [];
    const binding = bindCellSelection(scope, {
      rows: () => 3,
      columns: () => 3,
      beforeKeydown(event, active) {
        seen.push(event.key + ":" + (active === undefined ? "none" : String(active.row)));
        return event.key === "Enter";
      },
    });
    binding.activate(1, 1, { focus: true });

    const event = key(cell(scope, 1, 1), "Enter");

    expect(event.defaultPrevented).toBe(false);
    expect(binding.active()).toEqual({ row: 1, column: 1 });
    expect(seen).toEqual(["Enter:1"]);
    binding.dispose();
  });

  it("focuses the host-selected inner target for activation, movement, and pointer restoration", () => {
    const scope = grid();
    const buttons: HTMLButtonElement[] = [];
    for (const element of scope.querySelectorAll<HTMLElement>("[data-row][data-col]")) {
      const button = document.createElement("button");
      button.type = "button";
      element.append(button);
      buttons.push(button);
    }
    const binding = bindCellSelection(scope, {
      rows: () => 3,
      columns: () => 3,
      focusTarget: (_cell, element) => element.querySelector("button"),
    });

    binding.activate(0, 0, { focus: true });
    expect(document.activeElement).toBe(buttons[0]);

    key(buttons[0]!, "ArrowDown");
    expect(document.activeElement).toBe(buttons[3]);

    const outside = document.createElement("button");
    document.body.append(outside);
    outside.focus();
    pointer(cell(scope, 1, 0), "pointerup");
    expect(document.activeElement).toBe(buttons[3]);
    binding.dispose();
  });

  it("reveals and retries focus for a virtual cell", () => {
    const scope = grid(1, 2);
    const frame = createManualFrameLoop();
    const revealed: string[] = [];
    const binding = bindCellSelection(scope, {
      rows: () => 10,
      columns: () => 2,
      frame,
      reveal(cellToReveal) {
        revealed.push(String(cellToReveal.row) + ":" + String(cellToReveal.column));
        const mounted = document.createElement("div");
        mounted.setAttribute("data-row", String(cellToReveal.row));
        mounted.setAttribute("data-col", String(cellToReveal.column));
        scope.append(mounted);
      },
    });

    binding.activate(8, 1, { focus: true });
    expect(revealed).toEqual(["8:1"]);
    expect(document.activeElement).toBe(scope);

    frame.advance(16);

    expect(document.activeElement).toBe(cell(scope, 8, 1));
    binding.dispose();
    frame.dispose();
  });

  it("programmatic selection rewrites mounted cells and the pointer marker", () => {
    const scope = grid();
    const binding = bindCellSelection(scope, { rows: () => 3, columns: () => 3 });

    binding.select({ anchor: { row: 0, column: 1 }, end: { row: 2, column: 2 } }, { row: 2, column: 1 });

    expect(binding.range()).toEqual({ anchor: { row: 0, column: 1 }, end: { row: 2, column: 2 } });
    expect(binding.active()).toEqual({ row: 2, column: 1 });
    expect(cell(scope, 2, 1).hasAttribute("data-active-cell")).toBe(true);
    expect(cell(scope, 2, 1).tabIndex).toBe(0);
    expect(cell(scope, 0, 1).getAttribute("aria-selected")).toBe("true");
    expect(cell(scope, 2, 2).getAttribute("aria-selected")).toBe("true");
    expect(cell(scope, 0, 0).getAttribute("aria-selected")).toBe("false");
    binding.dispose();
  });

  it("stops owning keyboard input after disposal", () => {
    const scope = grid();
    const binding = bindCellSelection(scope, { rows: () => 3, columns: () => 3 });
    binding.activate(1, 1, { focus: true });
    binding.dispose();

    const event = key(cell(scope, 1, 1), "ArrowDown");

    expect(event.defaultPrevented).toBe(false);
    expect(binding.active()).toEqual({ row: 1, column: 1 });
  });
});
