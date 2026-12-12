// @vitest-environment jsdom
// Presses just outside an element that the host gives to it, such as a frame's title band above its box.

import { describe, expect, it } from "vite-plus/test";
import type { Rect } from "../src/surface";
import { createCanvasSession } from "../src/session";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { fakeCanvas, shapeOf } from "./support/recorder";

function box(x: number, y: number, width: number, height: number): Rect {
  return { x, y, width, height };
}

const TITLE_BAND = 26;
const FRAME: MemoryElement = { id: "frame", order: "a", bounds: box(100, 100, 300, 200), kind: "frame" };
const ABOVE: MemoryElement = { id: "above", order: "b", bounds: box(500, 40, 50, 50), kind: "rect" };

/** A session whose frames take the band above their box; screen is world. */
function titleSession(elements: readonly MemoryElement[], withOutside = true) {
  const { canvas } = fakeCanvas();
  return createCanvasSession<MemoryElement>({
    document: memoryDocument<MemoryElement>({ elements }),
    renderer: { draw() {} },
    canvas,
    camera: { scale: 1, offset: { x: 0, y: 0 } },
    newId: () => "unused",
    shape: shapeOf,
    ...(withOutside
      ? {
          hitOutside: {
            reach: TITLE_BAND,
            hits: (element: MemoryElement, world: { x: number; y: number }) =>
              element.kind === "frame" &&
              world.x >= element.bounds.x &&
              world.x < element.bounds.x + element.bounds.width &&
              world.y >= element.bounds.y - TITLE_BAND &&
              world.y < element.bounds.y,
          },
        }
      : {}),
  });
}

describe("canvas: presses outside an element's bounds", () => {
  it("gives a press in the band above a frame to the frame", () => {
    expect(titleSession([FRAME]).engine.hitAt({ x: 150, y: 90 })).toBe("frame");
  });

  it("misses the band without the option, as before", () => {
    expect(titleSession([FRAME], false).engine.hitAt({ x: 150, y: 90 })).toBeUndefined();
  });

  it("leaves presses the host does not claim, and those beyond the reach, empty", () => {
    const session = titleSession([FRAME]);
    expect(session.engine.hitAt({ x: 150, y: 60 })).toBeUndefined();
    expect(session.engine.hitAt({ x: 420, y: 90 })).toBeUndefined();
  });

  it("keeps an element whose own box holds the press in front of a frame's band", () => {
    const over: MemoryElement = { id: "over", order: "b", bounds: box(140, 80, 40, 40), kind: "rect" };
    expect(titleSession([FRAME, over, ABOVE]).engine.hitAt({ x: 150, y: 90 })).toBe("over");
  });
});
