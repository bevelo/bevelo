import { describe, expect, it } from "vite-plus/test";
import { applyOrientation } from "../../src/foundation/image";

function makeCanvas(): HTMLCanvasElement {
  return document.createElement("canvas");
}

describe("applyOrientation", () => {
  it("sizes the canvas for the turned picture and reports the decision", () => {
    const canvas = makeCanvas();
    const result = applyOrientation(canvas, { width: 100, height: 50 }, 6);
    expect(canvas.width).toBe(50);
    expect(canvas.height).toBe(100);
    expect(result).toEqual({
      width: 50,
      height: 100,
      orientation: 6,
      transform: { rotation: 90, flipX: false, flipY: false },
    });
  });

  it("keeps the source's size for an upright orientation", () => {
    const canvas = makeCanvas();
    const result = applyOrientation(canvas, { width: 100, height: 50 }, 1);
    expect(canvas.width).toBe(100);
    expect(canvas.height).toBe(50);
    expect(result.width).toBe(100);
    expect(result.height).toBe(50);
    expect(result.transform.rotation).toBe(0);
  });

  it("reads a missing orientation tag as upright", () => {
    const canvas = makeCanvas();
    const result = applyOrientation(canvas, { width: 100, height: 50 }, 0);
    expect(result.orientation).toBe(1);
    expect(result.width).toBe(100);
  });

  it("writes the size only when it changes, so a matching orientation keeps the bitmap", () => {
    const canvas = makeCanvas();
    let writes = 0;
    let width = 100;
    let height = 50;
    Object.defineProperty(canvas, "width", {
      configurable: true,
      get: () => width,
      set: (value: number) => {
        writes += 1;
        width = value;
      },
    });
    Object.defineProperty(canvas, "height", {
      configurable: true,
      get: () => height,
      set: (value: number) => {
        writes += 1;
        height = value;
      },
    });
    applyOrientation(canvas, { width: 100, height: 50 }, 1);
    expect(writes).toBe(0);
    applyOrientation(canvas, { width: 100, height: 50 }, 6);
    expect(writes).toBe(2);
  });

  it("rounds the backing store and reads a broken source as nothing to draw", () => {
    const rounded = makeCanvas();
    applyOrientation(rounded, { width: 100.4, height: 50.6 }, 1);
    expect(rounded.width).toBe(100);
    expect(rounded.height).toBe(51);
    const broken = makeCanvas();
    const result = applyOrientation(broken, { width: Number.NaN, height: -1 }, 1);
    expect(result.width).toBe(0);
    expect(result.height).toBe(0);
    expect(broken.width).toBe(0);
  });
});