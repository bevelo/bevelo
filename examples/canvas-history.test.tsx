// The example boards' undo history: one step per synchronous block of writes.

import { describe, expect, it } from "vite-plus/test";
import { memoryDocument } from "@bevelo/canvas";
import type { MemoryElement } from "@bevelo/canvas";
import { attachHistory } from "./experiments/canvas/support/history";

const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve));
const box = (x: number, y: number) => ({ x, y, width: 10, height: 10 });

describe("canvas history", () => {
  it("undoes and redoes a block of writes as one step", async () => {
    const document = memoryDocument<MemoryElement>({ elements: [{ id: "a", order: "1", bounds: box(0, 0) }] });
    const history = attachHistory(document);
    document.set("a", "x", 5);
    document.set("a", "y", 7);
    await flush();
    document.set("a", "x", 9);
    await flush();
    expect(history.undo()).toBe(true);
    expect(document.get("a")?.bounds).toEqual(box(5, 7));
    expect(history.undo()).toBe(true);
    expect(document.get("a")?.bounds).toEqual(box(0, 0));
    expect(history.undo()).toBe(false);
    expect(history.redo()).toBe(true);
    expect(document.get("a")?.bounds).toEqual(box(5, 7));
  });

  it("undoes an insert and a delete, restoring the same element", async () => {
    const document = memoryDocument<MemoryElement>({ elements: [{ id: "a", order: "1", bounds: box(0, 0), colour: "red" }] });
    const history = attachHistory(document);
    document.insert({ id: "b", order: "2", bounds: box(20, 0) });
    await flush();
    document.delete("a");
    await flush();
    history.undo();
    expect(document.get("a")).toEqual({ id: "a", order: "1", bounds: box(0, 0), colour: "red" });
    history.undo();
    expect(document.has("b")).toBe(false);
    history.redo();
    history.redo();
    expect(document.has("a")).toBe(false);
    expect(document.has("b")).toBe(true);
  });

  it("a new write after an undo drops the redo stack", async () => {
    const document = memoryDocument<MemoryElement>({ elements: [{ id: "a", order: "1", bounds: box(0, 0) }] });
    const history = attachHistory(document);
    document.set("a", "x", 5);
    await flush();
    history.undo();
    document.set("a", "y", 3);
    await flush();
    expect(history.canRedo()).toBe(false);
  });
});
