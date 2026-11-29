// Rotation: the rotate handle turns a lone selection; the gesture writes the angle and the turned box.

import { describe, expect, it, vi } from "vite-plus/test";
import type { MemoryElement } from "../src/memory";
import { normalizeAngle, turnedBox, ROTATE_SNAP } from "../src/rotation";
import type { CanvasRotation } from "../src/rotation";
import { box, drag, pointer, sessionHarness, SURFACE } from "./support/recorder";

/** A host rectangle: its natural size is stored, and its bounds are the turned box of that size. */
const rotation: CanvasRotation<MemoryElement> = {
  field: "angle",
  bounds(element, angle) {
    const b = element.bounds;
    return turnedBox({ x: b.x + b.width / 2, y: b.y + b.height / 2 }, element.w as number, element.h as number, angle);
  },
};

function harness(more: Record<string, unknown> = {}) {
  return sessionHarness({
    elements: [{ id: "a", order: "1", bounds: box(100, 100, 60, 40), w: 60, h: 40 }],
    more: { rotation, ...more },
  });
}

function closeTo(actual: { x: number; y: number; width: number; height: number } | undefined, expected: ReturnType<typeof box>): void {
  expect(actual).toBeDefined();
  for (const field of ["x", "y", "width", "height"] as const) expect(actual![field]).toBeCloseTo(expected[field], 9);
}

describe("canvas: rotation", () => {
  it("turns a lone selection by its handle and writes the angle and the turned box once, on release", () => {
    const { session, document } = harness();
    session.tools.use("select");
    drag(session, [130, 120], [130, 120]);
    const set = vi.spyOn(document, "set");
    // The handle sits 24 px above the top edge's midpoint: (130, 76). Turn a quarter clockwise.
    session.pointer("down", pointer(130, 76), SURFACE);
    session.pointer("move", pointer(200, 120), SURFACE);
    expect(set).not.toHaveBeenCalled();
    session.pointer("up", pointer(200, 120), SURFACE);
    expect(document.get("a")?.angle).toBeCloseTo(Math.PI / 2, 12);
    closeTo(document.get("a")?.bounds, box(110, 90, 40, 60));
    expect(set.mock.calls.filter((call) => call[1] === "angle")).toHaveLength(1);
  });

  it("Shift snaps to 15 degree steps", () => {
    const { session, document } = harness();
    session.tools.use("select");
    drag(session, [130, 120], [130, 120]);
    session.pointer("down", pointer(130, 76), SURFACE);
    // About 20 degrees past the start, which snaps to 15.
    const target = -Math.PI / 2 + (20 * Math.PI) / 180;
    session.pointer("move", pointer(130 + 50 * Math.cos(target), 120 + 50 * Math.sin(target), { shiftKey: true }), SURFACE);
    session.pointer("up", pointer(130 + 50 * Math.cos(target), 120 + 50 * Math.sin(target), { shiftKey: true }), SURFACE);
    expect(document.get("a")?.angle).toBeCloseTo(ROTATE_SNAP, 12);
  });

  it("Escape cancels a rotation and writes nothing", () => {
    const { session, document } = harness();
    session.tools.use("select");
    drag(session, [130, 120], [130, 120]);
    const set = vi.spyOn(document, "set");
    session.pointer("down", pointer(130, 76), SURFACE);
    session.pointer("move", pointer(200, 120), SURFACE);
    session.keyDown({ key: "Escape", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false });
    session.pointer("up", pointer(200, 120), SURFACE);
    expect(set).not.toHaveBeenCalled();
    expect(document.get("a")?.bounds).toEqual(box(100, 100, 60, 40));
  });

  it("a turned element has no corner handles: a press on its corner drags it instead", () => {
    const { session, document } = sessionHarness({
      elements: [{ id: "a", order: "1", bounds: box(100, 100, 60, 40), w: 60, h: 40, angle: 0.3 }],
      more: { rotation },
    });
    session.tools.use("select");
    drag(session, [130, 120], [130, 120]);
    drag(session, [158, 138], [168, 148]);
    expect(document.get("a")?.bounds).toEqual(box(110, 110, 60, 40));
  });

  it("offers no rotate handle when the host says an element does not turn", () => {
    const { session, document } = harness({ rotation: { ...rotation, rotates: () => false } });
    session.tools.use("select");
    drag(session, [130, 120], [130, 120]);
    drag(session, [130, 76], [200, 120]);
    expect(document.get("a")?.angle).toBeUndefined();
  });

  it("consults the host's hit test inside the box", () => {
    const hitTest = vi.fn(() => false);
    const { session } = harness({ hitTest });
    session.tools.use("select");
    drag(session, [130, 120], [130, 120]);
    expect(hitTest).toHaveBeenCalled();
    expect(session.selection.ids()).toEqual([]);
  });

  it("normalizeAngle keeps angles in (-π, π] and snaps exactly", () => {
    expect(normalizeAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(normalizeAngle(0.01, true)).toBe(0);
    expect(normalizeAngle(ROTATE_SNAP * 2 + 0.01, true)).toBe(ROTATE_SNAP * 2);
  });
});

describe("canvas: rotation, extra fields", () => {
  it("writes the host's extra fields with the angle, and none on cancel", () => {
    const withSize: CanvasRotation<MemoryElement> = {
      field: "angle",
      bounds: (element, angle) => {
        const b = element.bounds;
        return turnedBox({ x: b.x + b.width / 2, y: b.y + b.height / 2 }, b.width, b.height, angle);
      },
      fields: (element) => ({ w: element.bounds.width, h: element.bounds.height }),
    };
    const { session, document } = sessionHarness({
      elements: [{ id: "a", order: "1", bounds: box(100, 100, 60, 40) }],
      more: { rotation: withSize },
    });
    session.tools.use("select");
    drag(session, [130, 120], [130, 120]);
    const set = vi.spyOn(document, "set");
    session.pointer("down", pointer(130, 76), SURFACE);
    session.pointer("move", pointer(200, 120), SURFACE);
    session.keyDown({ key: "Escape", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false });
    session.pointer("up", pointer(200, 120), SURFACE);
    expect(set).not.toHaveBeenCalled();
    drag(session, [130, 76], [200, 120]);
    expect(document.get("a")?.w).toBe(60);
    expect(document.get("a")?.h).toBe(40);
  });
});
