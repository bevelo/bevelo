import { disposeDocumentRuntime, frameLoopOf } from "@bevelo/runtime";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { CellAddress, CellRange } from "../src/foundation/cells";
import { createCellFill } from "../src/cell-fill";
import type { CellFillCommit } from "../src/cell-fill";

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

function grid(rows = 5, columns = 3): { scope: HTMLElement; handle: HTMLElement } {
  const scope = document.createElement("div");
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const cell = document.createElement("div");
      cell.setAttribute("data-row", String(row));
      cell.setAttribute("data-col", String(column));
      scope.append(cell);
    }
  }
  const handle = document.createElement("button");
  handle.setAttribute("data-cell-fill-handle", "");
  cell(scope, 1, 1).append(handle);
  document.body.append(scope);
  return { scope, handle };
}

function cell(scope: Element, row: number, column: number): Element {
  return scope.querySelector(`[data-row="${row}"][data-col="${column}"]`) as Element;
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

function behavior(input: {
  source?: CellAddress;
  rows?: number;
  columns?: number;
  enabled?: boolean;
  commits?: CellFillCommit[];
  changes?: (CellRange | undefined)[];
  frame?: ReturnType<typeof frameLoopOf>;
}) {
  return createCellFill({
    rows: () => input.rows ?? 5,
    columns: () => input.columns ?? 3,
    source: () => input.source ?? { row: 1, column: 1 },
    enabled: () => input.enabled ?? true,
    ...(input.frame === undefined ? {} : { frame: input.frame }),
    change: (range) => input.changes?.push(range),
    commit: (fill) => input.commits?.push(fill),
  });
}

describe("createCellFill", () => {
  it("previews a same-column drag and commits once on release", () => {
    const { scope, handle } = grid();
    const commits: CellFillCommit[] = [];
    const changes: (CellRange | undefined)[] = [];
    const fill = behavior({ commits, changes });
    fill.bind(scope);

    pointer(handle, "pointerdown", { clientX: 10, clientY: 10 });
    expect(fill.range()).toEqual({ anchor: { row: 1, column: 1 }, end: { row: 1, column: 1 } });

    document.elementFromPoint = () => cell(scope, 2, 2);
    pointer(document, "pointermove", { clientX: 20, clientY: 20 });
    expect(fill.range()).toEqual({ anchor: { row: 1, column: 1 }, end: { row: 1, column: 1 } });

    document.elementFromPoint = () => cell(scope, 3, 1);
    pointer(document, "pointermove", { clientX: 30, clientY: 30 });
    expect(fill.range()).toEqual({ anchor: { row: 1, column: 1 }, end: { row: 3, column: 1 } });

    pointer(document, "pointerup", { clientX: 30, clientY: 30 });
    expect(fill.range()).toBeUndefined();
    expect(commits).toEqual([
      {
        source: { row: 1, column: 1 },
        target: { row: 3, column: 1 },
        range: { anchor: { row: 1, column: 1 }, end: { row: 3, column: 1 } },
      },
    ]);
    expect(changes.at(-1)).toBeUndefined();
    fill.dispose();
  });

  it("commits an upward target without normalizing away drag direction", () => {
    const { scope, handle } = grid();
    const commits: CellFillCommit[] = [];
    const fill = behavior({ commits, source: { row: 3, column: 1 } });
    cell(scope, 3, 1).append(handle);
    fill.bind(scope);

    pointer(handle, "pointerdown");
    document.elementFromPoint = () => cell(scope, 0, 1);
    pointer(document, "pointermove", { clientX: 10, clientY: 10 });
    pointer(document, "pointerup", { clientX: 10, clientY: 10 });
    expect(commits[0]?.target).toEqual({ row: 0, column: 1 });
    expect(commits[0]?.range).toEqual({ anchor: { row: 3, column: 1 }, end: { row: 0, column: 1 } });
    fill.dispose();
  });

  it("uses the last valid target when the release hit leaves the grid", () => {
    const { scope, handle } = grid();
    const commits: CellFillCommit[] = [];
    const fill = behavior({ commits });
    fill.bind(scope);

    pointer(handle, "pointerdown");
    document.elementFromPoint = () => cell(scope, 4, 1);
    pointer(document, "pointermove", { clientX: 10, clientY: 10 });
    document.elementFromPoint = () => null;
    pointer(document, "pointerup", { clientX: 500, clientY: 500 });
    expect(commits[0]?.target).toEqual({ row: 4, column: 1 });
    fill.dispose();
  });

  it("clamps hits to current logical grid dimensions", () => {
    const { scope, handle } = grid(6, 3);
    const commits: CellFillCommit[] = [];
    const fill = behavior({ commits, rows: 3 });
    fill.bind(scope);

    pointer(handle, "pointerdown");
    document.elementFromPoint = () => cell(scope, 5, 1);
    pointer(document, "pointermove", { clientX: 10, clientY: 10 });
    expect(fill.range()?.end).toEqual({ row: 1, column: 1 });
    document.elementFromPoint = () => cell(scope, 2, 1);
    pointer(document, "pointerup", { clientX: 10, clientY: 10 });
    expect(commits[0]?.target).toEqual({ row: 2, column: 1 });
    fill.dispose();
  });

  it("does not commit a collapsed, disabled, cancelled, or Escape-cancelled gesture", () => {
    const { scope, handle } = grid();
    const commits: CellFillCommit[] = [];
    const fill = behavior({ commits });
    fill.bind(scope);

    pointer(handle, "pointerdown");
    pointer(document, "pointerup");
    expect(commits).toEqual([]);

    const disabled = behavior({ commits, enabled: false });
    disabled.bind(scope);
    pointer(handle, "pointerdown");
    expect(disabled.range()).toBeUndefined();
    disabled.dispose();

    pointer(handle, "pointerdown");
    document.elementFromPoint = () => cell(scope, 3, 1);
    pointer(document, "pointermove", { clientX: 10, clientY: 10 });
    pointer(document, "pointercancel");
    expect(fill.range()).toBeUndefined();
    expect(commits).toEqual([]);

    pointer(handle, "pointerdown");
    document.elementFromPoint = () => cell(scope, 3, 1);
    pointer(document, "pointermove", { clientX: 10, clientY: 10 });
    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    document.dispatchEvent(escape);
    expect(fill.range()).toBeUndefined();
    expect(escape.defaultPrevented).toBe(true);
    expect(commits).toEqual([]);
    fill.dispose();
  });

  it("resamples the hit under a stationary pointer when the frame advances", () => {
    disposeDocumentRuntime(document);
    vi.useFakeTimers();
    const { scope, handle } = grid();
    const frame = frameLoopOf(document);
    const fill = behavior({ commits: [], frame });
    fill.bind(scope);

    pointer(handle, "pointerdown", { clientX: 10, clientY: 10 });
    document.elementFromPoint = () => cell(scope, 2, 1);
    pointer(document, "pointermove", { clientX: 10, clientY: 10 });
    expect(fill.range()?.end).toEqual({ row: 2, column: 1 });
    vi.advanceTimersByTime(16);

    document.elementFromPoint = () => cell(scope, 4, 1);
    frameLoopOf(document).request();
    vi.advanceTimersByTime(16);
    expect(fill.range()?.end).toEqual({ row: 4, column: 1 });

    pointer(document, "pointerup", { clientX: 10, clientY: 10 });
    disposeDocumentRuntime(document);
    fill.dispose();
  });

  it("keeps an inactive nested grid from falling through to an outer grid", () => {
    const outer = grid();
    const inner = grid();
    const innerHost = document.createElement("div");
    innerHost.append(inner.scope);
    outer.scope.append(innerHost);
    const outerCommits: CellFillCommit[] = [];
    const innerCommits: CellFillCommit[] = [];
    let innerActive: CellAddress | undefined;
    const outerFill = behavior({ commits: outerCommits });
    const innerFill = createCellFill({
      rows: () => 5,
      columns: () => 3,
      source: () => innerActive,
      commit: (fill) => innerCommits.push(fill),
    });
    outerFill.bind(outer.scope);
    innerFill.bind(inner.scope);

    pointer(inner.handle, "pointerdown");
    expect(outerFill.range()).toBeUndefined();
    expect(innerFill.range()).toBeUndefined();

    innerActive = { row: 1, column: 1 };
    pointer(inner.handle, "pointerdown");
    expect(innerFill.range()).toEqual({ anchor: { row: 1, column: 1 }, end: { row: 1, column: 1 } });
    expect(outerFill.range()).toBeUndefined();
    pointer(document, "pointerup");
    expect(innerCommits).toHaveLength(0);
    expect(outerCommits).toHaveLength(0);
    outerFill.dispose();
    innerFill.dispose();
  });

  it("ignores non-handle presses and removes listeners on cleanup", () => {
    const { scope, handle } = grid();
    const commits: CellFillCommit[] = [];
    const fill = behavior({ commits });
    const release = fill.bind(scope);

    pointer(cell(scope, 1, 1), "pointerdown");
    expect(fill.range()).toBeUndefined();

    release();
    pointer(handle, "pointerdown");
    expect(fill.range()).toBeUndefined();
    expect(commits).toEqual([]);

    fill.bind(scope);
    pointer(handle, "pointerdown");
    expect(fill.range()).toEqual({ anchor: { row: 1, column: 1 }, end: { row: 1, column: 1 } });
    fill.dispose();
  });
});
