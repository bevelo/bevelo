// The minimap: what the overview frames, what it paints, and the camera a press on it gives.

import { describe, expect, it } from "vite-plus/test";
import { screenToWorld, visibleWorldRect } from "../src/surface";
import { drawMinimap, minimapCamera, minimapLayout, MINIMAP_PADDING_PX } from "../src/minimap";
import type { MemoryElement } from "../src/memory";
import { box, recordingContext } from "./support/recorder";

const SIZE = { width: 200, height: 100 };

describe("canvas: minimapLayout", () => {
  it("frames the document and the window together, inside the padding", () => {
    const layout = minimapLayout(box(0, 0, 1000, 500), box(900, 400, 400, 200), SIZE)!;
    expect(layout.world).toEqual(box(0, 0, 1300, 600));
    const left = layout.world.x * layout.camera.scale + layout.camera.offset.x;
    const right = (layout.world.x + layout.world.width) * layout.camera.scale + layout.camera.offset.x;
    const top = layout.world.y * layout.camera.scale + layout.camera.offset.y;
    const bottom = (layout.world.y + layout.world.height) * layout.camera.scale + layout.camera.offset.y;
    expect(left).toBeGreaterThanOrEqual(MINIMAP_PADDING_PX - 1e-9);
    expect(right).toBeLessThanOrEqual(SIZE.width - MINIMAP_PADDING_PX + 1e-9);
    expect(top).toBeGreaterThanOrEqual(MINIMAP_PADDING_PX - 1e-9);
    expect(bottom).toBeLessThanOrEqual(SIZE.height - MINIMAP_PADDING_PX + 1e-9);
  });

  it("an empty document frames the window alone; an overview with no area has no layout", () => {
    expect(minimapLayout(undefined, box(10, 10, 100, 50), SIZE)!.world).toEqual(box(10, 10, 100, 50));
    expect(minimapLayout(undefined, box(10, 10, 100, 50), { width: 0, height: 100 })).toBeUndefined();
  });
});

describe("canvas: drawMinimap", () => {
  it("paints one box per element, at least a pixel, and outlines the window", () => {
    const layout = minimapLayout(box(0, 0, 1000, 500), box(0, 0, 400, 200), SIZE)!;
    const elements: MemoryElement[] = [
      { id: "a", order: "1", bounds: box(0, 0, 100, 100) },
      { id: "dot", order: "2", bounds: box(500, 250, 0.5, 0.5) },
    ];
    const { ctx, calls } = recordingContext();
    drawMinimap(ctx, layout, elements, box(0, 0, 400, 200), { fill: (element) => (element.id === "a" ? "red" : "blue") });
    const fills = calls.filter((entry) => entry.call === "fillRect").map((entry) => entry.args as number[]);
    expect(fills).toHaveLength(2);
    expect(fills[1]![2]).toBe(1);
    expect(fills[1]![3]).toBe(1);
    expect(calls.filter((entry) => entry.call === "strokeRect")).toHaveLength(1);
    expect(calls[0]!.call).toBe("save");
    expect(calls[calls.length - 1]!.call).toBe("restore");
  });
});

describe("canvas: minimapCamera", () => {
  it("centres the pressed world point in the main view at the main view's scale", () => {
    const layout = minimapLayout(box(0, 0, 1000, 500), box(0, 0, 400, 200), SIZE)!;
    const main = { scale: 2, offset: { x: 0, y: 0 } };
    const viewport = { width: 800, height: 400 };
    const pressed = { x: 100, y: 50 };
    const camera = minimapCamera(layout, pressed, main, viewport);
    const target = screenToWorld(layout.camera, pressed);
    expect(camera.scale).toBe(2);
    expect(screenToWorld(camera, { x: 400, y: 200 })).toEqual(target);
    const shown = visibleWorldRect(camera, viewport);
    expect(shown.width).toBe(400);
  });
});
