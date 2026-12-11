// Eight handles, kept aspect, resize from the centre, scaling a selection, and resizing a turned box.

import { describe, expect, it, vi } from "vite-plus/test";
import { resizeBox, resizeTurned, scaleInto } from "../src/resize";
import type { MemoryElement } from "../src/memory";
import type { CanvasRotation } from "../src/rotation";
import { turnedBox } from "../src/rotation";
import { box, drag, pointer, sessionHarness, SURFACE } from "./support/recorder";

const MIN = 8;

describe("canvas: resizeBox", () => {
  const origin = box(100, 100, 100, 50);

  it("an edge handle moves one edge only", () => {
    expect(resizeBox(origin, "e", { x: 250, y: 999 }, { min: MIN })).toEqual(box(100, 100, 150, 50));
    expect(resizeBox(origin, "n", { x: 999, y: 80 }, { min: MIN })).toEqual(box(100, 80, 100, 70));
  });

  it("keeps the aspect from a corner by the axis that moved further", () => {
    expect(resizeBox(origin, "se", { x: 300, y: 160 }, { min: MIN, keepAspect: true })).toEqual(box(100, 100, 200, 100));
  });

  it("keeps the aspect from an edge and centres the other axis", () => {
    expect(resizeBox(origin, "e", { x: 300, y: 0 }, { min: MIN, keepAspect: true })).toEqual(box(100, 75, 200, 100));
  });

  it("resizes from the centre", () => {
    expect(resizeBox(origin, "e", { x: 210, y: 0 }, { min: MIN, fromCentre: true })).toEqual(box(90, 100, 120, 50));
  });

  it("clamps at the minimum instead of flipping", () => {
    expect(resizeBox(origin, "w", { x: 400, y: 0 }, { min: MIN })).toEqual(box(192, 100, 8, 50));
  });

  it("scaleInto maps a member box into the scaled selection", () => {
    expect(scaleInto(box(10, 10, 10, 10), box(0, 0, 100, 100), box(0, 0, 200, 50))).toEqual(box(20, 5, 20, 5));
  });

  it("resizeTurned moves the edge along the turned axis and keeps the opposite edge", () => {
    // A 100 × 50 frame turned a quarter: its local "e" edge points down in the world.
    const next = resizeTurned({ centre: { x: 0, y: 0 }, width: 100, height: 50 }, Math.PI / 2, "e", { x: 0, y: 100 }, { min: MIN });
    expect(next.width).toBeCloseTo(150, 9);
    expect(next.height).toBeCloseTo(50, 9);
    // The fixed "w" edge stayed at local x = -50, i.e. world y = -50; the new centre is at y = 25.
    expect(next.centre.x).toBeCloseTo(0, 9);
    expect(next.centre.y).toBeCloseTo(25, 9);
  });
});

describe("canvas: resize gestures", () => {
  const wide = (): MemoryElement => ({ id: "a", order: "1", bounds: box(100, 100, 100, 60) });

  it("a lone element offers only the handles its traits name", () => {
    const { session, document } = sessionHarness({
      elements: [wide()],
      more: { traits: () => ({ locked: false, editable: false, linkable: true, handles: ["e", "w"] }) },
    });
    session.tools.use("select");
    drag(session, [150, 130], [150, 130]);
    drag(session, [200, 130], [250, 130]);
    expect(document.get("a")?.bounds).toEqual(box(100, 100, 150, 60));
    drag(session, [250, 160], [290, 190]);
    expect(document.get("a")?.bounds.width).toBe(150);
    expect(document.get("a")?.bounds.height).toBe(60);
  });

  it("named handles show on a side shorter than the edge-handle minimum", () => {
    const { session, document } = sessionHarness({
      elements: [{ id: "a", order: "1", bounds: box(100, 100, 100, 30) }],
      more: { traits: () => ({ locked: false, editable: false, linkable: true, handles: ["e", "w"] }) },
    });
    session.tools.use("select");
    drag(session, [150, 115], [150, 115]);
    drag(session, [200, 115], [240, 115]);
    expect(document.get("a")?.bounds).toEqual(box(100, 100, 140, 30));
  });

  it("an edge handle on a large box writes only the component it moves", () => {
    const { session, document } = sessionHarness({ elements: [wide()] });
    session.tools.use("select");
    drag(session, [150, 130], [150, 130]);
    const set = vi.spyOn(document, "set");
    drag(session, [200, 130], [260, 130]);
    expect(set.mock.calls.map((call) => call[1])).toEqual(["width"]);
    expect(document.get("a")?.bounds).toEqual(box(100, 100, 160, 60));
  });

  it("a small box has no edge handles: a press at its edge drags it", () => {
    const { session, document } = sessionHarness({ elements: [{ id: "a", order: "1", bounds: box(0, 0, 20, 20) }] });
    session.tools.use("select");
    drag(session, [10, 10], [10, 10]);
    drag(session, [19, 10], [29, 10]);
    expect(document.get("a")?.bounds).toEqual(box(10, 0, 20, 20));
  });

  it("Shift keeps the aspect on a corner", () => {
    const { session, document } = sessionHarness({ elements: [wide()] });
    session.tools.use("select");
    drag(session, [150, 130], [150, 130]);
    drag(session, [200, 160], [300, 180], { shiftKey: true });
    expect(document.get("a")?.bounds).toEqual(box(100, 100, 200, 120));
  });

  it("a multi-selection scales its members with the union box, and Escape restores them", () => {
    const { session, document } = sessionHarness({
      elements: [
        { id: "a", order: "1", bounds: box(0, 0, 50, 50) },
        { id: "b", order: "2", bounds: box(50, 50, 50, 50) },
      ],
    });
    session.tools.use("select");
    drag(session, [-5, -5], [120, 120]);
    expect(session.selection.ids()).toEqual(["a", "b"]);
    session.pointer("down", pointer(100, 100), SURFACE);
    session.pointer("move", pointer(200, 200), SURFACE);
    expect(session.document.get("b")?.bounds).toEqual(box(100, 100, 100, 100));
    session.keyDown({ key: "Escape", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false });
    session.pointer("up", pointer(200, 200), SURFACE);
    expect(document.get("b")?.bounds).toEqual(box(50, 50, 50, 50));
    drag(session, [100, 100], [200, 200]);
    expect(document.get("a")?.bounds).toEqual(box(0, 0, 100, 100));
    expect(document.get("b")?.bounds).toEqual(box(100, 100, 100, 100));
  });

  it("a turned element resizes on its own axes through the host policy", () => {
    // A 100 × 60 shape turned a quarter: on screen it is 60 wide and 100 tall.
    const rotation: CanvasRotation<MemoryElement> = {
      field: "angle",
      bounds: (element, angle) => {
        const b = element.bounds;
        return turnedBox({ x: b.x + b.width / 2, y: b.y + b.height / 2 }, element.w as number, element.h as number, angle);
      },
      frame: (element) => ({
        centre: { x: element.bounds.x + element.bounds.width / 2, y: element.bounds.y + element.bounds.height / 2 },
        width: element.w as number,
        height: element.h as number,
      }),
      resize: (element, frame) => ({
        bounds: turnedBox(frame.centre, frame.width, frame.height, (element.angle as number) ?? 0),
        fields: { w: frame.width, h: frame.height },
      }),
    };
    const { session, document } = sessionHarness({
      elements: [{ id: "a", order: "1", bounds: turnedBox({ x: 200, y: 200 }, 100, 60, Math.PI / 2), w: 100, h: 60, angle: Math.PI / 2 }],
      more: { rotation },
    });
    session.tools.use("select");
    drag(session, [200, 200], [200, 200]);
    // The local "e" handle of the turned shape sits below its centre, at (200, 250).
    drag(session, [200, 250], [200, 300]);
    const a = document.get("a")!;
    expect(a.w).toBeCloseTo(150, 9);
    expect(a.h).toBeCloseTo(60, 9);
    expect(a.bounds.height).toBeCloseTo(150, 9);
    expect(a.bounds.y).toBeCloseTo(150, 9);
  });
});
