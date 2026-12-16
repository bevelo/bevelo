import { disposeDocumentRuntime, frameLoopOf } from "@bevelo/runtime";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { CellAddress, CellBounds, CellRange } from "../src/foundation/cells";
import { bindCellOperations } from "../src/cell-operations";
import type { CellFillAreaCommit } from "../src/cell-fill";

function grid(rows = 4, columns = 3): HTMLElement {
  const scope = document.createElement("div");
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

function cell(scope: Element, row: number, column: number): Element {
  const found = scope.querySelector(`[data-row="${row}"][data-col="${column}"]`);
  if (found === null) throw new Error("missing cell");
  return found;
}

function pointer(target: Element | Document, type: string, init: PointerEventInit = {}): void {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
    button: 0,
    ...init,
  }));
}

function selectionState(input: {
  active?: CellAddress | undefined;
  range?: CellRange | undefined;
  anchor?: CellAddress | undefined;
  selections?: CellRange[];
}) {
  return {
    active: () => input.active,
    range: () => input.range,
    select: (range: CellRange) => input.selections?.push(range),
    pointerAnchor: () => input.anchor,
  };
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.useRealTimers();
  disposeDocumentRuntime(document);
});

describe("bindCellOperations", () => {
  it("composes clipboard, deletion and fill around the same selection facts", () => {
    const scope = grid();
    const writes: string[] = [];
    const deletions: string[] = [];
    const fills: string[] = [];
    const selections: CellRange[] = [];
    const state = {
      active: { row: 1, column: 1 } as CellAddress | undefined,
      range: undefined as CellRange | undefined,
      anchor: undefined as CellAddress | undefined,
    };
    const operations = bindCellOperations(scope, {
      rows: () => 4,
      columns: () => 3,
      selection: selectionState({ ...state, selections }),
      clipboard: {
        read: (row, column) => `r${row}c${column}`,
        write: (row, column, text) => writes.push(`${row}:${column}=${text}`),
      },
      deletion: {
        commit: ({ cells }) => deletions.push(cells.map((target) => `${target.row}:${target.column}`).join(",")),
      },
      fill: {
        commit: ({ source, target }) => fills.push(`${source.row}:${source.column}>${target.row}:${target.column}`),
      },
    });

    const store = new Map<string, string>();
    const clipboardData = {
      setData: (format: string, value: string) => void store.set(format, value),
      getData: (format: string) => store.get(format) ?? "",
    };
    expect(operations.copyEvent({ target: scope, clipboardData, preventDefault: vi.fn() })).toBe(true);
    expect(store.get("text/plain")).toBe("r1c1");

    const pasteStore = new Map<string, string>([["text/plain", "a\tb"]]);
    const pasteData = {
      setData: (format: string, value: string) => void pasteStore.set(format, value),
      getData: (format: string) => pasteStore.get(format) ?? "",
    };
    expect(operations.pasteEvent({ target: scope, clipboardData: pasteData, preventDefault: vi.fn() })).toBe(true);
    expect(writes).toEqual(["1:1=a", "1:2=b"]);
    expect(selections).toEqual([{ anchor: { row: 1, column: 1 }, end: { row: 1, column: 2 } }]);

    expect(operations.deleteEvent({
      target: scope,
      key: "Delete",
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      defaultPrevented: false,
      preventDefault: vi.fn(),
    })).toBe(true);
    expect(deletions).toEqual(["1:1"]);

    const handle = document.createElement("button");
    handle.setAttribute("data-cell-fill-handle", "");
    cell(scope, 1, 1).append(handle);
    document.elementFromPoint = () => cell(scope, 3, 1);
    pointer(handle, "pointerdown", { clientX: 5, clientY: 5 });
    pointer(document, "pointermove", { clientX: 5, clientY: 80 });
    pointer(document, "pointerup", { clientX: 5, clientY: 80 });
    expect(fills).toEqual(["1:1>3:1"]);
    operations.dispose();
  });

  it("projects and reapplies fill preview attributes without a host render", () => {
    const scope = grid();
    const changes: string[] = [];
    const operations = bindCellOperations(scope, {
      rows: () => 4,
      columns: () => 3,
      selection: selectionState({ active: { row: 1, column: 1 } }),
      fill: {
        change: (range) => changes.push(range === undefined ? "none" : `${range.anchor.row}->${range.end.row}`),
        commit: () => undefined,
      },
    });
    const handle = document.createElement("button");
    handle.setAttribute("data-cell-fill-handle", "");
    cell(scope, 1, 1).append(handle);
    const target = cell(scope, 3, 1);
    document.elementFromPoint = () => target;

    pointer(handle, "pointerdown", { clientX: 5, clientY: 5 });
    pointer(document, "pointermove", { clientX: 5, clientY: 80 });
    for (const row of [1, 2, 3]) {
      expect(cell(scope, row, 1).hasAttribute("data-in-fill-preview")).toBe(true);
    }
    expect(cell(scope, 1, 2).hasAttribute("data-in-fill-preview")).toBe(false);
    expect(changes).toEqual(["1->1", "1->3"]);

    target.remove();
    const remounted = document.createElement("div");
    remounted.setAttribute("data-row", "3");
    remounted.setAttribute("data-col", "1");
    scope.append(remounted);
    operations.sync();
    expect(remounted.hasAttribute("data-in-fill-preview")).toBe(true);

    pointer(document, "pointerup", { clientX: 5, clientY: 80 });
    expect(remounted.hasAttribute("data-in-fill-preview")).toBe(false);
    expect(changes).toEqual(["1->1", "1->3", "none"]);

    document.elementFromPoint = () => remounted;
    pointer(handle, "pointerdown", { clientX: 5, clientY: 5 });
    pointer(document, "pointermove", { clientX: 5, clientY: 80 });
    expect(remounted.hasAttribute("data-in-fill-preview")).toBe(true);
    operations.dispose();
    expect(remounted.hasAttribute("data-in-fill-preview")).toBe(false);
  });

  it("tracks document pointermove only while a primary press is active", () => {
    const scope = grid();
    const frame = frameLoopOf(document);
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const operations = bindCellOperations(scope, {
      rows: () => 4,
      columns: () => 3,
      selection: selectionState({}),
      frame,
      autoscroll: {},
    });
    const count = (calls: unknown[][], type: string): number => calls.filter((call) => call[0] === type).length;

    expect(count(add.mock.calls, "pointermove")).toBe(0);
    pointer(cell(scope, 0, 0), "pointerdown", { button: 2 });
    expect(count(add.mock.calls, "pointermove")).toBe(0);

    pointer(cell(scope, 0, 0), "pointerdown");
    expect(count(add.mock.calls, "pointermove")).toBe(1);
    pointer(document, "pointerup");
    expect(count(remove.mock.calls, "pointermove")).toBe(1);

    pointer(cell(scope, 0, 0), "pointerdown");
    operations.dispose();
    expect(count(remove.mock.calls, "pointermove")).toBe(2);
  });

  it("requests frames for pointer movement only while selection or fill input is active", () => {
    const scope = grid();
    const frame = frameLoopOf(document);
    const request = vi.spyOn(frame, "request");
    let anchor: CellAddress | undefined;
    const activeOperations = bindCellOperations(scope, {
      rows: () => 4,
      columns: () => 3,
      selection: {
        active: () => undefined,
        range: () => undefined,
        pointerAnchor: () => anchor,
      },
      frame,
      autoscroll: {},
    });

    pointer(cell(scope, 0, 0), "pointerdown");
    pointer(document, "pointermove", { clientX: 10, clientY: 10 });
    expect(request).not.toHaveBeenCalled();
    anchor = { row: 0, column: 0 };
    pointer(document, "pointermove", { clientX: 11, clientY: 10 });
    expect(request).toHaveBeenCalledTimes(1);
    activeOperations.dispose();
  });

  it("refuses autoscroll without a frame before binding any capability", () => {
    const scope = grid();
    expect(() => bindCellOperations(scope, {
      rows: () => 4,
      columns: () => 3,
      selection: selectionState({}),
      autoscroll: {},
    })).toThrow("autoscroll requires frame");
  });

  it("refuses a single-cell fill and an area fill at once before binding anything", () => {
    const scope = grid();
    expect(() => bindCellOperations(scope, {
      rows: () => 4,
      columns: () => 3,
      selection: selectionState({ active: { row: 1, column: 1 } }),
      fill: { commit: () => undefined },
      fillArea: { area: () => undefined, commit: () => undefined },
    })).toThrow("pass fill or fillArea, not both");
  });

  it("passes an area fill through the composition, marks the rectangle it leaves and forwards extend", () => {
    const scope = grid(6, 4);
    const handle = document.createElement("button");
    handle.setAttribute("data-cell-fill-handle", "");
    cell(scope, 2, 2).append(handle);
    const commits: CellFillAreaCommit[] = [];
    const extended: CellBounds[] = [];
    const operations = bindCellOperations(scope, {
      rows: () => 6,
      columns: () => 4,
      selection: selectionState({ active: { row: 2, column: 2 } }),
      fillArea: {
        area: () => ({ anchor: { row: 1, column: 1 }, end: { row: 2, column: 2 } }),
        commit: (fill) => commits.push(fill),
        extend: (bounds) => extended.push(bounds),
      },
    });

    pointer(handle, "pointerdown");
    pointer(document, "pointerup");
    handle.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
    expect(extended).toEqual([{ top: 1, bottom: 2, left: 1, right: 2 }]);

    pointer(handle, "pointerdown");
    document.elementFromPoint = () => cell(scope, 4, 2);
    pointer(document, "pointermove", { clientX: 10, clientY: 10 });
    expect(operations.fillRange()).toEqual({ anchor: { row: 1, column: 1 }, end: { row: 4, column: 2 } });
    expect(cell(scope, 3, 1).hasAttribute("data-in-fill-preview")).toBe(true);
    expect(cell(scope, 4, 2).hasAttribute("data-in-fill-preview")).toBe(true);
    expect(cell(scope, 5, 2).hasAttribute("data-in-fill-preview")).toBe(false);

    pointer(document, "pointerup", { clientX: 10, clientY: 10 });
    expect(commits).toEqual([
      expect.objectContaining({
        source: { row: 1, column: 1 },
        target: { row: 4, column: 2 },
        sourceBounds: { top: 1, bottom: 2, left: 1, right: 2 },
        fillBounds: { top: 3, bottom: 4, left: 1, right: 2 },
        direction: "down",
      }),
    ]);
    expect(cell(scope, 3, 1).hasAttribute("data-in-fill-preview")).toBe(false);
    operations.dispose();
  });
});
