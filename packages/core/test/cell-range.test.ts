import { disposeDocumentRuntime, frameLoopOf } from "@bevelo/runtime";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createCellRange } from "../src/interactions";

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

function grid(rows = 3, cols = 3): HTMLElement {
  const scope = document.createElement("div");
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const cell = document.createElement("div");
      cell.setAttribute("data-row", String(r));
      cell.setAttribute("data-col", String(c));
      scope.append(cell);
    }
  }
  document.body.append(scope);
  return scope;
}

function cell(scope: Element, row: number, col: number): Element {
  return scope.querySelector(`[data-row="${row}"][data-col="${col}"]`) as Element;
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

describe("createCellRange", () => {
  it("drags from anchor to the cell under the pointer", () => {
    const scope = grid();
    const changes: unknown[] = [];
    const range = createCellRange({ change: (r) => changes.push(r) });
    range.bind(scope);

    pointer(cell(scope, 0, 0), "pointerdown");
    expect(range.range()).toEqual({
      anchor: { row: 0, column: 0 },
      end: { row: 0, column: 0 },
    });
    expect(range.anchor()).toEqual({ row: 0, column: 0 });
    expect(scope.getAttribute("data-cell-range")).toBe("0:0-0:0");

    // jsdom has no layout: stub elementFromPoint to name the hovered cell.
    vi.stubGlobal("elementFromPoint", undefined);
    document.elementFromPoint = () => cell(scope, 2, 1);
    pointer(document, "pointermove", { clientX: 30, clientY: 30 });
    expect(range.range()).toEqual({
      anchor: { row: 0, column: 0 },
      end: { row: 2, column: 1 },
    });
    expect(scope.getAttribute("data-cell-range")).toBe("0:0-2:1");

    document.elementFromPoint = () => cell(scope, 1, 2);
    pointer(document, "pointerup", { clientX: 40, clientY: 40 });
    expect(range.range()).toEqual({
      anchor: { row: 0, column: 0 },
      end: { row: 1, column: 2 },
    });
    // Gesture state cleared; the selection persists.
    expect(range.anchor()).toBeUndefined();
    expect(changes.length).toBeGreaterThan(0);
    range.dispose();
  });

  it("shift+press extends from the existing anchor instead of restarting", () => {
    const scope = grid();
    const range = createCellRange();
    range.bind(scope);

    pointer(cell(scope, 0, 0), "pointerdown");
    document.elementFromPoint = () => cell(scope, 1, 1);
    pointer(document, "pointerup", { clientX: 5, clientY: 5 });

    pointer(cell(scope, 2, 2), "pointerdown", { shiftKey: true });
    expect(range.range()).toEqual({
      anchor: { row: 0, column: 0 },
      end: { row: 2, column: 2 },
    });
    pointer(document, "pointerup");
    range.dispose();
  });

  it("ignores presses outside cells and inside a foreign grid", () => {
    const scope = grid();
    const outside = document.createElement("div");
    document.body.append(outside);
    const other = grid();
    other.setAttribute("data-other", "");
    const range = createCellRange();
    range.bind(scope);

    pointer(outside, "pointerdown");
    expect(range.range()).toBeUndefined();

    // A cell in a different grid is not this scope's cell.
    const foreign = other.querySelector("[data-row='0'][data-col='0']") as Element;
    pointer(foreign, "pointerdown");
    expect(range.range()).toBeUndefined();
    range.dispose();
  });

  it("does not start a selection gesture inside an ignored control", () => {
    const scope = grid();
    const handle = document.createElement("button");
    handle.setAttribute("data-cell-fill-handle", "");
    cell(scope, 0, 0).append(handle);
    const range = createCellRange();
    range.bind(scope, { ignore: "[data-cell-fill-handle]" });

    pointer(handle, "pointerdown");
    expect(range.range()).toBeUndefined();
    range.dispose();
  });

  it("can bind the same scope again after cleanup", () => {
    const scope = grid();
    const range = createCellRange();
    const release = range.bind(scope);
    release();
    range.bind(scope);

    pointer(cell(scope, 0, 0), "pointerdown");
    expect(range.range()).toEqual({ anchor: { row: 0, column: 0 }, end: { row: 0, column: 0 } });
    range.dispose();
  });

  it("binds a document and writes the marker to its document element", () => {
    const scope = grid();
    const range = createCellRange();
    const release = range.bind(document);

    pointer(cell(scope, 0, 0), "pointerdown");
    expect(document.documentElement.getAttribute("data-cell-range")).toBe("0:0-0:0");
    pointer(document, "pointerup");

    range.clear();
    expect(document.documentElement.hasAttribute("data-cell-range")).toBe(false);
    release();
    range.dispose();
  });

  it("resamples the cell under a stationary pointer when the frame advances", () => {
    disposeDocumentRuntime(document);
    vi.useFakeTimers();
    const scope = grid();
    const frame = frameLoopOf(document);
    const range = createCellRange({ frame });
    range.bind(scope);

    pointer(cell(scope, 0, 0), "pointerdown", { clientX: 10, clientY: 10 });
    document.elementFromPoint = () => cell(scope, 1, 1);
    pointer(document, "pointermove", { clientX: 10, clientY: 10 });
    expect(range.range()?.end).toEqual({ row: 1, column: 1 });
    vi.advanceTimersByTime(16);

    document.elementFromPoint = () => cell(scope, 2, 2);
    frameLoopOf(document).request();
    vi.advanceTimersByTime(16);
    expect(range.range()?.end).toEqual({ row: 2, column: 2 });

    pointer(document, "pointerup", { clientX: 10, clientY: 10 });
    disposeDocumentRuntime(document);
    vi.useRealTimers();
    range.dispose();
  });

  it("replaces the resting selection programmatically with a program cause", () => {
    const scope = grid();
    const changes: [unknown, string][] = [];
    const range = createCellRange({ change: (next, cause) => changes.push([next, cause]) });
    range.bind(scope);

    pointer(cell(scope, 0, 0), "pointerdown");
    pointer(document, "pointerup");
    expect(changes.at(-1)?.[1]).toBe("gesture");

    const next = {
      anchor: { row: 1, column: 1 },
      end: { row: 2, column: 2 },
    };
    range.select(next);
    expect(range.range()).toEqual(next);
    expect(range.anchor()).toBeUndefined();
    expect(scope.getAttribute("data-cell-range")).toBe("1:1-2:2");
    expect(changes.at(-1)).toEqual([next, "program"]);

    range.clear();
    expect(range.range()).toBeUndefined();
    expect(range.anchor()).toBeUndefined();
    expect(scope.hasAttribute("data-cell-range")).toBe(false);
    expect(changes.at(-1)).toEqual([undefined, "program"]);
    range.dispose();
  });

  it("clear() drops the selection and the marker", () => {
    const scope = grid();
    const changes: unknown[] = [];
    const range = createCellRange({ change: (r) => changes.push(r) });
    range.bind(scope);

    pointer(cell(scope, 0, 0), "pointerdown");
    pointer(document, "pointerup");
    expect(scope.getAttribute("data-cell-range")).toBe("0:0-0:0");

    range.clear();
    expect(range.range()).toBeUndefined();
    expect(scope.getAttribute("data-cell-range")).toBeNull();
    expect(changes.at(-1)).toBeUndefined();
    range.dispose();
  });

  it("refuses disabled presses and pointercancel keeps the last range", () => {
    const scope = grid();
    let disabled = true;
    const range = createCellRange({ disabled: () => disabled });
    range.bind(scope);
    pointer(cell(scope, 0, 0), "pointerdown");
    expect(range.range()).toBeUndefined();

    disabled = false;
    pointer(cell(scope, 1, 1), "pointerdown");
    document.elementFromPoint = () => cell(scope, 2, 2);
    pointer(document, "pointermove", { clientX: 9, clientY: 9 });
    pointer(document, "pointercancel");
    expect(range.range()).toEqual({
      anchor: { row: 1, column: 1 },
      end: { row: 2, column: 2 },
    });
    expect(range.anchor()).toBeUndefined();
    range.dispose();
  });
});
