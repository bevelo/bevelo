import { describe, expect, it } from "vite-plus/test";
import {
  containsPoint,
  hitTest,
  hitTestAll,
  hitTestScreen,
} from "../../src/foundation/canvas";

const box = { x: 10, y: 10, width: 10, height: 10 } as const;

describe("containsPoint", () => {
  it("includes the left and top edges and excludes the right and bottom", () => {
    expect(containsPoint(box, { x: 10, y: 10 })).toBe(true);
    expect(containsPoint(box, { x: 19.999, y: 19.999 })).toBe(true);
    expect(containsPoint(box, { x: 20, y: 10 })).toBe(false);
    expect(containsPoint(box, { x: 10, y: 20 })).toBe(false);
  });

  it("is false outside the box and on its edges that belong to the next box", () => {
    expect(containsPoint(box, { x: 9.999, y: 15 })).toBe(false);
    expect(containsPoint(box, { x: 15, y: 20 })).toBe(false);
  });

  it("never hits an empty box", () => {
    expect(containsPoint({ x: 0, y: 0, width: 0, height: 10 }, { x: 0, y: 0 })).toBe(false);
    expect(containsPoint({ x: 0, y: 0, width: 10, height: 0 }, { x: 0, y: 0 })).toBe(false);
    expect(containsPoint({ x: 0, y: 0, width: -5, height: 10 }, { x: -1, y: 1 })).toBe(false);
  });

  it("misses rather than matching at zero for a broken number", () => {
    expect(containsPoint(box, { x: Number.NaN, y: 15 })).toBe(false);
    expect(containsPoint({ ...box, width: Number.POSITIVE_INFINITY }, { x: 10, y: 15 })).toBe(false);
    expect(containsPoint({ ...box, x: Number.NaN }, { x: 15, y: 15 })).toBe(false);
  });
});

describe("hitTest", () => {
  const targets = [
    { key: "back", bounds: { x: 0, y: 0, width: 100, height: 100 } },
    { key: "middle", bounds: { x: 20, y: 20, width: 50, height: 50 } },
    { key: "front", bounds: { x: 30, y: 30, width: 10, height: 10 } },
  ] as const;

  it("answers the last painted target under the point", () => {
    expect(hitTest({ x: 35, y: 35 }, targets)?.key).toBe("front");
    expect(hitTest({ x: 25, y: 25 }, targets)?.key).toBe("middle");
    expect(hitTest({ x: 5, y: 5 }, targets)?.key).toBe("back");
  });

  it("answers nothing where nothing is drawn", () => {
    expect(hitTest({ x: 200, y: 200 }, targets)).toBeUndefined();
    expect(hitTest({ x: 0, y: 0 }, [])).toBeUndefined();
  });

  it("skips a disabled target without dropping it from the list", () => {
    const withDisabled = [
      { key: "back", bounds: { x: 0, y: 0, width: 100, height: 100 } },
      { key: "front", bounds: { x: 30, y: 30, width: 10, height: 10 }, enabled: false },
    ] as const;
    expect(hitTest({ x: 35, y: 35 }, withDisabled)?.key).toBe("back");
    expect(hitTest({ x: 35, y: 35 }, [{ key: "only", bounds: { x: 30, y: 30, width: 10, height: 10 }, enabled: false }])).toBeUndefined();
  });

  it("misses for a broken point", () => {
    expect(hitTest({ x: Number.NaN, y: 0 }, targets)).toBeUndefined();
  });
});

describe("hitTestAll", () => {
  it("lists every target under the point, front first", () => {
    const all = hitTestAll(
      { x: 35, y: 35 },
      [
        { key: "back", bounds: { x: 0, y: 0, width: 100, height: 100 } },
        { key: "front", bounds: { x: 30, y: 30, width: 10, height: 10 } },
        { key: "elsewhere", bounds: { x: 300, y: 300, width: 10, height: 10 } },
      ],
    );
    expect(all.map((target) => target.key)).toEqual(["front", "back"]);
  });

  it("is empty for a broken point", () => {
    expect(hitTestAll({ x: 1, y: Number.NaN }, [{ key: "a", bounds: { x: 0, y: 0, width: 10, height: 10 } }])).toEqual([]);
  });
});

describe("hitTestScreen", () => {
  it("converts the pointer with the camera first", () => {
    const camera = { scale: 2, offset: { x: 10, y: 10 } } as const;
    const targets = [{ key: "node", bounds: { x: 5, y: 5, width: 10, height: 10 } }] as const;
    // World (6, 6) is the point that draws at screen (22, 22).
    expect(hitTestScreen(camera, { x: 22, y: 22 }, targets)?.key).toBe("node");
    expect(hitTestScreen(camera, { x: 0, y: 0 }, targets)).toBeUndefined();
  });

  it("misses for a broken pointer", () => {
    expect(hitTestScreen({ scale: 1, offset: { x: 0, y: 0 } }, { x: 0, y: Number.NaN }, [])).toBeUndefined();
  });
});
