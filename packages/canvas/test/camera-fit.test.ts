// Camera fit: the camera that frames a box, and the box a document covers.

import { describe, expect, it } from "vite-plus/test";
import { worldToScreen } from "../src/surface";
import { boundsOfElements, documentBounds, fitCamera } from "../src/camera-fit";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { box } from "./support/recorder";

const VIEW = { width: 800, height: 600 };

describe("canvas: fitCamera", () => {
  it("nothing to fit, or nowhere to fit it, is undefined", () => {
    expect(fitCamera(undefined, VIEW)).toBeUndefined();
    expect(fitCamera(box(0, 0, 10, 10), { width: 0, height: 600 })).toBeUndefined();
    expect(fitCamera(box(Number.NaN, 0, 10, 10), VIEW)).toBeUndefined();
    expect(fitCamera(box(0, 0, Infinity, 10), VIEW)).toBeUndefined();
  });

  it("frames the box whole and centred, by its tighter axis", () => {
    const camera = fitCamera(box(100, 50, 400, 100), VIEW, { maxScale: 10 })!;
    expect(camera.scale).toBe(2);
    expect(worldToScreen(camera, { x: 100, y: 50 })).toEqual({ x: 0, y: 200 });
    expect(worldToScreen(camera, { x: 500, y: 150 })).toEqual({ x: 800, y: 400 });
  });

  it("padding is screen pixels on every side", () => {
    const camera = fitCamera(box(0, 0, 700, 100), VIEW, { padding: 50, maxScale: 10 })!;
    expect(camera.scale).toBe(1);
    expect(worldToScreen(camera, { x: 0, y: 0 }).x).toBe(50);
    expect(worldToScreen(camera, { x: 700, y: 0 }).x).toBe(750);
  });

  it("padding that leaves no room on an axis is dropped on that axis", () => {
    const camera = fitCamera(box(0, 0, 100, 100), { width: 80, height: 600 }, { padding: 50, maxScale: 10 })!;
    expect(camera.scale).toBeCloseTo(0.8, 12);
  });

  it("the scale is clamped to [minScale, maxScale], whichever way round they are given", () => {
    expect(fitCamera(box(0, 0, 10, 10), VIEW)!.scale).toBe(1);
    expect(fitCamera(box(0, 0, 10, 10), VIEW, { maxScale: 4 })!.scale).toBe(4);
    expect(fitCamera(box(0, 0, 1e6, 1e6), VIEW)!.scale).toBe(0.1);
    expect(fitCamera(box(0, 0, 1e6, 1e6), VIEW, { minScale: 0.0001 })!.scale).toBeCloseTo(0.0006, 12);
    expect(fitCamera(box(0, 0, 10, 10), VIEW, { minScale: 3, maxScale: 2 })!.scale).toBe(3);
  });

  it("a single point is centred at the upper limit", () => {
    const camera = fitCamera(box(40, 30, 0, 0), VIEW, { maxScale: 2 })!;
    expect(camera.scale).toBe(2);
    expect(worldToScreen(camera, { x: 40, y: 30 })).toEqual({ x: 400, y: 300 });
  });

  it("a hairline is fitted by its long side and centred", () => {
    const camera = fitCamera(box(0, 10, 400, 0), VIEW, { maxScale: 10 })!;
    expect(camera.scale).toBe(2);
    expect(worldToScreen(camera, { x: 200, y: 10 })).toEqual({ x: 400, y: 300 });
  });
});

describe("canvas: document bounds", () => {
  it("an empty document has no bounds", () => {
    expect(documentBounds(memoryDocument<MemoryElement>({ elements: [] }))).toBeUndefined();
    expect(boundsOfElements([])).toBeUndefined();
  });

  it("is the union of every element's box, far-flung ones included", () => {
    const document = memoryDocument<MemoryElement>({
      elements: [
        { id: "a", order: "1", bounds: box(-5000, 20, 10, 10) },
        { id: "b", order: "2", bounds: box(100, 9000, 50, 40) },
      ],
    });
    expect(documentBounds(document)).toEqual(box(-5000, 20, 5150, 9020));
  });
});
