import { afterEach, describe, expect, it } from "vite-plus/test";
import type { CellAddress, CellBounds, CellRange } from "../src/foundation/cells";
import { createCellFill } from "../src/cell-fill";
import type { CellFillAreaCommit, CellFillAreaPreview, CellFillCommit } from "../src/cell-fill";

afterEach(() => {
  document.body.innerHTML = "";
});

function grid(rows = 6, columns = 4, handleAt: CellAddress = { row: 2, column: 2 }): { scope: HTMLElement; handle: HTMLElement } {
  const scope = document.createElement("div");
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const element = document.createElement("div");
      element.setAttribute("data-row", String(row));
      element.setAttribute("data-col", String(column));
      scope.append(element);
    }
  }
  const handle = document.createElement("button");
  handle.setAttribute("data-cell-fill-handle", "");
  cell(scope, handleAt.row, handleAt.column).append(handle);
  document.body.append(scope);
  return { scope, handle };
}

function cell(scope: Element, row: number, column: number): Element {
  const found = scope.querySelector(`[data-row="${row}"][data-col="${column}"]`);
  if (found === null) throw new Error(`missing cell ${row}:${column}`);
  return found;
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

/** Moves the pointer over one logical cell, or over nothing when `at` is undefined. */
function hover(scope: Element, at: CellAddress | undefined, init: PointerEventInit = {}): void {
  document.elementFromPoint = () => (at === undefined ? null : cell(scope, at.row, at.column));
  pointer(document, "pointermove", { clientX: 10, clientY: 10, ...init });
}

function dblclick(target: Element): void {
  target.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
}

function key(name: string, altKey: boolean, type = "keydown"): void {
  document.dispatchEvent(new KeyboardEvent(type, { key: name, altKey, bubbles: true, cancelable: true }));
}

interface Recorder {
  readonly commits: CellFillAreaCommit[];
  readonly previews: (CellFillAreaPreview | undefined)[];
  readonly extended: CellBounds[];
}

function recorder(): Recorder {
  return { commits: [], previews: [], extended: [] };
}

function areaFill(
  record: Recorder,
  options: {
    area?: CellRange | undefined;
    rows?: number;
    columns?: number;
    withExtend?: boolean;
  } = {},
) {
  return createCellFill({
    rows: () => options.rows ?? 6,
    columns: () => options.columns ?? 4,
    area: () => options.area ?? { anchor: { row: 1, column: 1 }, end: { row: 2, column: 2 } },
    change: (preview) => record.previews.push(preview),
    commit: (fill) => record.commits.push(fill),
    ...(options.withExtend === false ? {} : { extend: (bounds: CellBounds) => record.extended.push(bounds) }),
  });
}

describe("createCellFill with an area", () => {
  // Rule 1: the source is the whole normalised rectangle.
  it("takes the whole normalised rectangle as the source and fills down its width", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record, { area: { anchor: { row: 2, column: 2 }, end: { row: 1, column: 1 } } });
    fill.bind(scope);

    pointer(handle, "pointerdown", { clientX: 10, clientY: 10 });
    hover(scope, { row: 4, column: 2 });
    pointer(document, "pointerup", { clientX: 10, clientY: 10 });

    expect(record.commits).toEqual([
      {
        source: { row: 2, column: 2 },
        target: { row: 4, column: 2 },
        range: { anchor: { row: 1, column: 1 }, end: { row: 4, column: 2 } },
        sourceBounds: { top: 1, bottom: 2, left: 1, right: 2 },
        fillBounds: { top: 3, bottom: 4, left: 1, right: 2 },
        direction: "down",
        altKey: false,
      },
    ]);
    fill.dispose();
  });

  // Rule 2: one direction per gesture, decided by the larger outside distance.
  it.each([
    ["down", { anchor: { row: 1, column: 1 }, end: { row: 2, column: 2 } }, { row: 4, column: 2 }, { top: 3, bottom: 4, left: 1, right: 2 }],
    ["up", { anchor: { row: 2, column: 1 }, end: { row: 3, column: 2 } }, { row: 0, column: 1 }, { top: 0, bottom: 1, left: 1, right: 2 }],
    ["right", { anchor: { row: 1, column: 1 }, end: { row: 2, column: 2 } }, { row: 1, column: 3 }, { top: 1, bottom: 2, left: 3, right: 3 }],
    ["left", { anchor: { row: 1, column: 2 }, end: { row: 2, column: 3 } }, { row: 2, column: 0 }, { top: 1, bottom: 2, left: 0, right: 1 }],
  ] as const)("fills %s with whole rows or columns", (direction, area, hit, fillBounds) => {
    const { scope, handle } = grid(6, 4, area.end);
    const record = recorder();
    const fill = areaFill(record, { area });
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, hit);
    pointer(document, "pointerup");

    expect(record.commits).toHaveLength(1);
    expect(record.commits[0]?.direction).toBe(direction);
    expect(record.commits[0]?.fillBounds).toEqual(fillBounds);
    fill.dispose();
  });

  it("uses the larger outside distance when the pointer is outside on both axes", () => {
    const { scope, handle } = grid(6, 5);
    const record = recorder();
    const fill = areaFill(record, { columns: 5 });
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, { row: 4, column: 3 });
    expect(record.previews.at(-1)?.direction).toBe("down");
    hover(scope, { row: 3, column: 4 });
    expect(record.previews.at(-1)?.direction).toBe("right");
    fill.dispose();
  });

  it("keeps the current axis on a tie, vertical at first", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, { row: 3, column: 3 });
    expect(record.previews.at(-1)?.direction).toBe("down");
    expect(record.previews.at(-1)?.fillBounds).toEqual({ top: 3, bottom: 3, left: 1, right: 2 });

    hover(scope, { row: 1, column: 3 });
    expect(record.previews.at(-1)?.direction).toBe("right");

    hover(scope, { row: 3, column: 3 });
    expect(record.previews.at(-1)?.direction).toBe("right");
    expect(record.previews.at(-1)?.fillBounds).toEqual({ top: 1, bottom: 2, left: 3, right: 3 });
    fill.dispose();
  });

  it("means no fill while the pointer is inside the source", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, { row: 4, column: 2 });
    hover(scope, { row: 2, column: 1 });
    expect(record.previews.at(-1)?.fillBounds).toBeUndefined();
    expect(record.previews.at(-1)?.direction).toBeUndefined();
    pointer(document, "pointerup");
    expect(record.commits).toEqual([]);
    fill.dispose();
  });

  it("keeps the nearest row when the pointer leaves the grid, and clamps a hit past the logical rows", () => {
    const { scope, handle } = grid(6, 4);
    const record = recorder();
    const fill = areaFill(record, { rows: 4 });
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, { row: 5, column: 2 });
    expect(record.previews.at(-1)?.fillBounds).toEqual({ top: 3, bottom: 3, left: 1, right: 2 });
    hover(scope, undefined, { clientY: 900 });
    expect(record.previews.at(-1)?.fillBounds).toEqual({ top: 3, bottom: 3, left: 1, right: 2 });
    pointer(document, "pointerup", { clientY: 900 });
    expect(record.commits[0]?.target).toEqual({ row: 3, column: 2 });
    fill.dispose();
  });

  // Rule 3: shrinking reduces the target and never clears anything.
  it("shrinks the target back towards the source and commits only the cells still reached", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, { row: 5, column: 2 });
    expect(record.previews.at(-1)?.fillBounds).toEqual({ top: 3, bottom: 5, left: 1, right: 2 });
    hover(scope, { row: 3, column: 2 });
    expect(record.previews.at(-1)?.fillBounds).toEqual({ top: 3, bottom: 3, left: 1, right: 2 });
    pointer(document, "pointerup");

    expect(record.commits).toHaveLength(1);
    expect(record.commits[0]?.fillBounds).toEqual({ top: 3, bottom: 3, left: 1, right: 2 });
    expect(record.commits[0]?.target).toEqual({ row: 3, column: 2 });
    fill.dispose();
  });

  it("commits nothing when the target shrinks back inside the source", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, { row: 4, column: 2 });
    hover(scope, { row: 1, column: 1 });
    pointer(document, "pointerup");
    expect(record.commits).toEqual([]);
    fill.dispose();
  });

  // Rule 4: the commit and the preview carry the same facts, and Alt updates in place.
  it("publishes the source, the new cells, the direction and Alt with the preview", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, { row: 4, column: 2 });
    expect(record.previews.at(-1)).toEqual({
      range: { anchor: { row: 1, column: 1 }, end: { row: 4, column: 2 } },
      sourceBounds: { top: 1, bottom: 2, left: 1, right: 2 },
      fillBounds: { top: 3, bottom: 4, left: 1, right: 2 },
      direction: "down",
      altKey: false,
    });
    fill.dispose();
  });

  it("updates the preview when Alt is pressed and released without moving the pointer", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, { row: 4, column: 2 });
    const beforeAlt = record.previews.length;

    key("Alt", true);
    expect(record.previews.length).toBe(beforeAlt + 1);
    expect(record.previews.at(-1)).toMatchObject({ altKey: true, direction: "down" });
    expect(record.previews.at(-1)?.range).toEqual({ anchor: { row: 1, column: 1 }, end: { row: 4, column: 2 } });

    key("Alt", false, "keyup");
    expect(record.previews.at(-1)).toMatchObject({ altKey: false, direction: "down" });

    key("Alt", true);
    pointer(document, "pointerup", { altKey: true });
    expect(record.commits[0]?.altKey).toBe(true);
    fill.dispose();
  });

  it("reports Alt held at release", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, { row: 4, column: 2 }, { altKey: true });
    pointer(document, "pointerup", { altKey: true });
    expect(record.commits[0]).toMatchObject({ altKey: true, direction: "down" });
    fill.dispose();
  });

  // Rule 5: Escape, cancel and a press without movement commit nothing.
  it("commits nothing on Escape and clears the preview", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, { row: 4, column: 2 });
    key("Escape", false);
    expect(fill.range()).toBeUndefined();
    expect(record.previews.at(-1)).toBeUndefined();
    pointer(document, "pointerup");
    expect(record.commits).toEqual([]);
    fill.dispose();
  });

  it("commits nothing on pointer cancel", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, { row: 4, column: 2 });
    pointer(document, "pointercancel");
    expect(fill.range()).toBeUndefined();
    expect(record.commits).toEqual([]);
    fill.dispose();
  });

  it("commits nothing for a press without movement", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    pointer(document, "pointerup");
    expect(record.commits).toEqual([]);
    fill.dispose();
  });

  // Rule 6: a double click extends once with the source and starts no fill.
  it("calls extend once with the source rectangle on a double click and starts no fill", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    pointer(document, "pointerup");
    dblclick(handle);
    expect(record.extended).toEqual([{ top: 1, bottom: 2, left: 1, right: 2 }]);
    expect(fill.range()).toBeUndefined();
    expect(record.commits).toEqual([]);
    fill.dispose();
  });

  it("does not extend on a plain press, and a double click mid-gesture is ignored", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    dblclick(handle);
    expect(record.extended).toEqual([]);
    expect(fill.range()).toBeDefined();
    pointer(document, "pointerup");
    fill.dispose();
  });

  it("keeps a double click an ordinary press when no extend is given", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record, { withExtend: false });
    fill.bind(scope);

    dblclick(handle);
    expect(record.extended).toEqual([]);
    expect(fill.range()).toBeUndefined();
    pointer(handle, "pointerdown");
    expect(fill.range()).toBeDefined();
    fill.dispose();
  });

  it("ignores a double click whose presses did not start on the handle", () => {
    const { scope } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(cell(scope, 1, 1), "pointerdown");
    pointer(document, "pointerup");
    dblclick(cell(scope, 1, 1));
    expect(record.extended).toEqual([]);
    fill.dispose();
  });

  it("ignores a double click outside the handle", () => {
    const { scope } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    dblclick(cell(scope, 1, 1));
    expect(record.extended).toEqual([]);
    fill.dispose();
  });

  // Virtualised rows: the source row may leave the DOM during the drag.
  it("keeps the source and the drag when the source rows leave the DOM mid-drag", () => {
    const { scope, handle } = grid();
    const record = recorder();
    const fill = areaFill(record);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, { row: 3, column: 2 });
    for (const row of [1, 2]) {
      for (const element of scope.querySelectorAll(`[data-row="${row}"]`)) element.remove();
    }
    hover(scope, { row: 5, column: 1 });
    pointer(document, "pointerup");

    expect(record.commits).toHaveLength(1);
    expect(record.commits[0]).toMatchObject({
      sourceBounds: { top: 1, bottom: 2, left: 1, right: 2 },
      fillBounds: { top: 3, bottom: 5, left: 1, right: 2 },
      direction: "down",
      source: { row: 1, column: 1 },
    });
    fill.dispose();
  });

  it("rejects an area that is not inside the grid", () => {
    const { scope, handle } = grid(6, 4);
    const record = recorder();
    const fill = areaFill(record, { area: { anchor: { row: 1, column: 1 }, end: { row: 9, column: 2 } } });
    fill.bind(scope);

    pointer(handle, "pointerdown");
    expect(fill.range()).toBeUndefined();
    fill.dispose();
  });
});

describe("createCellFill without an area is unchanged by the area options", () => {
  it("extends a one-cell source with the single-cell commit shape", () => {
    const { scope, handle } = grid();
    const extended: CellBounds[] = [];
    const commits: CellFillCommit[] = [];
    const fill = createCellFill({
      rows: () => 6,
      columns: () => 4,
      source: () => ({ row: 2, column: 2 }),
      commit: (value) => commits.push(value),
      extend: (bounds) => extended.push(bounds),
    });
    fill.bind(scope);

    pointer(handle, "pointerdown");
    pointer(document, "pointerup");
    dblclick(handle);
    expect(extended).toEqual([{ top: 2, bottom: 2, left: 2, right: 2 }]);
    expect(fill.range()).toBeUndefined();
    expect(commits).toEqual([]);
    fill.dispose();
  });

  it("keeps the single-cell commit fields when the source is one cell", () => {
    const { scope, handle } = grid();
    const commits: CellFillCommit[] = [];
    const fill = createCellFill({
      rows: () => 6,
      columns: () => 4,
      source: () => ({ row: 2, column: 2 }),
      commit: (value) => commits.push(value),
    });
    fill.bind(scope);

    pointer(handle, "pointerdown");
    hover(scope, { row: 4, column: 2 });
    pointer(document, "pointerup");
    expect(commits).toEqual([
      {
        source: { row: 2, column: 2 },
        target: { row: 4, column: 2 },
        range: { anchor: { row: 2, column: 2 }, end: { row: 4, column: 2 } },
      },
    ]);
    fill.dispose();
  });
});
