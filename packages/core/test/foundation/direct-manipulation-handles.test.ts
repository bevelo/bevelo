import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_ROTATE_OFFSET,
  RESIZE_HANDLES,
  handleAt,
  handleEdges,
  handlePoint,
  handlePoints,
  handleSigns,
  isResizeHandle,
} from "../../src/foundation/direct-manipulation/handles";
import type { HandlePosition, ResizeHandle } from "../../src/foundation/direct-manipulation/handles";

const rect = { x: 0, y: 0, width: 100, height: 50 };
const centre = { x: 50, y: 25 };

describe("the handle vocabulary", () => {
  it("lists the grips clockwise from the top-left", () => {
    expect(RESIZE_HANDLES).toEqual(["nw", "n", "ne", "e", "se", "s", "sw", "w"]);
  });

  it("recognises a grip and refuses everything else", () => {
    for (const handle of RESIZE_HANDLES) {
      expect(isResizeHandle(handle)).toBe(true);
    }
    expect(isResizeHandle("rotate")).toBe(false);
    expect(isResizeHandle("nw ")).toBe(false);
    expect(isResizeHandle("")).toBe(false);
    expect(isResizeHandle("NW")).toBe(false);
  });

  it("names the edges each grip moves", () => {
    const table: ReadonlyArray<readonly [ResizeHandle, string]> = [
      ["nw", "wn"],
      ["n", "n"],
      ["ne", "en"],
      ["e", "e"],
      ["se", "es"],
      ["s", "s"],
      ["sw", "sw"],
      ["w", "w"],
    ];
    for (const [handle, edges] of table) {
      const moved = handleEdges(handle);
      expect(moved.west).toBe(edges.includes("w"));
      expect(moved.north).toBe(edges.includes("n"));
      expect(moved.east).toBe(edges.includes("e"));
      expect(moved.south).toBe(edges.includes("s"));
    }
  });

  it("names the direction each grip moves in", () => {
    const signs: ReadonlyArray<readonly [ResizeHandle, number, number]> = [
      ["nw", -1, -1],
      ["n", 0, -1],
      ["ne", 1, -1],
      ["e", 1, 0],
      ["se", 1, 1],
      ["s", 0, 1],
      ["sw", -1, 1],
      ["w", -1, 0],
    ];
    for (const [handle, x, y] of signs) {
      expect(handleSigns(handle)).toEqual({ x, y });
    }
  });
});

describe("handlePoint", () => {
  it("puts each grip on its corner, edge or side", () => {
    expect(handlePoint(rect, "nw")).toEqual({ x: 0, y: 0 });
    expect(handlePoint(rect, "n")).toEqual({ x: 50, y: 0 });
    expect(handlePoint(rect, "ne")).toEqual({ x: 100, y: 0 });
    expect(handlePoint(rect, "e")).toEqual({ x: 100, y: 25 });
    expect(handlePoint(rect, "se")).toEqual({ x: 100, y: 50 });
    expect(handlePoint(rect, "s")).toEqual({ x: 50, y: 50 });
    expect(handlePoint(rect, "sw")).toEqual({ x: 0, y: 50 });
    expect(handlePoint(rect, "w")).toEqual({ x: 0, y: 25 });
  });

  it("puts the rotate grip above the top edge, clear of the corners", () => {
    expect(handlePoint(rect, "rotate")).toEqual({ x: 50, y: -DEFAULT_ROTATE_OFFSET });
    expect(handlePoint(rect, "rotate", { rotateOffset: 40 })).toEqual({ x: 50, y: -40 });
    expect(handlePoint(rect, "rotate", { rotateOffset: 0 })).toEqual({ x: 50, y: 0 });
  });

  it("places the grips of a box that is not at the origin", () => {
    const offset = { x: 10, y: 20, width: 100, height: 50 };
    expect(handlePoint(offset, "nw")).toEqual({ x: 10, y: 20 });
    expect(handlePoint(offset, "se")).toEqual({ x: 110, y: 70 });
    expect(handlePoint(offset, "e")).toEqual({ x: 110, y: 45 });
  });

  it("answers every grip in a stable order, rotate last", () => {
    const points = handlePoints(rect);
    expect(points.map((entry) => entry.handle)).toEqual([...RESIZE_HANDLES, "rotate"]);
    expect(points).toHaveLength(9);
  });

  it("puts the grips of a collapsed box on the same point", () => {
    const point = { x: 5, y: 5, width: 0, height: 0 };
    expect(handlePoint(point, "nw")).toEqual({ x: 5, y: 5 });
    expect(handlePoint(point, "se")).toEqual({ x: 5, y: 5 });
  });

  it("places the grips at not-a-number for a broken box, so nothing is hit", () => {
    const broken = { x: Number.NaN, y: 0, width: 10, height: 10 };
    expect(Number.isNaN(handlePoint(broken, "nw").x)).toBe(true);
    expect(handleAt({ x: 0, y: 0 }, broken, { hitSize: 10 })).toBeUndefined();
  });
});

describe("handleAt", () => {
  it("finds the grip under the pointer", () => {
    const cases: ReadonlyArray<readonly [HandlePosition, { x: number; y: number }]> = [
      ["nw", { x: 0, y: 0 }],
      ["n", { x: 50, y: 0 }],
      ["ne", { x: 100, y: 0 }],
      ["e", { x: 100, y: 25 }],
      ["se", { x: 100, y: 50 }],
      ["s", { x: 50, y: 50 }],
      ["sw", { x: 0, y: 50 }],
      ["w", { x: 0, y: 25 }],
      ["rotate", { x: 50, y: -DEFAULT_ROTATE_OFFSET }],
    ];
    for (const [handle, point] of cases) {
      expect(handleAt(point, rect, { hitSize: 10 })).toBe(handle);
    }
  });

  it("finds nothing away from every grip", () => {
    expect(handleAt(centre, rect, { hitSize: 10 })).toBeUndefined();
    expect(handleAt({ x: 50, y: 25 }, rect, { hitSize: 10 })).toBeUndefined();
  });

  it("hit-tests a square, so the corners of the grip's own box count", () => {
    // The grip is a box, not a disc: a pointer at its diagonal corner is visibly
    // inside it and must find it.
    expect(handleAt({ x: 105, y: 25 }, rect, { hitSize: 10 })).toBe("e");
    expect(handleAt({ x: 105, y: 20 }, rect, { hitSize: 10 })).toBe("e");
    expect(handleAt({ x: 106, y: 25 }, rect, { hitSize: 10 })).toBeUndefined();
  });

  it("finds a grip that straddles the edge from outside the box", () => {
    // The grips sit on the edges and half of each is outside the box, so a hit
    // test that required the pointer to be inside would lose half of every grip.
    expect(handleAt({ x: -5, y: 25 }, rect, { hitSize: 10 })).toBe("w");
    expect(handleAt({ x: -6, y: 25 }, rect, { hitSize: 10 })).toBeUndefined();
  });

  it("prefers a corner to an edge where their hit areas overlap", () => {
    // A 12px grip on a 10px box covers the whole box, edge grips included; the
    // corner has to win or it could never be grabbed on a small element.
    const small = { x: 0, y: 0, width: 10, height: 10 };
    expect(handleAt({ x: 5, y: 5 }, small, { hitSize: 12 })).toBe("nw");
    expect(handleAt({ x: 9, y: 9 }, small, { hitSize: 12 })).toBe("se");
  });

  it("answers the nearest of two equally ranked grips, then the canonical order", () => {
    const small = { x: 0, y: 0, width: 10, height: 10 };
    // (5, 5) is the same distance from all four corners; the first in the
    // clockwise list answers, so a hover highlight cannot flicker.
    expect(handleAt({ x: 5, y: 5 }, small, { hitSize: 40 })).toBe("nw");
    // (6, 6) is nearer the south-east corner than the north-west one.
    expect(handleAt({ x: 6, y: 6 }, small, { hitSize: 40 })).toBe("se");
  });

  it("divides the hit area by the zoom, so a grip stays the same size on screen", () => {
    // A 10px grip at 2x is 5 local units across, so its half-width is 2.5.
    expect(handleAt({ x: 102, y: 25 }, rect, { hitSize: 10, zoom: 2 })).toBe("e");
    expect(handleAt({ x: 103, y: 25 }, rect, { hitSize: 10, zoom: 2 })).toBeUndefined();
    // The same pointer at 1x is inside the grip.
    expect(handleAt({ x: 103, y: 25 }, rect, { hitSize: 10, zoom: 1 })).toBe("e");
  });

  it("reads a broken zoom as 1 rather than as an infinite or empty hit area", () => {
    expect(handleAt({ x: 103, y: 25 }, rect, { hitSize: 10, zoom: 0 })).toBe("e");
    expect(handleAt({ x: 103, y: 25 }, rect, { hitSize: 10, zoom: -2 })).toBe("e");
    expect(handleAt({ x: 103, y: 25 }, rect, { hitSize: 10, zoom: Number.NaN })).toBe("e");
  });

  it("finds nothing when there is no hit area", () => {
    expect(handleAt({ x: 0, y: 0 }, rect, { hitSize: 0 })).toBeUndefined();
    expect(handleAt({ x: 0, y: 0 }, rect, { hitSize: -10 })).toBeUndefined();
    expect(handleAt({ x: 0, y: 0 }, rect, { hitSize: Number.NaN })).toBeUndefined();
  });

  it("finds nothing for a broken pointer", () => {
    expect(handleAt({ x: Number.NaN, y: 0 }, rect, { hitSize: 10 })).toBeUndefined();
    expect(handleAt({ x: 0, y: Number.POSITIVE_INFINITY }, rect, { hitSize: 10 })).toBeUndefined();
  });

  it("can leave the rotate grip out", () => {
    expect(handleAt({ x: 50, y: -DEFAULT_ROTATE_OFFSET }, rect, { hitSize: 10 })).toBe("rotate");
    expect(
      handleAt({ x: 50, y: -DEFAULT_ROTATE_OFFSET }, rect, { hitSize: 10, rotate: false }),
    ).toBeUndefined();
  });

  it("is the same call for hover and for press, so the two cannot disagree", () => {
    const hovered = handleAt({ x: 99, y: 51 }, rect, { hitSize: 10 });
    const pressed = handleAt({ x: 99, y: 51 }, rect, { hitSize: 10 });
    expect(hovered).toBe("se");
    expect(pressed).toBe(hovered);
  });

  it("handles a huge box without losing the grip's position", () => {
    const huge = { x: 0, y: 0, width: 1e9, height: 1e9 };
    expect(handleAt({ x: 1e9, y: 1e9 }, huge, { hitSize: 10 })).toBe("se");
  });
});
