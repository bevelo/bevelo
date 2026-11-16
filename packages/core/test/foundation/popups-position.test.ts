import { describe, expect, it } from "vite-plus/test";
import { computePosition, PLACEMENTS } from "../../src/engines/positioning";
import type { Rect } from "../../src/engines/positioning";
import {
  alignmentOffset,
  axisOf,
  clampAlong,
  crossAxisOf,
  extentOf,
  isVerticalSide,
  joinPlacement,
  oppositeSide,
  roomOn,
  sidePoint,
  splitPlacement,
  startOf,
  availableSpace,
} from "../../src/foundation/popups/axis";
import { solvePosition } from "../../src/foundation/popups/position";
import { solveSize } from "../../src/foundation/popups/size";

const viewport: Rect = { x: 0, y: 0, width: 800, height: 600 };
const anchor: Rect = { x: 100, y: 100, width: 120, height: 32 };
const floating = { width: 200, height: 150 };

describe("axis arithmetic", () => {
  it("names the axis each side grows along", () => {
    expect(isVerticalSide("top")).toBe(true);
    expect(isVerticalSide("bottom")).toBe(true);
    expect(isVerticalSide("left")).toBe(false);
    expect(axisOf("top")).toBe("y");
    expect(axisOf("bottom")).toBe("y");
    expect(axisOf("left")).toBe("x");
    expect(axisOf("right")).toBe("x");
    expect(crossAxisOf("top")).toBe("x");
    expect(crossAxisOf("right")).toBe("y");
  });

  it("opposes every side with the one across the anchor", () => {
    expect(oppositeSide("top")).toBe("bottom");
    expect(oppositeSide("bottom")).toBe("top");
    expect(oppositeSide("left")).toBe("right");
    expect(oppositeSide("right")).toBe("left");
  });

  it("reads an extent and a start from either shape", () => {
    expect(startOf({ x: 3, y: 4, width: 5, height: 6 }, "x")).toBe(3);
    expect(startOf({ x: 3, y: 4, width: 5, height: 6 }, "y")).toBe(4);
    expect(extentOf({ x: 3, y: 4, width: 5, height: 6 }, "x")).toBe(5);
    expect(extentOf({ width: 5, height: 6 }, "y")).toBe(6);
  });

  it("aligns a box against the anchor's span, including one wider than it", () => {
    expect(alignmentOffset(120, 40, "start")).toBe(0);
    expect(alignmentOffset(120, 40, "end")).toBe(80);
    expect(alignmentOffset(120, 40, "center")).toBe(40);
    expect(alignmentOffset(20, 200, "center")).toBe(-90);
    expect(alignmentOffset(0, 0, "end")).toBe(0);
  });

  it("splits and joins every placement", () => {
    expect(splitPlacement("top")).toEqual({ side: "top", alignment: "center" });
    expect(splitPlacement("bottom-start")).toEqual({ side: "bottom", alignment: "start" });
    expect(splitPlacement("right-end")).toEqual({ side: "right", alignment: "end" });
    for (const placement of PLACEMENTS) {
      const { side, alignment } = splitPlacement(placement);
      expect(joinPlacement(side, alignment)).toBe(placement);
    }
  });

  it("places a box on each side, aligned and inset", () => {
    const input = { alignment: "start" as const, anchor, floating };
    expect(sidePoint({ ...input, side: "bottom" })).toEqual({ x: 100, y: 140 });
    expect(sidePoint({ ...input, side: "top" })).toEqual({ x: 100, y: -58 });
    expect(sidePoint({ ...input, side: "right" })).toEqual({ x: 228, y: 100 });
    expect(sidePoint({ ...input, side: "left" })).toEqual({ x: -108, y: 100 });
    expect(sidePoint({ ...input, side: "bottom", offset: 0 })).toEqual({ x: 100, y: 132 });
    expect(sidePoint({ ...input, side: "bottom", alignOffset: 4 })).toEqual({ x: 104, y: 140 });
  });

  it("insets from the aligned edge, so an end-aligned box moves inward", () => {
    const start = sidePoint({ side: "bottom", alignment: "start", anchor, floating, alignOffset: 10 });
    const end = sidePoint({ side: "bottom", alignment: "end", anchor, floating, alignOffset: 10 });
    const centered = sidePoint({
      side: "bottom",
      alignment: "center",
      anchor,
      floating,
      alignOffset: 10,
    });
    expect(start.x).toBe(110);
    expect(end.x).toBe(220 - 200 - 10);
    expect(centered.x).toBe(100 + (120 - 200) / 2 + 10);
  });

  it("measures the room a side leaves, signed", () => {
    expect(roomOn({ side: "bottom", anchor, boundary: viewport })).toBe(452);
    expect(roomOn({ side: "top", anchor, boundary: viewport })).toBe(84);
    expect(roomOn({ side: "right", anchor, boundary: viewport })).toBe(564);
    expect(roomOn({ side: "left", anchor, boundary: viewport })).toBe(84);
    // An anchor dragged past the boundary leaves negative room, and the less
    // negative side is still the better of two unusable ones.
    const outside: Rect = { x: 100, y: 900, width: 120, height: 32 };
    expect(roomOn({ side: "bottom", anchor: outside, boundary: viewport })).toBe(-348);
    expect(roomOn({ side: "top", anchor: outside, boundary: viewport })).toBe(884);
    expect(roomOn({ side: "bottom", anchor, boundary: viewport, offset: 0, padding: 0 })).toBe(468);
  });

  it("reports the room on both axes from the padded boundary", () => {
    expect(availableSpace({ side: "bottom", anchor, boundary: viewport })).toEqual({
      width: 784,
      height: 452,
    });
    expect(availableSpace({ side: "right", anchor, boundary: viewport })).toEqual({
      width: 564,
      height: 584,
    });
    expect(
      availableSpace({ side: "top", anchor: { x: 0, y: 0, width: 0, height: 0 }, boundary: viewport }),
    ).toEqual({ width: 784, height: 0 });
  });

  it("clamps one coordinate into a padded boundary, letting the leading edge win", () => {
    expect(clampAlong(100, 200, viewport, "x")).toBe(100);
    expect(clampAlong(-50, 200, viewport, "x")).toBe(8);
    expect(clampAlong(900, 200, viewport, "x")).toBe(592);
    expect(clampAlong(900, 900, viewport, "x")).toBe(8);
    expect(clampAlong(900, 900, viewport, "x", 0)).toBe(0);
    // A boundary with an origin, like a visual viewport after a pinch zoom.
    expect(clampAlong(0, 100, { x: 20, y: 30, width: 400, height: 300 }, "x")).toBe(28);
    expect(clampAlong(0, 100, { x: 20, y: 30, width: 400, height: 300 }, "x", 0)).toBe(20);
  });
});

describe("solvePosition", () => {
  const input = { anchor, floating, boundary: viewport, placement: "bottom-start" as const };

  it("uses the preferred side when the box fits", () => {
    const solution = solvePosition(input);
    expect(solution).toMatchObject({
      x: 100,
      y: 140,
      width: 200,
      height: 150,
      side: "bottom",
      alignment: "start",
      placement: "bottom-start",
      resolution: "preferred",
      fits: true,
    });
    expect(solution.available).toEqual({ width: 784, height: 452 });
    expect(solution.arrow).toBeUndefined();
  });

  it("flips to the side across the anchor when only that one has room", () => {
    const solution = solvePosition({
      ...input,
      anchor: { x: 100, y: 560, width: 120, height: 32 },
    });
    expect(solution.side).toBe("top");
    expect(solution.placement).toBe("top-start");
    expect(solution.resolution).toBe("flipped");
    expect(solution.y).toBe(402);
    expect(solution.fits).toBe(true);
  });

  it("reports the roomier side when neither side fits, without flipping on a tie", () => {
    const roomier = solvePosition({
      ...input,
      anchor: { x: 100, y: 90, width: 120, height: 400 },
    });
    expect(roomier.side).toBe("bottom");
    expect(roomier.resolution).toBe("overflowing");
    expect(roomier.fits).toBe(false);
    expect(roomier.y).toBe(498);

    const tie = solvePosition({ ...input, anchor: { x: 100, y: 0, width: 120, height: 600 } });
    expect(tie.side).toBe("bottom");
    expect(tie.resolution).toBe("overflowing");
    expect(tie.fits).toBe(false);
  });

  it("shifts along the anchor until the box is inside, and no further", () => {
    const shifted = solvePosition({ ...input, anchor: { x: 700, y: 100, width: 120, height: 32 } });
    expect(shifted.x).toBe(592);
    expect(shifted.fits).toBe(true);

    // The anchor has scrolled out of the boundary: the popup follows it out
    // instead of parking at the edge.
    const followed = solvePosition({ ...input, anchor: { x: 1200, y: 100, width: 120, height: 32 } });
    expect(followed.x).toBe(1000);
    expect(followed.fits).toBe(false);
  });

  it("lets a box wider than the boundary start at the inset edge", () => {
    const solution = solvePosition({ ...input, floating: { width: 900, height: 150 } });
    expect(solution.x).toBe(8);
    expect(solution.fits).toBe(false);
  });

  it("places the arrow under the anchor's centre, or as close as its padding allows", () => {
    const arrow = { width: 16, height: 8 };
    expect(solvePosition({ ...input, arrow }).arrow).toEqual({ offset: 52, clamped: false });
    // An anchor at the popup's left corner cannot have a centred arrow.
    expect(
      solvePosition({
        ...input,
        anchor: { x: 100, y: 100, width: 20, height: 32 },
        arrow,
      }).arrow,
    ).toEqual({ offset: 6, clamped: true });
    // A wide anchor centres past the popup's right corner: the farthest the
    // arrow may go while keeping its padding.
    expect(
      solvePosition({
        ...input,
        anchor: { x: 100, y: 100, width: 400, height: 32 },
        arrow,
      }).arrow,
    ).toEqual({ offset: 178, clamped: true });
    expect(
      solvePosition({
        ...input,
        anchor: { x: 100, y: 100, width: 20, height: 32 },
        arrow,
        arrowPadding: 20,
      }).arrow,
    ).toEqual({ offset: 20, clamped: true });
  });

  it("measures the arrow on the cross axis of the side it chose", () => {
    const solution = solvePosition({
      ...input,
      placement: "right-start",
      floating: { width: 200, height: 40 },
      anchor: { x: 100, y: 100, width: 120, height: 32 },
      arrow: { width: 16, height: 8 },
    });
    expect(solution.side).toBe("right");
    // The edge faces up and down, so the arrow's height is what has to fit:
    // the anchor's centre is 16px into the popup, less half the arrow.
    expect(solution.arrow).toEqual({ offset: 12, clamped: false });
  });

  it("agrees with the positioning engine where the preferred side fits", () => {
    const roomy = { x: 0, y: 0, width: 2000, height: 2000 };
    const middle = { x: 800, y: 900, width: 100, height: 40 };
    const size = { width: 200, height: 150 };
    for (const placement of PLACEMENTS) {
      const engine = computePosition({
        anchor: middle,
        floating: size,
        viewport: { width: roomy.width, height: roomy.height },
        placement,
      });
      const solution = solvePosition({
        anchor: middle,
        floating: size,
        boundary: roomy,
        placement,
      });
      expect({ x: solution.x, y: solution.y, placement: solution.placement }).toEqual(engine);
    }
  });

  it("has replaced the engine's perpendicular fallback: a box with no room stays on its side", () => {
    // The engine used to answer "right-start" here, beside its trigger. It now
    // takes solvePosition's answer, so the two agree — the cross-check is that
    // the wrapper has not re-derived anything.
    const noRoom: Rect = { x: 100, y: 0, width: 120, height: 600 };
    const engine = computePosition({
      anchor: noRoom,
      floating,
      viewport: { width: viewport.width, height: viewport.height },
      placement: "bottom-start",
    });
    const solution = solvePosition({ ...input, anchor: noRoom });
    expect(solution.placement).toBe("bottom-start");
    expect(solution.resolution).toBe("overflowing");
    expect(engine.placement).toBe(solution.placement);
  });

  it("keeps a boundary's origin, so a scrolled root is the same call as the viewport", () => {
    const scrolled: Rect = { x: 50, y: 40, width: 400, height: 300 };
    const solution = solvePosition({
      anchor: { x: 200, y: 60, width: 80, height: 20 },
      floating: { width: 120, height: 60 },
      boundary: scrolled,
      placement: "bottom-start",
    });
    expect(solution.x).toBe(200);
    expect(solution.y).toBe(88);
    expect(solution.fits).toBe(true);
  });

  it("answers the same question twice with the same numbers, and returns a fresh object", () => {
    const first = solvePosition(input);
    const second = solvePosition(input);
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(second.available).not.toBe(first.available);
  });

  it("places a zero-sized box instead of refusing the question", () => {
    const solution = solvePosition({ ...input, floating: { width: 0, height: 0 } });
    expect(solution).toMatchObject({ x: 100, y: 140, width: 0, height: 0, fits: true });
  });
});

describe("solveSize", () => {
  const input = { side: "bottom" as const, anchor, boundary: viewport };

  it("lets content that fits keep its size", () => {
    expect(solveSize({ ...input, content: { width: 300, height: 200 } })).toEqual({
      width: 300,
      height: 200,
      maxWidth: 784,
      maxHeight: 452,
      available: { width: 784, height: 452 },
      strategy: "fit",
    });
  });

  it("caps content that does not fit and scrolls inside it", () => {
    const solution = solveSize({ ...input, content: { width: 300, height: 500 } });
    expect(solution).toMatchObject({
      width: 300,
      height: 452,
      maxHeight: 452,
      strategy: "scroll",
    });
  });

  it("reports content that cannot fit rather than shrinking it to nothing", () => {
    const solution = solveSize({
      ...input,
      content: { width: 300, height: 500 },
      minimum: { height: 480 },
    });
    expect(solution).toMatchObject({
      width: 300,
      height: 500,
      maxHeight: 500,
      strategy: "overflow",
    });
    expect(solution.available.height).toBe(452);
  });

  it("treats a cap below a pixel as no box at all", () => {
    const solution = solveSize({
      side: "bottom",
      anchor: { x: 100, y: 900, width: 120, height: 32 },
      boundary: viewport,
      content: { width: 100, height: 100 },
    });
    expect(solution.available.height).toBe(0);
    expect(solution.strategy).toBe("overflow");
    expect(solution.height).toBe(100);
  });

  it("caps width and height independently, and reports the worse of the two", () => {
    const wide = solveSize({
      side: "right",
      anchor,
      boundary: viewport,
      content: { width: 900, height: 100 },
    });
    expect(wide).toMatchObject({ width: 564, maxWidth: 564, height: 100, strategy: "scroll" });

    const tooWide = solveSize({
      side: "right",
      anchor,
      boundary: viewport,
      content: { width: 900, height: 100 },
      minimum: { width: 600 },
    });
    expect(tooWide).toMatchObject({ width: 900, strategy: "overflow" });
  });

  it("measures the room the side leaves, not the whole boundary", () => {
    const solution = solveSize({
      side: "top",
      anchor,
      boundary: viewport,
      content: { width: 100, height: 100 },
    });
    // 84 pixels above the anchor, less the gap and the padding.
    expect(solution.available.height).toBe(84);
    expect(solution.strategy).toBe("scroll");
    expect(solution.height).toBe(84);
  });
});
