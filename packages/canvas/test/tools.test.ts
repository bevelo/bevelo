// The transitional tools: pan (moves only the view), eraser (deletes what it crosses), and text
// (places a box and selects it). Each has its own contract, and each contract is a thing a host
// would otherwise get silently wrong: a pan that writes the document, an eraser that misses a
// stacked element or a fast stroke, a text box at the wrong corner.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { box, drag, pointer, sessionHarness, SURFACE } from "./support/recorder";

afterEach(() => {
  vi.restoreAllMocks();
});

const ESCAPE = { key: "Escape", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };

describe("canvas: pan", () => {
  it("moves the camera by the pointer's travel from the press, holding the scale", () => {
    const { session } = sessionHarness({ camera: { scale: 2, offset: { x: 10, y: 20 } } });
    session.tools.use("pan");
    session.pointer("down", pointer(100, 100), SURFACE);
    session.pointer("move", pointer(130, 90), SURFACE);
    expect(session.engine.camera()).toEqual({ scale: 2, offset: { x: 40, y: 10 } });
  });

  it("moves from the press-time offset each time, so a dropped move cannot leave the view short", () => {
    const { session } = sessionHarness({ camera: { scale: 1, offset: { x: 0, y: 0 } } });
    session.tools.use("pan");
    session.pointer("down", pointer(100, 100), SURFACE);
    session.pointer("move", pointer(110, 100), SURFACE);
    session.pointer("move", pointer(120, 100), SURFACE);
    expect(session.engine.camera().offset).toEqual({ x: 20, y: 0 });
  });

  it("never writes the document", () => {
    const elements: MemoryElement[] = [{ id: "a", order: "a", bounds: box(0, 0, 10, 10) }];
    const { session, document } = sessionHarness({ elements });
    const set = vi.spyOn(document, "set");
    const insert = vi.spyOn(document, "insert");
    const remove = vi.spyOn(document, "delete");
    session.tools.use("pan");
    drag(session, [0, 0], [60, 60]);
    expect(set).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("cancelling does not roll the view back", () => {
    const { session } = sessionHarness();
    session.tools.use("pan");
    session.pointer("down", pointer(0, 0), SURFACE);
    session.pointer("move", pointer(25, 0), SURFACE);
    expect(session.keyDown(ESCAPE)).toBe(true);
    expect(session.engine.camera().offset).toEqual({ x: 25, y: 0 });
  });
});

describe("canvas: eraser", () => {
  it("one press deletes everything stacked under the point, topmost first", () => {
    const elements: MemoryElement[] = [
      { id: "under", order: "a", bounds: box(0, 0, 10, 10) },
      { id: "over", order: "b", bounds: box(0, 0, 10, 10) },
    ];
    const { session, document } = sessionHarness({ elements });
    session.tools.use("eraser");
    drag(session, [5, 5], [5, 5]);
    expect(document.ids()).toEqual([]);
  });

  it("stops after 64 deletions at one point, the defence against a delete that never takes effect", () => {
    const elements: MemoryElement[] = Array.from({ length: 66 }, (_, index) => ({
      id: `e${String(index).padStart(2, "0")}`,
      order: String(index).padStart(3, "0"),
      bounds: box(0, 0, 10, 10),
    }));
    const { session, document } = sessionHarness({ elements });
    session.tools.use("eraser");
    session.pointer("down", pointer(5, 5), SURFACE);
    session.pointer("up", pointer(5, 5), SURFACE);
    expect(document.ids()).toHaveLength(2);
  });

  it("a drag deletes every element on its path, and leaves the ones it did not cross", () => {
    const elements: MemoryElement[] = [
      { id: "left", order: "a", bounds: box(50, 0, 10, 10) },
      { id: "right", order: "b", bounds: box(100, 0, 10, 10) },
      { id: "off", order: "c", bounds: box(50, 50, 10, 10) },
    ];
    const { session, document } = sessionHarness({ elements });
    session.tools.use("eraser");
    drag(session, [0, 5], [200, 5]);
    expect(document.ids()).toEqual(["off"]);
  });

  it("samples a fast move at least every 3 px, so an element between two events is not skipped", () => {
    // A 2-wide element at x = 20. One move from x = 0 to x = 200 would jump over it without sampling.
    const elements: MemoryElement[] = [{ id: "thin", order: "a", bounds: box(20, 0, 2, 10) }];
    const { session, document } = sessionHarness({ elements });
    session.tools.use("eraser");
    session.pointer("down", pointer(0, 5), SURFACE);
    session.pointer("move", pointer(200, 5), SURFACE);
    expect(document.ids()).toEqual([]);
  });

  it("a deleted element leaves the selection", () => {
    const elements: MemoryElement[] = [{ id: "a", order: "a", bounds: box(0, 0, 10, 10) }];
    const { session } = sessionHarness({ elements });
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    expect(session.selection.ids()).toEqual(["a"]);
    session.tools.use("eraser");
    drag(session, [5, 5], [5, 5]);
    expect(session.selection.ids()).toEqual([]);
  });

  it("ignores a press on a button other than the primary one", () => {
    const elements: MemoryElement[] = [{ id: "a", order: "a", bounds: box(0, 0, 10, 10) }];
    const { session, document } = sessionHarness({ elements });
    session.tools.use("eraser");
    drag(session, [5, 5], [5, 5], { button: 2 });
    expect(document.ids()).toEqual(["a"]);
  });

  it("delete goes through the document, so a removed element is absent from list, get and has", () => {
    const document = memoryDocument<MemoryElement>({ elements: [{ id: "a", order: "a", bounds: box(0, 0, 10, 10) }] });
    const { session } = sessionHarness({ document });
    session.tools.use("eraser");
    drag(session, [5, 5], [5, 5]);
    expect(document.has("a")).toBe(false);
    expect(document.get("a")).toBeUndefined();
    expect(document.list(box(0, 0, 10, 10))).toEqual([]);
  });
});

describe("canvas: text", () => {
  it("a click places a 160 by 32 box with its top-left corner at the click, and selects it", () => {
    const { session, document, created } = sessionHarness();
    session.tools.use("text");
    drag(session, [30, 40], [30, 40]);
    expect(created).toEqual(["el-1"]);
    expect(document.get("el-1")?.bounds).toEqual(box(30, 40, 160, 32));
    expect(session.selection.ids()).toEqual(["el-1"]);
  });

  it("stays active after placing, so a second click places another", () => {
    const { session, created } = sessionHarness();
    session.tools.use("text");
    drag(session, [0, 0], [0, 0]);
    drag(session, [300, 0], [300, 0]);
    expect(created).toEqual(["el-1", "el-2"]);
    expect(session.tools.current()).toBe("text");
  });
});
