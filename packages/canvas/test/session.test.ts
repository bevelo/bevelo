// The session: how events reach tools, how keys are dispatched, what the selection does, and what
// the host's policies are allowed to get wrong.
//
// The session is the one object a host drives, so these tests are the contract a host relies on:
// the order keys are offered in, the coordinates a tool sees, the checks on a host's element, and
// the promise that the session attaches nothing to the page.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createCanvasSession } from "../src/session";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { canvasTools } from "../src/tools";
import { selectTool } from "../src/tools/select";
import type { CanvasKeyEvent, CanvasTool } from "../src/tool";
import type { ToolRegistration } from "../src/session";
import { box, drag, paintedRects, pointer, sessionHarness, SURFACE } from "./support/recorder";

afterEach(() => {
  vi.restoreAllMocks();
});

/** The select tool with its default key, for custom tool lists (which replace the defaults). */
const SELECT: ToolRegistration<MemoryElement> = { factory: () => selectTool<MemoryElement>(), keys: ["v"] };

/** A key event with no modifiers. */
function key(name: string): CanvasKeyEvent {
  return { key: name, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
}

/** A tool that logs each event it is given, and consumes the keys it is told to. */
function probe(log: string[], consumes: readonly string[] = []): () => CanvasTool<MemoryElement> {
  return () =>
    ({
      id: "probe",
      label: "Probe",
      cursor: "default",
      onPointerDown: (_ctx, event) => void log.push(`down ${event.world.x},${event.world.y}`),
      onKeyDown: (_ctx, event) => {
        log.push(`key ${event.key}`);
        return consumes.includes(event.key);
      },
      cancel: () => {
        log.push("cancel");
        return false;
      },
    }) as CanvasTool<MemoryElement>;
}

/** A tool whose cancel reports true once: a gesture was in progress, and now it is over. */
function cancelling(log: string[]): () => CanvasTool<MemoryElement> {
  return () => {
    let active = true;
    return {
      id: "cancelling",
      label: "Cancelling",
      cursor: "default",
      cancel: () => {
        log.push("cancel");
        const was = active;
        active = false;
        return was;
      },
    } as CanvasTool<MemoryElement>;
  };
}

describe("canvas: session pointer coordinates", () => {
  it("subtracts the surface's box and border, then converts through the camera", () => {
    const log: string[] = [];
    const { session } = sessionHarness({
      camera: { scale: 2, offset: { x: 10, y: 20 } },
      tools: [SELECT, { factory: probe(log), keys: ["q"] }],
    });
    session.tools.use("probe");
    // Client (5+1+30, 7+2+40) on a surface whose box starts at (5,7) with a 1px / 2px border:
    // screen (30, 40); world ((30-10)/2, (40-20)/2) = (10, 10).
    session.pointer("down", pointer(36, 49), { left: 5, top: 7, borderLeft: 1, borderTop: 2 });
    expect(log).toEqual(["down 10,10"]);
  });

  it("reports the modifiers and pointer id it was given, untouched", () => {
    const seen: unknown[] = [];
    const { session } = sessionHarness({
      tools: [
        SELECT,
        {
          factory: () =>
            ({
              id: "spy",
              label: "Spy",
              cursor: "default",
              onPointerDown: (_ctx, event) => void seen.push(event),
            }) as CanvasTool<MemoryElement>,
          keys: ["s"],
        },
      ],
    });
    session.tools.use("spy");
    session.pointer("down", pointer(1, 2, { pointerId: 9, shiftKey: true, altKey: true }), SURFACE);
    expect(seen[0]).toMatchObject({ pointerId: 9, shiftKey: true, altKey: true, ctrlKey: false, metaKey: false, button: 0 });
  });

  it("dispatches cancel for a pointer cancel, not a release", () => {
    const log: string[] = [];
    const { session } = sessionHarness({ tools: [SELECT, { factory: probe(log), keys: ["q"] }] });
    session.tools.use("probe");
    session.pointer("cancel", pointer(0, 0), SURFACE);
    expect(log).toEqual(["cancel"]);
  });
});

describe("canvas: session key dispatch", () => {
  it("offers Escape to the active tool's cancel first, and consumes it when the tool cancelled something", () => {
    const log: string[] = [];
    const { session } = sessionHarness({ tools: [SELECT, { factory: cancelling(log), keys: ["q"] }] });
    session.tools.use("cancelling");
    expect(session.keyDown(key("Escape"))).toBe(true);
    expect(log).toEqual(["cancel"]);
  });

  it("clears the selection on Escape when nothing was in progress, and reports nothing when nothing changed", () => {
    const { session, document } = sessionHarness({ elements: [{ id: "a", order: "a", bounds: box(0, 0, 10, 10) }] });
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]); // a click on the element selects it
    expect(session.selection.ids()).toEqual(["a"]);
    expect(session.keyDown(key("Escape"))).toBe(true);
    expect(session.selection.ids()).toEqual([]);
    expect(session.keyDown(key("Escape"))).toBe(false);
    expect(document.has("a")).toBe(true);
  });

  it("offers a key to the active tool's onKeyDown before any shortcut, and a consumed key never reaches a shortcut", () => {
    const log: string[] = [];
    const { session } = sessionHarness({ tools: [SELECT, { factory: probe(log, ["v"]), keys: ["q"] }] });
    session.tools.use("probe");
    // "v" is bound to select. The probe consumes it, so the shortcut must not switch tools.
    expect(session.keyDown(key("v"))).toBe(true);
    expect(log).toEqual(["key v"]);
    expect(session.tools.current()).toBe("probe");
  });

  it("a key the tool does not consume falls through to the shortcut bound to it", () => {
    const { session } = sessionHarness();
    expect(session.keyDown(key("p"))).toBe(true);
    expect(session.tools.current()).toBe("pen");
  });

  it("ignores shortcuts while ctrl, meta or alt is held", () => {
    const { session } = sessionHarness();
    expect(session.keyDown({ ...key("p"), ctrlKey: true })).toBe(false);
    expect(session.keyDown({ ...key("p"), metaKey: true })).toBe(false);
    expect(session.keyDown({ ...key("p"), altKey: true })).toBe(false);
    expect(session.tools.current()).toBe("select");
  });

  it("deletes the selection on Delete and on Backspace, and reports nothing when the selection is empty", () => {
    const { session, document } = sessionHarness({
      elements: [
        { id: "a", order: "a", bounds: box(0, 0, 10, 10) },
        { id: "b", order: "b", bounds: box(50, 50, 10, 10) },
      ],
    });
    expect(session.keyDown(key("Delete"))).toBe(false);
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    expect(session.keyDown(key("Backspace"))).toBe(true);
    expect(document.has("a")).toBe(false);
    expect(document.has("b")).toBe(true);
    expect(session.selection.ids()).toEqual([]);
  });

  it("reports false for a key nothing handles", () => {
    const { session } = sessionHarness();
    expect(session.keyDown(key("z"))).toBe(false);
  });
});

describe("canvas: session selection", () => {
  it("drops a selected id from the selection when its element is removed", () => {
    const { session, document } = sessionHarness({ elements: [{ id: "a", order: "a", bounds: box(0, 0, 10, 10) }] });
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    expect(session.selection.has("a")).toBe(true);
    document.delete("a");
    expect(session.selection.ids()).toEqual([]);
    expect(session.selection.has("a")).toBe(false);
  });

  it("never reports an id that does not resolve, even when the remove was made elsewhere", () => {
    const document = memoryDocument<MemoryElement>({ elements: [{ id: "a", order: "a", bounds: box(0, 0, 10, 10) }] });
    const { session } = sessionHarness({ document });
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    // A remote delete that the session has not seen the event for yet.
    document.delete("a");
    expect(session.selection.ids()).toEqual([]);
  });
});

describe("canvas: session creation policy", () => {
  it("throws when the tool list does not register select, the fallback", () => {
    const { canvas } = sessionHarness();
    expect(() =>
      createCanvasSession<MemoryElement>({
        document: memoryDocument<MemoryElement>(),
        renderer: { draw() {} },
        canvas,
        newId: () => "x",
        shape: (intent, id, order) => ({ id, order, bounds: intent.bounds }),
        tools: [{ factory: () => ({ id: "pen", label: "Pen", cursor: "default" }) as CanvasTool<MemoryElement> }],
      }),
    ).toThrow(/must register "select"/);
  });

  it("registers the ten default tools with their default keys", () => {
    const { session } = sessionHarness();
    expect(session.tools.ids()).toEqual(["select", "pen", "rect", "ellipse", "line", "pan", "eraser", "text", "sticky", "connector"]);
    expect(canvasTools<MemoryElement>().map((entry) => entry.keys[0])).toEqual(["v", "p", "r", "o", "l", "h", "e", "t", "s", "c"]);
  });

  it("refuses a shape whose element carries a different id", () => {
    const { session } = sessionHarness({
      shape: (intent, _id, order) => ({ id: "wrong", order, bounds: intent.bounds }),
    });
    session.tools.use("rect");
    expect(() => drag(session, [10, 10], [40, 40])).toThrow(/must return the id/);
  });

  it("refuses a shape whose bounds differ from the intent's", () => {
    const { session } = sessionHarness({
      shape: (intent, id, order) => ({ id, order, bounds: { ...intent.bounds, x: intent.bounds.x + 1 } }),
    });
    session.tools.use("rect");
    expect(() => drag(session, [10, 10], [40, 40])).toThrow(/bounds that differ/);
  });

  it("gives a new element the id the session chose, and the default order after the last one", () => {
    const { session, document, created } = sessionHarness();
    session.tools.use("rect");
    drag(session, [10, 10], [40, 40]);
    drag(session, [60, 60], [90, 90]);
    expect(created).toEqual(["el-1", "el-2"]);
    const first = document.get("el-1");
    const second = document.get("el-2");
    expect(first?.order).toBe("1");
    expect((second?.order ?? "") > (first?.order ?? "")).toBe(true);
  });

  it("uses the host's nextOrder when it is given", () => {
    const { session, document } = sessionHarness({ nextOrder: () => "host-chosen" });
    session.tools.use("rect");
    drag(session, [10, 10], [40, 40]);
    expect(document.get("el-1")?.order).toBe("host-chosen");
  });
});

describe("canvas: the session attaches no listeners", () => {
  it("adds nothing to window, document or the canvas across creation, events and destroy", () => {
    const windowAdd = vi.spyOn(window, "addEventListener");
    const documentAdd = vi.spyOn(window.document, "addEventListener");
    const { session, canvas } = sessionHarness({ elements: [{ id: "a", order: "a", bounds: box(0, 0, 10, 10) }] });
    const canvasAdd = vi.spyOn(canvas, "addEventListener");
    session.tools.use("rect");
    drag(session, [10, 10], [40, 40]);
    session.keyDown(key("p"));
    session.destroy();
    expect(windowAdd).not.toHaveBeenCalled();
    expect(documentAdd).not.toHaveBeenCalled();
    expect(canvasAdd).not.toHaveBeenCalled();
  });
});

describe("canvas: session lifecycle", () => {
  it("ignores every event once destroyed", () => {
    const { session, document } = sessionHarness();
    session.destroy();
    session.tools.use("rect");
    drag(session, [10, 10], [40, 40]);
    expect(session.keyDown(key("p"))).toBe(false);
    expect(document.ids()).toEqual([]);
  });

  it("destroy is terminal and idempotent", () => {
    const { session } = sessionHarness();
    session.destroy();
    expect(() => session.destroy()).not.toThrow();
  });
});

describe("canvas: the overlay area the session hands the engine", () => {
  it("after a rect gesture moves, the next paint clears the preview's area", () => {
    const { session, calls } = sessionHarness();
    // The first paint clears the whole window, which the engine starts with dirty.
    session.engine.paint();
    session.tools.use("rect");
    session.pointer("down", pointer(10, 10), SURFACE);
    session.pointer("move", pointer(50, 50), SURFACE);
    calls.length = 0;
    session.engine.paint();
    // The preview is the drag box (10,10)-(50,50) outset by half the 2-unit stroke, so 9,9,42,42.
    expect(paintedRects(calls)).toContainEqual([9, 9, 42, 42]);
    session.pointer("cancel", pointer(50, 50), SURFACE);
  });
});
