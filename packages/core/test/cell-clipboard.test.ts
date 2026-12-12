import { describe, expect, it, vi } from "vite-plus/test";
import type { CellAddress, CellRange } from "../src/foundation/cells";
import { createCellClipboard, sanitizeCellClipboardText } from "../src/cell-clipboard";
import type { CellClipboardData } from "../src/cell-clipboard";

const MIME = "application/x-bevelo-cells";

function data(initial: Record<string, string> = {}): CellClipboardData & { store: Map<string, string> } {
  const store = new Map(Object.entries(initial));
  return {
    store,
    setData(format, value) {
      store.set(format, value);
    },
    getData(format) {
      return store.get(format) ?? "";
    },
  };
}

function event(target: EventTarget | null, clipboardData: CellClipboardData) {
  return {
    target,
    clipboardData,
    preventDefault: vi.fn(),
  };
}

function inputTarget(): HTMLInputElement {
  document.body.innerHTML = "";
  const input = document.createElement("input");
  document.body.append(input);
  return input;
}

describe("sanitizeCellClipboardText", () => {
  it("flattens public cells and prefixes formula-like leading text", () => {
    expect(sanitizeCellClipboardText("  =SUM(A1:A2)\nnext\tcell")).toBe("'  =SUM(A1:A2) next cell");
    expect(sanitizeCellClipboardText("+1")).toBe("'+1");
    expect(sanitizeCellClipboardText("plain\ntext")).toBe("plain text");
  });
});

describe("createCellClipboard", () => {
  it("copies the logical range row-major with exact internal and sanitized public payloads", () => {
    const active: CellAddress = { row: 0, column: 0 };
    const range: CellRange = { anchor: { row: 0, column: 0 }, end: { row: 1, column: 1 } };
    const clipboard = createCellClipboard({
      rows: () => 10,
      columns: () => 3,
      active: () => active,
      range: () => range,
      read: (row, column) => (row === 1 && column === 0 ? "=x\nnext" : `r${row}c${column}`),
    });
    const clipboardData = data();
    const copy = event(document.body, clipboardData);

    expect(clipboard.copyEvent(copy)).toBe(true);
    expect(copy.preventDefault).toHaveBeenCalledTimes(1);
    expect(clipboardData.store.get("text/plain")).toBe("r0c0\tr0c1\n'=x next\tr1c1");
    const internal = clipboardData.store.get(MIME) ?? "";
    expect(JSON.parse(internal)).toEqual({
      version: 1,
      cells: [
        ["r0c0", "r0c1"],
        ["=x\nnext", "r1c1"],
      ],
    });
  });

  it("falls back to the active cell when there is no range and ignores text entry", () => {
    let active: CellAddress | undefined = { row: 2, column: 1 };
    const clipboard = createCellClipboard({
      rows: () => 4,
      columns: () => 4,
      active: () => active,
      range: () => undefined,
      read: (row, column) => `${row}:${column}`,
    });
    const clipboardData = data();
    expect(clipboard.copyEvent(event(document.body, clipboardData))).toBe(true);
    expect(clipboardData.store.get("text/plain")).toBe("2:1");

    const ignored = data();
    expect(clipboard.copyEvent(event(inputTarget(), ignored))).toBe(false);
    expect(ignored.store.size).toBe(0);

    active = undefined;
    expect(clipboard.copyEvent(event(document.body, data()))).toBe(false);
  });

  it("pastes external TSV from the active cell, clamps to grid bounds, and selects the target", () => {
    const writes: string[] = [];
    const selections: CellRange[] = [];
    const clipboard = createCellClipboard({
      rows: () => 3,
      columns: () => 3,
      active: () => ({ row: 1, column: 1 }),
      range: () => undefined,
      read: () => "",
      write: (row, column, text) => writes.push(`${row}:${column}=${text}`),
      select: (range) => selections.push(range),
    });
    const paste = event(
      document.body,
      data({ "text/plain": "a\tb\toutside-c\nleft\tbottom\toutside\noutside-row" }),
    );

    expect(clipboard.pasteEvent(paste)).toBe(true);
    expect(paste.preventDefault).toHaveBeenCalledTimes(1);
    expect(writes).toEqual(["1:1=a", "1:2=b", "2:1=left", "2:2=bottom"]);
    expect(selections).toEqual([
      { anchor: { row: 1, column: 1 }, end: { row: 2, column: 2 } },
    ]);
  });

  it("fills the selected rectangle with a single pasted value", () => {
    const writes: string[] = [];
    const selections: CellRange[] = [];
    const clipboard = createCellClipboard({
      rows: () => 4,
      columns: () => 4,
      active: () => ({ row: 0, column: 0 }),
      range: () => ({ anchor: { row: 0, column: 1 }, end: { row: 1, column: 2 } }),
      read: () => "",
      write: (row, column, text) => writes.push(`${row}:${column}=${text}`),
      select: (range) => selections.push(range),
    });

    expect(clipboard.pasteEvent(event(document.body, data({ "text/plain": "same" })))).toBe(true);
    expect(writes).toEqual(["0:1=same", "0:2=same", "1:1=same", "1:2=same"]);
    expect(selections).toEqual([]);
  });

  it("prefers the exact internal matrix and falls back to plain text when it is malformed", () => {
    const writes: string[] = [];
    const clipboard = createCellClipboard({
      rows: () => 3,
      columns: () => 3,
      active: () => ({ row: 0, column: 0 }),
      range: () => undefined,
      read: () => "",
      write: (row, column, text) => writes.push(`${row}:${column}=${text}`),
    });
    const exact = data({
      [MIME]: JSON.stringify({ version: 1, cells: [["=exact\nline", "two"]] }),
      "text/plain": "public",
    });
    expect(clipboard.pasteEvent(event(document.body, exact))).toBe(true);
    expect(writes).toEqual(["0:0==exact\nline", "0:1=two"]);

    writes.length = 0;
    const malformed = data({ [MIME]: "{\"version\":1,\"cells\":[{\"bad\":true}]}", "text/plain": "a\tb" });
    expect(clipboard.pasteEvent(event(document.body, malformed))).toBe(true);
    expect(writes).toEqual(["0:0=a", "0:1=b"]);
  });

  it("refuses paste in readonly mode and inside text entry", () => {
    const write = vi.fn();
    const clipboard = createCellClipboard({
      rows: () => 2,
      columns: () => 2,
      active: () => ({ row: 0, column: 0 }),
      range: () => undefined,
      read: () => "",
      write,
      readOnly: () => true,
    });
    expect(clipboard.pasteEvent(event(document.body, data({ "text/plain": "x" })))).toBe(false);
    expect(write).not.toHaveBeenCalled();

    const editable = createCellClipboard({
      rows: () => 2,
      columns: () => 2,
      active: () => ({ row: 0, column: 0 }),
      range: () => undefined,
      read: () => "",
      write,
    });
    expect(editable.pasteEvent(event(inputTarget(), data({ "text/plain": "x" })))).toBe(false);
    expect(write).not.toHaveBeenCalled();
  });

  it("binds scoped copy and paste listeners and cleans them up", () => {
    document.body.innerHTML = "";
    const scope = document.createElement("div");
    const cell = document.createElement("div");
    scope.append(cell);
    document.body.append(scope);
    const writes: string[] = [];
    const clipboard = createCellClipboard({
      rows: () => 1,
      columns: () => 1,
      active: () => ({ row: 0, column: 0 }),
      range: () => undefined,
      read: () => "copied",
      write: (row, column, text) => writes.push(`${row}:${column}=${text}`),
    });
    const release = clipboard.bind(scope);

    const copyData = data();
    const copy = new Event("copy", { bubbles: true, cancelable: true });
    Object.defineProperty(copy, "clipboardData", { value: copyData });
    cell.dispatchEvent(copy);
    expect(copyData.store.get("text/plain")).toBe("copied");
    expect(copy.defaultPrevented).toBe(true);

    const pasteData = data({ "text/plain": "pasted" });
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: pasteData });
    cell.dispatchEvent(paste);
    expect(writes).toEqual(["0:0=pasted"]);
    expect(paste.defaultPrevented).toBe(true);

    release();
    writes.length = 0;
    cell.dispatchEvent(paste);
    expect(writes).toEqual([]);
    clipboard.dispose();
  });

  it("lets text-entry clipboard events propagate to editor owners", () => {
    document.body.innerHTML = "";
    const scope = document.createElement("div");
    const input = document.createElement("input");
    scope.append(input);
    document.body.append(scope);
    const clipboard = createCellClipboard({
      rows: () => 1,
      columns: () => 1,
      active: () => ({ row: 0, column: 0 }),
      range: () => undefined,
      read: () => "copied",
      write: () => undefined,
    });
    clipboard.bind(scope);
    const seen: string[] = [];
    document.addEventListener("copy", () => seen.push("copy"), { once: true });
    document.addEventListener("paste", () => seen.push("paste"), { once: true });

    for (const type of ["copy", "paste"]) {
      const clipboardEvent = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(clipboardEvent, "clipboardData", { value: data({ "text/plain": "x" }) });
      input.dispatchEvent(clipboardEvent);
      expect(clipboardEvent.cancelBubble).toBe(false);
    }

    expect(seen).toEqual(["copy", "paste"]);
    clipboard.dispose();
  });

  it("keeps clipboard events inside a bound nested grid before an outer grid", () => {
    document.body.innerHTML = "";
    const outer = document.createElement("div");
    const inner = document.createElement("div");
    const cell = document.createElement("div");
    inner.append(cell);
    outer.append(inner);
    document.body.append(outer);
    const writes: string[] = [];
    const make = (label: string) =>
      createCellClipboard({
        rows: () => 1,
        columns: () => 1,
        active: () => ({ row: 0, column: 0 }),
        range: () => undefined,
        read: () => label,
        write: (row, column, text) => writes.push(label + ":" + String(row) + ":" + String(column) + "=" + text),
      });
    const outerClipboard = make("outer");
    const innerClipboard = make("inner");
    outerClipboard.bind(outer);
    innerClipboard.bind(inner);

    const copyData = data();
    const copy = new Event("copy", { bubbles: true, cancelable: true });
    Object.defineProperty(copy, "clipboardData", { value: copyData });
    cell.dispatchEvent(copy);
    expect(copyData.store.get("text/plain")).toBe("inner");

    const pasteData = data({ "text/plain": "pasted" });
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: pasteData });
    cell.dispatchEvent(paste);
    expect(writes).toEqual(["inner:0:0=pasted"]);

    const inactiveInner = createCellClipboard({
      rows: () => 1,
      columns: () => 1,
      active: () => undefined,
      range: () => undefined,
      read: () => "inactive",
    });
    inactiveInner.bind(inner);
    innerClipboard.dispose();
    const blockedCopyData = data();
    const blockedCopy = new Event("copy", { bubbles: true, cancelable: true });
    Object.defineProperty(blockedCopy, "clipboardData", { value: blockedCopyData });
    cell.dispatchEvent(blockedCopy);
    expect(blockedCopyData.store.size).toBe(0);
    inactiveInner.dispose();
    outerClipboard.dispose();
  });
});
