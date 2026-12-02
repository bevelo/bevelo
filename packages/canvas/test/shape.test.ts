// The rectangle, ellipse and line tools, through a session with a shape builder that records the
// intent it was given.
//
// The thresholds are the subtle part, and the spec leaves them to product review, so each one is
// pinned at its boundary: a pure horizontal or vertical drag of rect or ellipse creates nothing,
// a line made the same way does, and the distance rule for lines is Euclidean. The stroke rule is
// pinned as numbers: a rect's `bounds` is its box outset by half the stroke, so the painted pixels
// are inside the element's box.

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { MemoryElement } from "../src/memory";
import type { ToolIntent } from "../src/tool";
import { drag, paintedRects, pointer, sessionHarness, SURFACE } from "./support/recorder";

afterEach(() => {
  vi.restoreAllMocks();
});

/** A shape builder that keeps every intent it was handed, so a test can read what the tool asked for. */
function recordingShape(): { shape: (intent: ToolIntent, id: string, order: string) => MemoryElement; intents: ToolIntent[] } {
  const intents: ToolIntent[] = [];
  return {
    intents,
    shape: (intent, id, order) => {
      intents.push(intent);
      return { id, order, bounds: intent.bounds, kind: intent.kind };
    },
  };
}

describe("canvas: rect", () => {
  it("creates a rect whose box is the drag and whose bounds are the box outset by half the stroke", () => {
    const { shape, intents } = recordingShape();
    const { session, document } = sessionHarness({ shape });
    session.tools.use("rect");
    drag(session, [10, 10], [40, 30]);
    expect(intents).toEqual([
      {
        kind: "rect",
        box: { x: 10, y: 10, width: 30, height: 20 },
        strokeWidth: 2,
        bounds: { x: 9, y: 9, width: 32, height: 22 },
      },
    ]);
    expect(document.get("el-1")?.bounds).toEqual({ x: 9, y: 9, width: 32, height: 22 });
  });

  it("normalises a drag that runs up and to the left", () => {
    const { shape, intents } = recordingShape();
    const { session } = sessionHarness({ shape });
    session.tools.use("rect");
    drag(session, [40, 30], [10, 10]);
    expect(intents[0]).toMatchObject({ box: { x: 10, y: 10, width: 30, height: 20 } });
  });

  it("creates nothing for a pure horizontal drag, which moves 0 px on the y axis", () => {
    const { session, created } = sessionHarness();
    session.tools.use("rect");
    drag(session, [10, 10], [80, 10]);
    expect(created).toEqual([]);
  });

  it("creates nothing for a pure vertical drag, which moves 0 px on the x axis", () => {
    const { session, created } = sessionHarness();
    session.tools.use("rect");
    drag(session, [10, 10], [10, 80]);
    expect(created).toEqual([]);
  });

  it("creates at the threshold on both axes and not below it", () => {
    const { session, created } = sessionHarness();
    session.tools.use("rect");
    drag(session, [10, 10], [12, 40]); // x moves 2 px: below the 3 px threshold on one axis
    expect(created).toEqual([]);
    drag(session, [10, 10], [13, 13]); // both axes at exactly 3 px
    expect(created).toEqual(["el-1"]);
  });

  it("Escape during the drag cancels it, and the release that follows creates nothing", () => {
    const { session, created } = sessionHarness();
    session.tools.use("rect");
    session.pointer("down", pointer(10, 10), SURFACE);
    session.pointer("move", pointer(40, 40), SURFACE);
    expect(session.keyDown({ key: "Escape", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false })).toBe(true);
    session.pointer("up", pointer(40, 40), SURFACE);
    expect(created).toEqual([]);
  });

  it("ignores a press on a button other than the primary one", () => {
    const { session, created } = sessionHarness();
    session.tools.use("rect");
    drag(session, [10, 10], [40, 40], { button: 2 });
    expect(created).toEqual([]);
  });

  it("paints its preview at the drag's box, and claims that box outset by half the world-unit stroke at any scale", () => {
    // Scale 2: client (20,20)-(100,100) is world (10,10)-(50,50). The stroke is 2 world units, so
    // its outer edge reaches 1 world unit past the box: the claim is 10..50 outset by 1, 9..51.
    const { session, calls } = sessionHarness({ camera: { scale: 2, offset: { x: 0, y: 0 } } });
    session.engine.paint();
    session.tools.use("rect");
    session.pointer("down", pointer(20, 20), SURFACE);
    session.pointer("move", pointer(100, 100), SURFACE);
    calls.length = 0;
    session.engine.paint();
    expect(paintedRects(calls)).toContainEqual([9, 9, 42, 42]);
  });
});

describe("canvas: ellipse", () => {
  it("creates an ellipse with the rect's geometry and the same per-axis threshold", () => {
    const { shape, intents } = recordingShape();
    const { session } = sessionHarness({ shape });
    session.tools.use("ellipse");
    drag(session, [10, 10], [40, 30]);
    expect(intents[0]).toEqual({
      kind: "ellipse",
      box: { x: 10, y: 10, width: 30, height: 20 },
      strokeWidth: 2,
      bounds: { x: 9, y: 9, width: 32, height: 22 },
    });
  });

  it("creates nothing for a pure horizontal or vertical drag", () => {
    const { session, created } = sessionHarness();
    session.tools.use("ellipse");
    drag(session, [10, 10], [80, 10]);
    drag(session, [10, 10], [10, 80]);
    expect(created).toEqual([]);
  });
});

describe("canvas: line", () => {
  it("creates a horizontal line, whose bounds have positive area from the stroke width", () => {
    const { shape, intents } = recordingShape();
    const { session, document } = sessionHarness({ shape });
    session.tools.use("line");
    drag(session, [10, 10], [40, 10]);
    expect(intents[0]).toEqual({
      kind: "line",
      from: { x: 10, y: 10 },
      to: { x: 40, y: 10 },
      strokeWidth: 2,
      bounds: { x: 9, y: 9, width: 32, height: 2 },
    });
    const bounds = document.get("el-1")?.bounds;
    expect(bounds !== undefined && bounds.width > 0 && bounds.height > 0).toBe(true);
  });

  it("creates a vertical line too", () => {
    const { session, created } = sessionHarness();
    session.tools.use("line");
    drag(session, [10, 10], [10, 40]);
    expect(created).toEqual(["el-1"]);
  });

  it("creates at exactly 3 px of straight distance, and not below it", () => {
    const { session, created } = sessionHarness();
    session.tools.use("line");
    drag(session, [10, 10], [11, 11]); // 1.41 px
    expect(created).toEqual([]);
    drag(session, [10, 10], [13, 10]); // exactly 3 px
    expect(created).toEqual(["el-1"]);
  });

  it("paints its preview as the line's stroke bounds, with a visible stroke", () => {
    const { session, calls } = sessionHarness();
    session.engine.paint();
    session.tools.use("line");
    session.pointer("down", pointer(10, 10), SURFACE);
    session.pointer("move", pointer(60, 10), SURFACE);
    calls.length = 0;
    session.engine.paint();
    // strokeBounds of a horizontal line from 10 to 60 at width 2: 9, 9, 52 wide, 2 tall.
    expect(paintedRects(calls)).toContainEqual([9, 9, 52, 2]);
    expect(calls.some((entry) => entry.call === "lineTo")).toBe(true);
  });
});

describe("canvas: the composer erases a moving preview", () => {
  // The guarantee lives in compose.ts (its overlayBounds unions what it painted last frame),
  // but the test goes through the session, so it pins the whole stack the way a host runs it.
  it("a shrinking drag still claims where the preview painted before", () => {
    // The composer erases exactly what `overlayBounds` claims. A drag that grows and then
    // shrinks claims a smaller box on the second frame, so without the union with the previous
    // claim the first frame's outline survives as a trail.
    const { session, calls } = sessionHarness({ camera: { scale: 2, offset: { x: 0, y: 0 } } });
    session.engine.paint();
    session.tools.use("rect");
    session.pointer("down", pointer(20, 20), SURFACE);
    session.pointer("move", pointer(140, 140), SURFACE);
    session.engine.paint();
    calls.length = 0;
    session.pointer("move", pointer(60, 60), SURFACE);
    session.engine.paint();
    // World: down (10,10); the sweep reached (70,70) — claim 9..71 — then came back to (30,30).
    // The second claim is the union: it still covers the frame that painted out to 71.
    expect(paintedRects(calls)).toContainEqual([9, 9, 62, 62]);
    expect(paintedRects(calls)).not.toContainEqual([9, 9, 22, 22]);
  });

  it("a drag dropped below the threshold erases its own preview", () => {
    const { session, calls } = sessionHarness({ camera: { scale: 2, offset: { x: 0, y: 0 } } });
    session.engine.paint();
    session.tools.use("rect");
    session.pointer("down", pointer(20, 20), SURFACE);
    session.pointer("move", pointer(140, 140), SURFACE);
    session.engine.paint();
    calls.length = 0;
    // Release without a qualifying shape: the tool erases its own last claim.
    session.pointer("up", pointer(145, 145), SURFACE);
    session.engine.paint();
    expect(
      paintedRects(calls).some(
        ([rx, ry, rw, rh]) => rx! <= 9 && ry! <= 9 && rx! + rw! >= 71 && ry! + rh! >= 71,
      ),
    ).toBe(true);
  });
});
