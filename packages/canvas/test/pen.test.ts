// The pen tool: a freehand stroke becomes one ink element, its bounds cover the painted width, and
// a cancel drops the stroke without writing it.
//
// The spec's testPlan names the pen cases; this file is their home, next to the other gestures.

import { describe, expect, it } from "vite-plus/test";
import { strokeBounds } from "../src/draw";
import { hasRealPressure, PEN_FAST_PX, pressureForSpeed } from "../src/tools/pen";
import type { ToolIntent } from "../src/tool";
import type { PointerLike } from "../src/session";
import { canvasTools } from "../src/tools";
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
    // A pen at one pressure is a stroke of one width: committed without pressure, with the plain box.
    const { intents, shape } = recording();
    const { session } = sessionHarness({ shape });
    session.tools.use("pen");
    const pen = { pointerType: "pen", pressure: 0.7 };
    session.pointer("down", pointer(0, 0, pen), SURFACE);
    session.pointer("move", pointer(10, 6, pen), SURFACE);
    session.pointer("up", pointer(10, 6, pen), SURFACE);
    const intent = intents[0];
    expect(intent?.kind).toBe("ink");
    if (intent?.kind !== "ink") return;
    expect(intent.points).toEqual([{ x: 0, y: 0 }, { x: 10, y: 6 }]);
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

describe("canvas: pen pressure", () => {
  /** Draws a stroke from x 0 rightwards with the given step lengths, and returns the committed intent. */
  function draw(steps: readonly number[], options: Partial<PointerLike> = {}): Extract<ToolIntent, { kind: "ink" }> {
    const { intents, shape } = recording();
    const { session } = sessionHarness({ shape });
    session.tools.use("pen");
    let x = 0;
    session.pointer("down", pointer(x, 50, options), SURFACE);
    for (const step of steps) {
      x += step;
      session.pointer("move", pointer(x, 50, options), SURFACE);
    }
    session.pointer("up", pointer(x, 50, options), SURFACE);
    const intent = intents[0];
    if (intent?.kind !== "ink") throw new Error("no ink committed");
    return intent;
  }

  it("the session passes pressure and pointer type through to the tool", () => {
    const seen: unknown[] = [];
    const { session } = sessionHarness({
      tools: [...canvasTools<MemoryElement>(), { factory: () => ({ id: "probe", label: "Probe", cursor: "default", onPointerDown: (_ctx, event) => seen.push(event) }) }],
    });
    session.tools.use("probe");
    session.pointer("down", pointer(1, 2, { pressure: 0.3, pointerType: "pen" }), SURFACE);
    session.pointer("down", pointer(1, 2), SURFACE);
    expect(seen[0]).toMatchObject({ pressure: 0.3, pointerType: "pen" });
    // A host that passes neither hands tools the same event as before: no keys at all.
    expect(seen[1]).not.toHaveProperty("pressure");
    expect(seen[1]).not.toHaveProperty("pointerType");
  });

  it("a pen's real pressure is stored as it came", () => {
    const { intents, shape } = recording();
    const { session } = sessionHarness({ shape });
    session.tools.use("pen");
    session.pointer("down", pointer(0, 0, { pointerType: "pen", pressure: 0.2 }), SURFACE);
    session.pointer("move", pointer(5, 0, { pointerType: "pen", pressure: 0.6 }), SURFACE);
    session.pointer("move", pointer(90, 0, { pointerType: "pen", pressure: 0.9 }), SURFACE);
    // A pen lifting off reports 0: the stroke ends at the pressure it had.
    session.pointer("up", pointer(95, 0, { pointerType: "pen", pressure: 0 }), SURFACE);
    const intent = intents[0];
    if (intent?.kind !== "ink") throw new Error("no ink committed");
    expect(intent.points.map((point) => point.pressure)).toEqual([0.2, 0.6, 0.9, 0.9]);
    // Real pressure wins over speed: the fast 85-unit jump did not thin it.
    expect(intent.bounds).toEqual(strokeBounds(intent.points, 4, true));
  });

  it("a mouse's flat 0.5 is replaced by pressure simulated from speed", () => {
    const slowThenFast = draw([2, 2, 2, 2, 2, 2, 60, 60, 60, 60], { pointerType: "mouse", pressure: 0.5 });
    const pressures = slowThenFast.points.map((point) => point.pressure ?? Number.NaN);
    expect(pressures.every(Number.isFinite)).toBe(true);
    // Slow samples firm up, fast ones thin out.
    expect(pressures[6]).toBeGreaterThan(0.6);
    expect(pressures[pressures.length - 1]).toBeLessThan(0.3);
    expect(slowThenFast.bounds).toEqual(strokeBounds(slowThenFast.points, 4, true));
  });

  it("a host that passes no pressure gets the same simulation", () => {
    expect(draw([2, 2, 60, 60]).points.map((point) => point.pressure)).toEqual(
      draw([2, 2, 60, 60], { pointerType: "mouse", pressure: 0.5 }).points.map((point) => point.pressure),
    );
  });

  it("simulated pressure is firm when still and lightest at the fast distance", () => {
    expect(pressureForSpeed(0)).toBeCloseTo(0.85, 9);
    expect(pressureForSpeed(PEN_FAST_PX)).toBeCloseTo(0.15, 9);
    expect(pressureForSpeed(PEN_FAST_PX * 10)).toBeCloseTo(0.15, 9);
    expect(pressureForSpeed(PEN_FAST_PX / 2)).toBeLessThan(pressureForSpeed(PEN_FAST_PX / 4));
    expect(pressureForSpeed(Number.NaN)).toBeCloseTo(0.15, 9);
  });

  it("reads real pressure from a pen always, a mouse never, anything else when it is not the constant", () => {
    expect(hasRealPressure({ pointerType: "pen", pressure: 0.5 })).toBe(true);
    expect(hasRealPressure({ pointerType: "mouse", pressure: 0.8 })).toBe(false);
    expect(hasRealPressure({ pointerType: "touch", pressure: 0.5 })).toBe(false);
    expect(hasRealPressure({ pointerType: "touch", pressure: 0.31 })).toBe(true);
    expect(hasRealPressure({ pressure: 0 })).toBe(false);
    expect(hasRealPressure({})).toBe(false);
  });

  it("previews the outline, claiming exactly the bounds the commit gets", () => {
    const { intents, shape } = recording();
    const { session, calls } = sessionHarness({ shape });
    session.engine.paint();
    session.tools.use("pen");
    session.pointer("down", pointer(10, 10), SURFACE);
    session.pointer("move", pointer(12, 10), SURFACE);
    session.pointer("move", pointer(60, 10), SURFACE);
    calls.length = 0;
    session.engine.paint();
    const preview = paintedRects(calls);
    session.pointer("up", pointer(60, 10), SURFACE);
    const intent = intents[0];
    if (intent?.kind !== "ink") throw new Error("no ink committed");
    expect(intent.points[0]?.pressure).toBeDefined();
    const box = intent.bounds;
    // Outward device-pixel alignment widens the cleared rect to whole device pixels covering `box`.
    expect(
      preview.some(
        ([rx, ry, rw, rh]) =>
          rx! <= box.x &&
          ry! <= box.y &&
          rx! + rw! >= box.x + box.width &&
          ry! + rh! >= box.y + box.height &&
          box.x - rx! <= 1 &&
          box.y - ry! <= 1,
      ),
    ).toBe(true);
  });
});
