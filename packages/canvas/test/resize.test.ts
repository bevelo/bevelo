// The select tool's corner-handle resize, and the order the press is answered in.
//
// Two levels, because two contracts are under test. The tool's own priority order — handle,
// element, empty space — is pinned against a stub engine (the session always builds the same
// five-member handle, so a stub is the honest stand-in), and the gesture's coordinates and
// lifecycle run through a real session, where the camera conversion and the key dispatch live.
//
// The constants are load-bearing: the hit radius is HANDLE_HIT_PX / camera.scale, so the case
// that sits just outside it (√50 ≈ 7.07 world units at scale 1, against a radius of 6) is what
// keeps "a handle press" and "an element press" distinct. select.test.ts's shift-deselect case
// depends on the same numbers from the other side; that file says so in a comment.

import { NO_STRUCTURE } from "../src/structure";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { memoryDocument } from "../src/memory";
import type { MemoryDocument, MemoryElement } from "../src/memory";
import { placedGeometry, strokeBounds } from "../src/draw";
import { selectTool } from "../src/tools/select";
import { stickyTool } from "../src/tools/sticky";
import type { CanvasPointerEvent, SelectionView, ToolContext, ToolEngine } from "../src/tool";
import type { CanvasTool } from "../src/tool";
import type { CanvasCamera } from "../src/types";
import type { Point } from "@bevelo/core";
import { box, drag, pointer, sessionHarness, SURFACE } from "./support/recorder";

afterEach(() => {
  vi.restoreAllMocks();
});

/** The element every unit case resizes: corners at (100,100), (160,100), (100,140), (160,140). */
function resizable(): MemoryElement {
  return { id: "a", order: "a", bounds: box(100, 100, 60, 40) };
}

/**
 * The select tool against a stub context: a real document, a real selection, and an engine
 * whose `hitAt` answers like the engine does (topmost element under a screen point) but is a
 * spy, so a test can see whether the tool asked it at all.
 */
function unitHarness(options: {
  readonly elements: readonly MemoryElement[];
  readonly selected?: readonly string[];
  readonly camera?: CanvasCamera;
}): {
  readonly document: MemoryDocument<MemoryElement>;
  readonly tool: CanvasTool<MemoryElement>;
  readonly ctx: ToolContext<MemoryElement>;
  readonly hitAt: ReturnType<typeof vi.fn>;
  readonly selectedIds: () => readonly string[];
} {
  const camera = options.camera ?? { scale: 1, offset: { x: 0, y: 0 } };
  const document = memoryDocument<MemoryElement>({ elements: [...options.elements] });
  const selected = { ids: [...(options.selected ?? [])] };
  const selection: SelectionView = {
    ids: () => [...selected.ids],
    has: (id) => selected.ids.includes(id) && document.has(id),
  };
  // Screen == world at the unit harness's default camera, which is all the element path needs:
  // the scan answers the topmost element whose bounds contain the point, like the engine does.
  const hitAt = vi.fn((screen: Point): string | undefined => {
    const found = options.elements.filter(
      (element) =>
        screen.x >= element.bounds.x &&
        screen.x < element.bounds.x + element.bounds.width &&
        screen.y >= element.bounds.y &&
        screen.y < element.bounds.y + element.bounds.height,
    );
    return found[found.length - 1]?.id;
  });
  const engine: ToolEngine<MemoryElement> = {
    hitAt,
    hitTargetAt: vi.fn(),
    camera: () => camera,
    setCamera: vi.fn(),
    invalidateRect: vi.fn(),
  };
  const ctx: ToolContext<MemoryElement> = {
    structure: NO_STRUCTURE,
    document,
    camera,
    selection,
    traits: () => ({ locked: false, editable: false, linkable: true }),
    edit: () => false,
    engine,
    create: () => {
      throw new Error("the resize contract never creates an element");
    },
    select: (ids, mode) => {
      if (mode === "replace") {
        selected.ids = [...ids];
        return;
      }
      for (const id of ids) {
        selected.ids = selected.ids.includes(id) ? selected.ids.filter((other) => other !== id) : [...selected.ids, id];
      }
    },
  };
  return { document, tool: selectTool<MemoryElement>(), ctx, hitAt, selectedIds: () => selected.ids };
}

/** A pointer event at a world point, with the screen point the camera makes of it. */
function at(world: Point, options: Partial<CanvasPointerEvent> = {}): CanvasPointerEvent {
  const camera = { scale: 1, offset: { x: 0, y: 0 } };
  return {
    world,
    screen: { x: world.x * camera.scale + camera.offset.x, y: world.y * camera.scale + camera.offset.y },
    pointerId: 1,
    button: 0,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...options,
  };
}

describe("canvas: resize, the press order", () => {
  it("a press within 6 / scale of a corner resizes and never asks the engine what is beneath", () => {
    // "b" is topmost and covers a's se corner: if the handle were tested after the hit test,
    // this press would select b instead.
    const { tool, ctx, hitAt, selectedIds } = unitHarness({
      elements: [resizable(), { id: "b", order: "b", bounds: box(155, 135, 20, 20) }],
      selected: ["a"],
    });
    tool.onPointerDown?.(ctx, at({ x: 160, y: 140 }));
    expect(hitAt).not.toHaveBeenCalled();
    expect(selectedIds()).toEqual(["a"]);
    tool.onPointerMove?.(ctx, at({ x: 200, y: 180 }));
    expect(ctx.document.get("a")?.bounds).toEqual(box(100, 100, 100, 80));
  });

  it("a press outside the radius takes the element path: the engine is asked, the drag translates", () => {
    // √50 ≈ 7.07 world units from the se corner, against a radius of 6 — outside, so the press
    // falls through to the hit test. A resize would change width or height; a drag does not.
    const { tool, ctx, hitAt } = unitHarness({ elements: [resizable()], selected: ["a"] });
    tool.onPointerDown?.(ctx, at({ x: 155, y: 135 }));
    expect(hitAt).toHaveBeenCalledWith({ x: 155, y: 135 });
    tool.onPointerMove?.(ctx, at({ x: 165, y: 145 }));
    expect(ctx.document.get("a")?.bounds).toEqual(box(110, 110, 60, 40));
  });

  it("a shift-press on a handle still resizes: a handle has no toggle semantics", () => {
    const { tool, ctx, selectedIds } = unitHarness({ elements: [resizable()], selected: ["a"] });
    tool.onPointerDown?.(ctx, at({ x: 160, y: 140 }, { shiftKey: true }));
    expect(selectedIds()).toEqual(["a"]);
    tool.onPointerMove?.(ctx, at({ x: 180, y: 160 }));
    expect(ctx.document.get("a")?.bounds).toEqual(box(100, 100, 80, 60));
  });

  it("a press on empty space is answer ③: clear the selection and sweep a marquee", () => {
    const { tool, ctx, hitAt, selectedIds } = unitHarness({ elements: [resizable()], selected: ["a"] });
    tool.onPointerDown?.(ctx, at({ x: 500, y: 500 }));
    expect(hitAt).toHaveBeenCalledWith({ x: 500, y: 500 });
    expect(selectedIds()).toEqual([]);
  });
});

describe("canvas: resize, the four corners", () => {
  it("nw moves the left and top edges; the anchor corner stays put", () => {
    const { tool, ctx } = unitHarness({ elements: [resizable()], selected: ["a"] });
    tool.onPointerDown?.(ctx, at({ x: 100, y: 100 }));
    tool.onPointerMove?.(ctx, at({ x: 140, y: 130 }));
    expect(ctx.document.get("a")?.bounds).toEqual(box(140, 130, 20, 10));
  });

  it("ne moves the right and top edges; the left edge never moves", () => {
    const { tool, ctx } = unitHarness({ elements: [resizable()], selected: ["a"] });
    tool.onPointerDown?.(ctx, at({ x: 160, y: 100 }));
    tool.onPointerMove?.(ctx, at({ x: 200, y: 60 }));
    expect(ctx.document.get("a")?.bounds).toEqual(box(100, 60, 100, 80));
  });

  it("sw moves the left and bottom edges; the top edge never moves", () => {
    const { tool, ctx } = unitHarness({ elements: [resizable()], selected: ["a"] });
    tool.onPointerDown?.(ctx, at({ x: 100, y: 140 }));
    tool.onPointerMove?.(ctx, at({ x: 60, y: 180 }));
    expect(ctx.document.get("a")?.bounds).toEqual(box(60, 100, 100, 80));
  });

  it("se moves the right and bottom edges; the anchor corner stays put", () => {
    const { tool, ctx } = unitHarness({ elements: [resizable()], selected: ["a"] });
    tool.onPointerDown?.(ctx, at({ x: 160, y: 140 }));
    tool.onPointerMove?.(ctx, at({ x: 200, y: 180 }));
    expect(ctx.document.get("a")?.bounds).toEqual(box(100, 100, 100, 80));
  });

  it("dragging across the fixed anchor freezes the edges at the minimum instead of flipping", () => {
    // The nw handle pulled past the fixed (se) corner: each moving edge clamps to
    // MIN_SIZE_PX / scale = 8, and the box never inverts. Swapping would need the anchor reset
    // mid-gesture and a product decision about mirroring ink; the clamp needs neither.
    const { tool, ctx } = unitHarness({ elements: [resizable()], selected: ["a"] });
    tool.onPointerDown?.(ctx, at({ x: 100, y: 100 }));
    tool.onPointerMove?.(ctx, at({ x: 200, y: 160 }));
    expect(ctx.document.get("a")?.bounds).toEqual(box(152, 132, 8, 8));
  });
});

describe("canvas: resize, the gesture", () => {
  it("writes nothing while moving, then the se handle's width and height once on release", () => {
    const { session, document } = sessionHarness({ elements: [resizable()] });
    session.tools.use("select");
    drag(session, [130, 120], [130, 120]); // a click inside the element selects it
    expect(session.selection.ids()).toEqual(["a"]);
    const set = vi.spyOn(document, "set");
    session.pointer("down", pointer(160, 140), SURFACE); // the se corner
    session.pointer("move", pointer(180, 160), SURFACE);
    session.pointer("move", pointer(200, 180), SURFACE);
    expect(set).not.toHaveBeenCalled();
    session.pointer("up", pointer(200, 180), SURFACE);
    // The se handle moves the right and bottom edges: width and height, never x or y.
    expect(set.mock.calls.map((call) => [call[0], call[1]])).toEqual([
      ["a", "width"],
      ["a", "height"],
    ]);
    expect(document.get("a")?.bounds).toEqual(box(100, 100, 100, 80));
    expect(session.selection.ids()).toEqual(["a"]);
  });

  it("the minimum is screen pixels: at scale 0.5 it is 16 world units", () => {
    const { session, document } = sessionHarness({
      elements: [resizable()],
      camera: { scale: 0.5, offset: { x: 0, y: 0 } },
    });
    session.tools.use("select");
    // Screen = world · 0.5. A click at world (130,120) selects; the se corner is at screen (80,70).
    drag(session, [65, 60], [65, 60]);
    session.pointer("down", pointer(80, 70), SURFACE);
    // Drag to world (60,50) — past the anchor. 8 px at scale 0.5 is 16 world units.
    session.pointer("move", pointer(30, 25), SURFACE);
    expect(session.document.get("a")?.bounds).toEqual(box(100, 100, 16, 16));
    session.pointer("up", pointer(30, 25), SURFACE);
    expect(document.get("a")?.bounds).toEqual(box(100, 100, 16, 16));
  });

  it("Escape cancels: the origin bounds go back, nothing is written, the selection stays", () => {
    const { session, document } = sessionHarness({ elements: [resizable()] });
    session.tools.use("select");
    drag(session, [130, 120], [130, 120]);
    const set = vi.spyOn(document, "set");
    session.pointer("down", pointer(160, 140), SURFACE);
    session.pointer("move", pointer(200, 180), SURFACE);
    expect(session.document.get("a")?.bounds).toEqual(box(100, 100, 100, 80));
    // Escape reaches the tool's cancel before the clear-the-selection branch.
    expect(session.keyDown({ key: "Escape", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false })).toBe(true);
    expect(session.document.get("a")?.bounds).toEqual(box(100, 100, 60, 40));
    session.pointer("up", pointer(200, 180), SURFACE);
    expect(set).not.toHaveBeenCalled();
    expect(document.get("a")?.bounds).toEqual(box(100, 100, 60, 40));
    expect(session.selection.ids()).toEqual(["a"]);
  });

  it("switching tools cancels the resize (origin restored), and a later move writes nothing", () => {
    const { session, document } = sessionHarness({ elements: [resizable()] });
    session.tools.use("select");
    drag(session, [130, 120], [130, 120]);
    session.pointer("down", pointer(160, 140), SURFACE);
    session.pointer("move", pointer(180, 160), SURFACE);
    expect(session.document.get("a")?.bounds).toEqual(box(100, 100, 80, 60));
    const set = vi.spyOn(document, "set");
    // The switch runs the old tool's cancel first, which puts the origin back in the gesture;
    // deactivate then drops the gesture, so the release has nothing different to write.
    session.tools.use("pen");
    session.pointer("move", pointer(220, 220), SURFACE);
    session.pointer("up", pointer(220, 220), SURFACE);
    expect(set.mock.calls.filter((call) => call[0] === "a")).toEqual([]);
    expect(document.get("a")?.bounds).toEqual(box(100, 100, 60, 40));
  });

  it("an element deleted mid-gesture is dropped silently: no write, no throw", () => {
    const { session, document } = sessionHarness({ elements: [resizable()] });
    session.tools.use("select");
    drag(session, [130, 120], [130, 120]);
    session.pointer("down", pointer(160, 140), SURFACE);
    session.pointer("move", pointer(180, 160), SURFACE);
    document.delete("a");
    const set = vi.spyOn(document, "set");
    expect(() => session.pointer("move", pointer(220, 220), SURFACE)).not.toThrow();
    expect(set).not.toHaveBeenCalled();
  });

  it("two selected elements have no handles: a corner press drags the group instead", () => {
    const { session, document } = sessionHarness({
      elements: [
        { id: "a", order: "a", bounds: box(0, 0, 10, 10) },
        { id: "b", order: "b", bounds: box(50, 50, 10, 10) },
      ],
    });
    session.tools.use("select");
    drag(session, [-5, -5], [100, 100]); // a marquee selects both
    const set = vi.spyOn(document, "set");
    // (9,9) is inside a's half-open box and √2 from its se corner (10,10) — a handle if the
    // selection were one element. It is not, so the press is an element press: the group is
    // kept and dragged, and nothing is resized.
    session.pointer("down", pointer(9, 9), SURFACE);
    session.pointer("move", pointer(14, 14), SURFACE);
    session.pointer("up", pointer(14, 14), SURFACE);
    expect(set.mock.calls.every((call) => call[1] === "x" || call[1] === "y")).toBe(true);
    expect(document.get("a")?.bounds).toEqual(box(5, 5, 10, 10));
    expect(document.get("b")?.bounds).toEqual(box(55, 55, 10, 10));
    expect(session.selection.ids()).toEqual(["a", "b"]);
  });

  it("the handle radius follows the camera: at scale 2 it is 3 world units", () => {
    const { session, document } = sessionHarness({
      elements: [resizable()],
      camera: { scale: 2, offset: { x: 0, y: 0 } },
    });
    session.tools.use("select");
    // Screen = world · 2. Click at world (130,120) = screen (260,240) selects.
    drag(session, [260, 240], [260, 240]);
    // 2 world units from the se corner: inside the radius of 3, so the press resizes.
    session.pointer("down", pointer(324, 284), SURFACE);
    session.pointer("move", pointer(400, 360), SURFACE);
    session.pointer("up", pointer(400, 360), SURFACE);
    expect(document.get("a")?.bounds).toEqual(box(100, 100, 100, 80));
    // And a press 7.07 world units from the grown se corner (200,180) misses the radius of 3
    // and lands on empty space, which clears the selection.
    session.pointer("down", pointer(410, 370), SURFACE);
    expect(session.selection.ids()).toEqual([]);
    expect(document.get("a")?.bounds).toEqual(box(100, 100, 100, 80));
    session.pointer("up", pointer(410, 370), SURFACE);
  });
});

describe("canvas: resize, composed with the other features", () => {
  it("placing a sticky leaves it the lone selection, and its handle resizes it", () => {
    // "Place" selects, and "lone selection" grows handles: the two features compose into
    // place-then-drag-a-handle with no click in between.
    const { session, document } = sessionHarness();
    session.tools.use("sticky");
    drag(session, [400, 300], [400, 300]);
    expect(session.selection.ids()).toEqual(["el-1"]);
    session.tools.use("select");
    // The card spans (400..560, 300..460); its se corner is (560,460).
    session.pointer("down", pointer(560, 460), SURFACE);
    session.pointer("move", pointer(600, 500), SURFACE);
    expect(session.document.get("el-1")?.bounds).toEqual(box(400, 300, 200, 200));
    session.pointer("up", pointer(600, 500), SURFACE);
    expect(document.get("el-1")?.bounds).toEqual(box(400, 300, 200, 200));
  });

  it("a resize writes only width and height, and the host's placed geometry lands inside the new box", () => {
    // The bounds-as-position rule under a resize: the tool writes the components it moved, and the host maps
    // its stored points onto the new box with placedGeometry — the mapped stroke's painted box
    // is exactly the new bounds, pen width included. The drag doubles the centre line (30→60,
    // 20→40), so every coefficient is exactly 2 and the equality is bit-exact.
    const points = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 20 }];
    const width = 4;
    const natural = strokeBounds(points, width);
    const { session, document } = sessionHarness({
      elements: [{ id: "ink", order: "a", kind: "ink", strokeWidth: width, points, bounds: natural }],
    });
    session.tools.use("select");
    // (15,5) is inside the stroke and ≥ 7 world units from every corner, so the click takes the
    // element path.
    drag(session, [15, 5], [15, 5]);
    expect(session.selection.ids()).toEqual(["ink"]);
    const set = vi.spyOn(document, "set");
    session.pointer("down", pointer(32, 22), SURFACE); // the se corner of the natural box
    session.pointer("move", pointer(62, 42), SURFACE);
    session.pointer("up", pointer(62, 42), SURFACE);
    expect(set.mock.calls.map((call) => call[1])).toEqual(["width", "height"]);
    const bounds = document.get("ink")?.bounds;
    expect(bounds).toEqual({ x: -2, y: -2, width: 64, height: 44 });
    expect(strokeBounds(placedGeometry(points, bounds ?? natural, width), width)).toEqual(bounds);
  });
});

describe("canvas: resize, a sticky selection the tool built", () => {
  it("the sticky tool's own context places and selects in one press", () => {
    // The tool contract directly: one press creates the intent and selects the id. There is no
    // gesture to abort, so the tool defines no cancel at all — the session's Escape branch
    // reads the missing member as "nothing in progress".
    const document = memoryDocument<MemoryElement>();
    const created: MemoryElement[] = [];
    const selected = { ids: [] as string[] };
    const ctx: ToolContext<MemoryElement> = {
      structure: NO_STRUCTURE,
      document,
      camera: { scale: 1, offset: { x: 0, y: 0 } },
      selection: { ids: () => [...selected.ids], has: (id) => selected.ids.includes(id) },
      traits: () => ({ locked: false, editable: false, linkable: true }),
      edit: () => false,
      engine: { hitAt: vi.fn(), hitTargetAt: vi.fn(), camera: () => ({ scale: 1, offset: { x: 0, y: 0 } }), setCamera: vi.fn(), invalidateRect: vi.fn() },
      create: (intent) => {
        // The session picks the id; the stub picks a fixed order, which no assertion reads.
        const id = "placed";
        const element: MemoryElement = { id, order: "z", bounds: intent.bounds, kind: intent.kind };
        created.push(element);
        document.insert(element);
        return id;
      },
      select: (ids) => {
        selected.ids = [...ids];
      },
    };
    const tool = stickyTool<MemoryElement>();
    tool.onPointerDown?.(ctx, at({ x: 30, y: 40 }));
    expect(created).toHaveLength(1);
    expect(created[0]?.bounds).toEqual(box(30, 40, 160, 160));
    expect(selected.ids).toEqual(created.map((element) => element.id));
    expect(tool.cancel).toBeUndefined();
  });
});
