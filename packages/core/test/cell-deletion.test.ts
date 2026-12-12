import { describe, expect, it, vi } from "vite-plus/test";
import type { CellAddress, CellRange } from "../src/foundation/cells";
import { createCellDeletion } from "../src/cell-deletion";
import type { CellDeletionCommit } from "../src/cell-deletion";

function event(target: EventTarget | null, init: Partial<KeyboardEventInit> & { key: string }) {
  return {
    target,
    key: init.key,
    metaKey: init.metaKey === true,
    ctrlKey: init.ctrlKey === true,
    altKey: init.altKey === true,
    defaultPrevented: false,
    preventDefault: vi.fn(),
  };
}

function inputTarget(): HTMLInputElement {
  document.body.innerHTML = "";
  const input = document.createElement("input");
  document.body.append(input);
  return input;
}

function behavior(input: {
  readonly active?: CellAddress | undefined;
  readonly range?: CellRange | undefined;
  readonly commits: CellDeletionCommit[];
  readonly rows?: number;
  readonly columns?: number;
  readonly enabled?: boolean;
  readonly eligible?: (row: number, column: number) => boolean;
}) {
  return createCellDeletion({
    rows: () => input.rows ?? 5,
    columns: () => input.columns ?? 4,
    active: () => input.active,
    range: () => input.range,
    ...(input.eligible === undefined ? {} : { eligible: input.eligible }),
    ...(input.enabled === undefined ? {} : { enabled: () => input.enabled === true }),
    commit: (deletion) => input.commits.push(deletion),
  });
}

describe("createCellDeletion", () => {
  it("commits the active cell when there is no selection range", () => {
    const commits: CellDeletionCommit[] = [];
    const deletion = behavior({ active: { row: 2, column: 1 }, commits });
    const key = event(document.body, { key: "Delete" });

    expect(deletion.deleteEvent(key)).toBe(true);
    expect(key.preventDefault).toHaveBeenCalledTimes(1);
    expect(commits).toEqual([
      {
        bounds: { top: 2, bottom: 2, left: 1, right: 1 },
        cells: [{ row: 2, column: 1 }],
      },
    ]);
  });

  it("commits a normalized range in row-major order with ineligible cells omitted", () => {
    const commits: CellDeletionCommit[] = [];
    const deletion = behavior({
      active: { row: 0, column: 0 },
      range: { anchor: { row: 2, column: 2 }, end: { row: 1, column: 0 } },
      eligible: (row, column) => !(row === 2 && column === 0),
      commits,
    });
    const key = event(document.body, { key: "Backspace" });

    expect(deletion.deleteEvent(key)).toBe(true);
    expect(commits).toEqual([
      {
        bounds: { top: 1, bottom: 2, left: 0, right: 2 },
        cells: [
          { row: 1, column: 0 },
          { row: 1, column: 1 },
          { row: 1, column: 2 },
          { row: 2, column: 1 },
          { row: 2, column: 2 },
        ],
      },
    ]);
  });

  it("clamps the target rectangle to the logical grid", () => {
    const commits: CellDeletionCommit[] = [];
    const deletion = behavior({
      active: { row: 0, column: 0 },
      range: { anchor: { row: 3, column: 2 }, end: { row: 9, column: 9 } },
      rows: 5,
      columns: 4,
      commits,
    });

    expect(deletion.deleteEvent(event(document.body, { key: "Delete" }))).toBe(true);
    expect(commits[0]?.bounds).toEqual({ top: 3, bottom: 4, left: 2, right: 3 });
    expect(commits[0]?.cells).toEqual([
      { row: 3, column: 2 },
      { row: 3, column: 3 },
      { row: 4, column: 2 },
      { row: 4, column: 3 },
    ]);
  });

  it("refuses modified, prevented, disabled and text-entry deletion keys", () => {
    const commits: CellDeletionCommit[] = [];
    const deletion = behavior({ active: { row: 0, column: 0 }, enabled: false, commits });

    for (const key of [
      event(document.body, { key: "Delete", metaKey: true }),
      event(document.body, { key: "Delete", ctrlKey: true }),
      event(document.body, { key: "Delete", altKey: true }),
      event(inputTarget(), { key: "Delete" }),
      event(document.body, { key: "Delete" }),
    ]) {
      expect(deletion.deleteEvent(key)).toBe(false);
      expect(key.preventDefault).not.toHaveBeenCalled();
    }
    expect(commits).toEqual([]);

    const prevented = event(document.body, { key: "Delete" });
    prevented.defaultPrevented = true;
    const enabled = behavior({ active: { row: 0, column: 0 }, commits });
    expect(enabled.deleteEvent(prevented)).toBe(false);
    expect(commits).toEqual([]);
  });

  it("does not commit without a target or when every target is ineligible", () => {
    const commits: CellDeletionCommit[] = [];
    expect(behavior({ commits }).deleteEvent(event(document.body, { key: "Delete" }))).toBe(false);
    expect(
      behavior({
        active: { row: 0, column: 0 },
        eligible: () => false,
        commits,
      }).deleteEvent(event(document.body, { key: "Delete" })),
    ).toBe(false);
    expect(commits).toEqual([]);
  });

  it("binds scoped key listeners, cleans them up, and can bind again", () => {
    document.body.innerHTML = "";
    const scope = document.createElement("div");
    const cell = document.createElement("div");
    scope.append(cell);
    document.body.append(scope);
    const commits: CellDeletionCommit[] = [];
    const deletion = behavior({ active: { row: 0, column: 0 }, commits });
    const release = deletion.bind(scope);

    cell.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }));
    expect(commits).toHaveLength(1);

    release();
    cell.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }));
    expect(commits).toHaveLength(1);

    deletion.bind(scope);
    cell.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }));
    expect(commits).toHaveLength(2);
    deletion.dispose();
  });

  it("lets text-entry deletion keys propagate to editor owners", () => {
    document.body.innerHTML = "";
    const scope = document.createElement("div");
    const input = document.createElement("input");
    scope.append(input);
    document.body.append(scope);
    const commits: CellDeletionCommit[] = [];
    const deletion = behavior({ active: { row: 0, column: 0 }, commits });
    deletion.bind(scope);
    let seen = 0;
    document.addEventListener("keydown", (event) => {
      if (event.key === "Backspace") seen += 1;
    }, { once: true });

    const key = new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true });
    input.dispatchEvent(key);

    expect(key.cancelBubble).toBe(false);
    expect(seen).toBe(1);
    expect(commits).toEqual([]);
    deletion.dispose();
  });

  it("keeps deletion keys inside a bound nested grid before an outer grid", () => {
    document.body.innerHTML = "";
    const outer = document.createElement("div");
    const inner = document.createElement("div");
    const cell = document.createElement("div");
    inner.append(cell);
    outer.append(inner);
    document.body.append(outer);
    const outerCommits: CellDeletionCommit[] = [];
    const innerCommits: CellDeletionCommit[] = [];
    const outerDeletion = behavior({ active: { row: 0, column: 0 }, commits: outerCommits });
    const innerDeletion = behavior({ active: undefined, commits: innerCommits });
    outerDeletion.bind(outer);
    innerDeletion.bind(inner);

    cell.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }));
    expect(innerCommits).toEqual([]);
    expect(outerCommits).toEqual([]);
    innerDeletion.dispose();
    outerDeletion.dispose();
  });
});
