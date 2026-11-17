// The pen tool: a freehand stroke becomes one ink element, its bounds cover the painted width, and
// a cancel drops the stroke without writing it.
//
// The spec's testPlan names the pen cases; this file is their home, next to the other gestures.

import { describe, expect, it } from "vite-plus/test";
import { strokeBounds } from "../src/draw";
import type { ToolIntent } from "../src/tool";
import type { MemoryElement } from "../src/memory";
import { paintedRects, pointer, sessionHarness, SURFACE } from "./support/recorder";

/** A shape builder that keeps every intent it was handed. */
function recording(): { intents: ToolIntent[]; shape: (intent: ToolIntent, id: string, order: string) => MemoryElement } {
  const intents: ToolIntent[] = [];
  return {
    intents,
    shape: (intent, id, order) => {
      intents.push(intent);
      return { id, order, bounds: intent.bounds, kind: intent.kind };
    },
  };
}

describe("canvas: pen", () => {
  it("a single click commits one ink element with one point and a positive box", () => {
    const { intents, shape } = recording();
    const { session, document } = sessionHarness({ shape });
    session.tools.use("pen");
    session.pointer("down", pointer(10, 10), SURFACE);
    session.pointer("up", pointer(10, 10), SURFACE);
    expect(intents).toEqual([
      { kind: "ink", points: [{ x: 10, y: 10 }], strokeWidth: 4, bounds: { x: 8, y: 8, width: 4, height: 4 } },
    ]);
    expect(document.get("el-1")?.kind).toBe("ink");
  });

  it("collects every move and the release point into the stroke, in order", () => {
    const { intents, shape } = recording();
    const { session } = sessionHarness({ shape });
    session.tools.use("pen");
    session.pointer("down", pointer(0, 0), SURFACE);
    session.pointer("move", pointer(10, 0), SURFACE);
    session.pointer("move", pointer(20, 5), SURFACE);
    session.pointer("up", pointer(30, 10), SURFACE);
    expect(intents[0]).toMatchObject({
      kind: "ink",
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 20, y: 5 },
        { x: 30, y: 10 },
      ],
    });
  });

  it("does not duplicate the release point when the pointer did not move after its last sample", () => {
    const { intents, shape } = recording();
    const { session } = sessionHarness({ shape });
    session.tools.use("pen");
    session.pointer("down", pointer(0, 0), SURFACE);
    session.pointer("move", pointer(10, 0), SURFACE);
    session.pointer("up", pointer(10, 0), SURFACE);
    expect(intents[0]).toMatchObject({ points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] });
  });

  it("the committed bounds are the stroke's painted extent, from strokeBounds with the pen width", () => {
    const { intents, shape } = recording();
    const { session } = sessionHarness({ shape });
    session.tools.use("pen");
    session.pointer("down", pointer(0, 0), SURFACE);
    session.pointer("move", pointer(10, 6), SURFACE);
    session.pointer("up", pointer(10, 6), SURFACE);
    const intent = intents[0];
    expect(intent?.kind).toBe("ink");
    if (intent?.kind !== "ink") return;
    expect(intent.bounds).toEqual(strokeBounds(intent.points, 4));
    expect(intent.bounds).toEqual({ x: -2, y: -2, width: 14, height: 10 });
  });

  it("cancelling mid-stroke drops every point and writes nothing", () => {
    const { session, created } = sessionHarness();
    session.tools.use("pen");
    session.pointer("down", pointer(0, 0), SURFACE);
    session.pointer("move", pointer(10, 0), SURFACE);
    session.keyDown({ key: "Escape", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false });
    session.pointer("up", pointer(10, 0), SURFACE);
    expect(created).toEqual([]);
  });

  it("paints the stroke so far as its preview, claiming exactly the stroke's bounds", () => {
    const { session, calls } = sessionHarness();
    session.engine.paint();
    session.tools.use("pen");
    session.pointer("down", pointer(10, 10), SURFACE);
    session.pointer("move", pointer(30, 10), SURFACE);
    calls.length = 0;
    session.engine.paint();
    expect(paintedRects(calls)).toContainEqual([8, 8, 24, 4]);
  });

  it("ignores a press on a button other than the primary one", () => {
    const { session, created } = sessionHarness();
    session.tools.use("pen");
    session.pointer("down", pointer(10, 10, { button: 1 }), SURFACE);
    session.pointer("up", pointer(10, 10, { button: 1 }), SURFACE);
    expect(created).toEqual([]);
  });
});
