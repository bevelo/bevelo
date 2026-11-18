// The session and the tools on top of it, with a text editor the host would supply.
//
// The editor here is a fake that records what the session asks of it. The real editor's behaviour is
// pinned in text-edit.test.ts; what this file pins is the session's side of the bargain: which elements
// may be edited, that an element under edit is neither hit nor dragged, that a press ends an edit before
// anything else sees the press, and that the select and text tools reach the editor as they should.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createCanvasSession } from "../src/session";
import type { CanvasSession, ToolRegistration } from "../src/session";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import type { CanvasTool, ToolIntent } from "../src/tool";
import type { CanvasTextEditor } from "../src/text-edit";
import { selectTool } from "../src/tools/select";
import { textTool } from "../src/tools/text";
import { box, drag, fakeCanvas, pointer, shapeOf, SURFACE } from "./support/recorder";
import type { Recorded } from "./support/recorder";

afterEach(() => {
  vi.restoreAllMocks();
});

/** An editor that remembers which element is open and records each call, in order. */
function fakeEditor(log: string[]): CanvasTextEditor {
  let current: string | undefined;
  return {
    begin(id) {
      log.push(`begin ${id}`);
      current = id;
      return true;
    },
    editing: () => current,
    commit() {
      // As the real editor does: a commit with nothing open is a no-op, and is not logged as one.
      if (current === undefined) return;
      log.push("commit");
      current = undefined;
    },
    cancel() {
      current = undefined;
    },
    reposition() {},
    destroy() {},
  };
}

/**
 * A session over elements the test names, with a host policy that makes text editable and labels
 * locked when asked. Ids are fixed so a test can name what the tools create.
 */
function editSession(options: {
  readonly elements: readonly MemoryElement[];
  readonly editor?: CanvasTextEditor;
  readonly locked?: readonly string[];
  readonly tools?: readonly ToolRegistration<MemoryElement>[];
}): { session: CanvasSession<MemoryElement>; document: ReturnType<typeof memoryDocument<MemoryElement>>; calls: Recorded[]; drawn: string[] } {
  const document = memoryDocument<MemoryElement>({ elements: options.elements });
  const { canvas, calls } = fakeCanvas();
  const drawn: string[] = [];
  let counter = 0;
  const locked = new Set(options.locked ?? []);
  const session = createCanvasSession<MemoryElement>({
    document,
    renderer: {
      draw(_ctx, element) {
        drawn.push(element.id);
      },
    },
    canvas,
    newId: () => {
      counter += 1;
      return `n${counter}`;
    },
    shape: (intent: ToolIntent, id: string, order: string): MemoryElement => shapeOf(intent, id, order),
    traits: (element) => ({ locked: locked.has(element.id), editable: element.kind === "text", linkable: true }),
    ...(options.editor === undefined ? {} : { editor: options.editor }),
    ...(options.tools === undefined ? {} : { tools: options.tools }),
  });
  return { session, document, calls, drawn };
}

/** The select tool with its default key: the session needs it, so any custom tool list includes it. */
const SELECT: ToolRegistration<MemoryElement> = { factory: () => selectTool<MemoryElement>(), keys: ["v"] };

const TEXT_A: MemoryElement = { id: "a", order: "a", bounds: box(0, 0, 100, 40), kind: "text", text: "" };
const RECT_B: MemoryElement = { id: "b", order: "b", bounds: box(200, 0, 100, 40), kind: "rect" };

describe("canvas: session, beginEdit", () => {
  it("refuses when the session has no editor", () => {
    const { session } = editSession({ elements: [TEXT_A] });
    expect(session.beginEdit("a")).toBe(false);
    expect(session.editing()).toBeUndefined();
  });

  it("refuses an element that is not editable, without asking the editor", () => {
    const log: string[] = [];
    const { session } = editSession({ elements: [RECT_B], editor: fakeEditor(log) });
    expect(session.beginEdit("b")).toBe(false);
    expect(log).toEqual([]);
  });

  it("refuses an element that is gone", () => {
    const { session } = editSession({ elements: [TEXT_A], editor: fakeEditor([]) });
    expect(session.beginEdit("missing")).toBe(false);
  });

  it("opens an editable element, and reports it as the one under edit", () => {
    const log: string[] = [];
    const { session } = editSession({ elements: [TEXT_A], editor: fakeEditor(log) });
    expect(session.beginEdit("a")).toBe(true);
    expect(log).toEqual(["begin a"]);
    expect(session.editing()).toBe("a");
  });
});

describe("canvas: session, beginEdit's ordering and invalidation", () => {
  it("commits the open edit before it opens the next one", () => {
    const log: string[] = [];
    const second: MemoryElement = { id: "c", order: "c", bounds: box(0, 100, 100, 40), kind: "text", text: "" };
    const { session } = editSession({ elements: [TEXT_A, second], editor: fakeEditor(log) });
    session.beginEdit("a");
    session.beginEdit("c");
    expect(log).toEqual(["begin a", "commit", "begin c"]);
    expect(session.editing()).toBe("c");
  });

  it("invalidates the element's box when its edit opens, so the element is repainted away", () => {
    const { session } = editSession({ elements: [TEXT_A], editor: fakeEditor([]) });
    const invalidate = vi.spyOn(session.engine, "invalidateRect");
    expect(session.beginEdit("a")).toBe(true);
    expect(invalidate).toHaveBeenCalledWith(TEXT_A.bounds);
  });

  it("invalidates nothing when the edit does not open", () => {
    const { session } = editSession({ elements: [RECT_B], editor: fakeEditor([]) });
    const invalidate = vi.spyOn(session.engine, "invalidateRect");
    expect(session.beginEdit("b")).toBe(false);
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe("canvas: session, an element under edit", () => {
  it("is not hit by the tools while it is open, so a probe at its box finds nothing", () => {
    // The probe asks the engine the tools hold, during the open edit, what is at a point inside the
    // element. The session's own engine stays a plain read and is not asked here.
    const seen: (string | undefined)[] = [];
    const probe: ToolRegistration<MemoryElement> = {
      factory: (): CanvasTool<MemoryElement> => ({
        id: "probe",
        label: "Probe",
        cursor: "default",
        onKeyDown: (ctx) => {
          seen.push(ctx.engine.hitAt({ x: 10, y: 10 }));
          return true;
        },
      }),
      keys: ["q"],
    };
    const { session } = editSession({ elements: [TEXT_A], editor: fakeEditor([]), tools: [SELECT, probe] });
    expect(session.engine.hitAt({ x: 10, y: 10 })).toBe("a");
    session.beginEdit("a");
    session.tools.use("probe");
    session.keyDown({ key: "x", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false });
    expect(seen).toEqual([undefined]);
  });

  it("is locked while it is open, and unlocked once the edit ends", () => {
    const locks: boolean[] = [];
    const probe: ToolRegistration<MemoryElement> = {
      factory: (): CanvasTool<MemoryElement> => ({
        id: "probe",
        label: "Probe",
        cursor: "default",
        onKeyDown: (ctx) => {
          const element = ctx.document.get("a");
          if (element !== undefined) locks.push(ctx.traits(element).locked);
          return true;
        },
      }),
      keys: ["q"],
    };
    const { session } = editSession({ elements: [TEXT_A], editor: fakeEditor([]), tools: [SELECT, probe] });
    session.beginEdit("a");
    session.tools.use("probe");
    session.keyDown({ key: "x", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false });
    session.pointer("down", pointer(500, 500), SURFACE);
    session.keyDown({ key: "x", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false });
    expect(locks).toEqual([true, false]);
  });
});

describe("canvas: session, a press ends an edit before the tool sees it", () => {
  it("commits the open edit before dispatching the pointer down", () => {
    const log: string[] = [];
    const probe: ToolRegistration<MemoryElement> = {
      factory: (): CanvasTool<MemoryElement> => ({
        id: "probe",
        label: "Probe",
        cursor: "default",
        onPointerDown: () => void log.push("down"),
      }),
      keys: ["q"],
    };
    const { session } = editSession({ elements: [TEXT_A], editor: fakeEditor(log), tools: [SELECT, probe] });
    session.beginEdit("a");
    session.tools.use("probe");
    session.pointer("down", pointer(5, 5), SURFACE);
    expect(log).toEqual(["begin a", "commit", "down"]);
    expect(session.editing()).toBeUndefined();
  });
});

describe("canvas: session, the select tool and the editor", () => {
  it("Enter opens the editor on a lone editable selection", () => {
    const log: string[] = [];
    const { session } = editSession({ elements: [TEXT_A], editor: fakeEditor(log) });
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    expect(session.selection.ids()).toEqual(["a"]);
    expect(session.keyDown({ key: "Enter", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false })).toBe(true);
    expect(log).toEqual(["begin a"]);
  });

  it("Enter is consumed on a lone editable selection even with no editor, as the spec's select rule says", () => {
    const { session, document } = editSession({ elements: [TEXT_A] });
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    expect(session.keyDown({ key: "Enter", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false })).toBe(true);
    // Nothing opened: beginEdit refuses without an editor, and the element is unchanged.
    expect(session.editing()).toBeUndefined();
    expect(document.get("a")?.bounds).toEqual(TEXT_A.bounds);
  });

  it("Enter does nothing with two elements selected, or with a non-editable one", () => {
    const log: string[] = [];
    const enter = { key: "Enter", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
    const { session } = editSession({ elements: [TEXT_A, RECT_B], editor: fakeEditor(log) });
    session.tools.use("select");
    // Press A, then shift-press B: both selected, so Enter has no lone element to edit.
    drag(session, [5, 5], [5, 5]);
    drag(session, [205, 5], [205, 5], { shiftKey: true });
    expect(session.selection.ids()).toEqual(["a", "b"]);
    expect(session.keyDown(enter)).toBe(false);
    // A lone, non-editable rectangle: Enter has nothing to open. An empty-space press clears the group
    // first, because a plain press on a member of the group keeps the group.
    drag(session, [500, 500], [500, 500]);
    drag(session, [205, 5], [205, 5]);
    expect(session.selection.ids()).toEqual(["b"]);
    expect(session.keyDown(enter)).toBe(false);
    expect(log).toEqual([]);
  });

  it("a locked element is selected but does not move", () => {
    const { session, document } = editSession({ elements: [RECT_B], locked: ["b"] });
    session.tools.use("select");
    drag(session, [205, 5], [260, 60]);
    expect(session.selection.ids()).toEqual(["b"]);
    expect(document.get("b")?.bounds).toEqual(box(200, 0, 100, 40));
  });

  it("a lone locked selection gets an outline and no corner handles", () => {
    const { session, calls } = editSession({ elements: [RECT_B], locked: ["b"] });
    session.tools.use("select");
    drag(session, [205, 5], [205, 5]);
    session.engine.invalidate();
    session.engine.paint();
    expect(calls.some((entry) => entry.call === "strokeRect")).toBe(true);
    expect(calls.some((entry) => entry.call === "fillRect")).toBe(false);
  });

  it("an unlocked lone selection still gets its corner handles", () => {
    const { session, calls } = editSession({ elements: [RECT_B] });
    session.tools.use("select");
    drag(session, [205, 5], [205, 5]);
    session.engine.invalidate();
    session.engine.paint();
    expect(calls.some((entry) => entry.call === "fillRect")).toBe(true);
  });
});

describe("canvas: session, the text tool", () => {
  it("opens the editor on a newly placed text box, which is selected", () => {
    const log: string[] = [];
    const { session, document } = editSession({ elements: [], editor: fakeEditor(log), tools: [{ factory: () => textTool(), keys: ["t"] }, { factory: () => selectTool(), keys: ["v"] }] });
    session.tools.use("text");
    drag(session, [30, 40], [30, 40]);
    expect(document.get("n1")?.kind).toBe("text");
    expect(log).toEqual(["begin n1"]);
    expect(session.selection.ids()).toEqual(["n1"]);
  });
});
