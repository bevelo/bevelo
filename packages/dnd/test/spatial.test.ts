import { describe, expect, it } from "vite-plus/test";
import { nearestInDirection, spatialMove } from "../src/pure/spatial";
import type { SpatialCandidate } from "../src/pure/spatial";

/** A candidate whose centre is exactly (x, y), for tests that reason in centres. */
const at = (id: string, x: number, y: number): SpatialCandidate => ({
  id,
  rect: { x, y, width: 0, height: 0 },
});

/** A 3x3 grid of 100px cells, ids named by row and column: "r1c2". */
const grid = (): readonly SpatialCandidate[] => {
  const cells: SpatialCandidate[] = [];
  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      cells.push({
        id: "r" + String(row) + "c" + String(column),
        rect: { x: column * 100, y: row * 100, width: 100, height: 100 },
      });
    }
  }
  return cells;
};

describe("nearestInDirection", () => {
  it("returns the closest candidate on a straight line in each direction", () => {
    const candidates = [at("right", 40, 0), at("left", -40, 0), at("up", 0, -40), at("down", 0, 40)];
    const origin = { x: 0, y: 0 };
    expect(nearestInDirection(candidates, origin, "right")?.id).toBe("right");
    expect(nearestInDirection(candidates, origin, "left")?.id).toBe("left");
    expect(nearestInDirection(candidates, origin, "up")?.id).toBe("up");
    expect(nearestInDirection(candidates, origin, "down")?.id).toBe("down");
  });

  it("picks the nearer of two candidates on the same axis", () => {
    const candidates = [at("far", 90, 0), at("near", 20, 0)];
    expect(nearestInDirection(candidates, { x: 0, y: 0 }, "right")?.id).toBe("near");
  });

  it("ignores candidates behind and beside the origin", () => {
    const candidates = [at("behind", -50, 0), at("above", 0, -50), at("below", 0, 50)];
    expect(nearestInDirection(candidates, { x: 0, y: 0 }, "right")).toBeUndefined();
  });

  it("is undefined for an empty list and when the only candidate is the origin", () => {
    expect(nearestInDirection([], { x: 0, y: 0 }, "right")).toBeUndefined();
    expect(nearestInDirection([at("here", 0, 0)], { x: 0, y: 0 }, "right")).toBeUndefined();
  });

  it("returns the single candidate that lies that way", () => {
    expect(nearestInDirection([at("only", 0, 5)], { x: 0, y: 0 }, "down")?.id).toBe("only");
  });

  it("prefers a candidate in the cone ahead over a closer one off to the side", () => {
    // Straight ahead but far: score 50 + 2 * 45 = 140. Off to the side and much
    // closer: score 10 + 2 * 20 = 50. The cone rule deliberately overrides that.
    const candidates = [at("ahead", 50, 45), at("aside", 10, 20)];
    expect(nearestInDirection(candidates, { x: 0, y: 0 }, "right")?.id).toBe("ahead");
  });

  it("counts a candidate exactly on the 45 degree edge as in the cone", () => {
    // "diagonal" is 100 away on both axes (aside === ahead) and scores 300;
    // "closer-ish" is nearer in weighted terms but outside the cone.
    const candidates = [at("diagonal", 100, 100), at("closer-ish", 10, 100)];
    expect(nearestInDirection(candidates, { x: 0, y: 0 }, "right")?.id).toBe("diagonal");
  });

  it("ranks candidates outside the cone by weighted distance, penalising the offset", () => {
    // Straight-line distance ranks "aside" (11.18) before "straight" (12), but the
    // perpendicular offset is counted double, so "straight" wins.
    const candidates = [at("aside", 10, 5), at("straight", 12, 0)];
    expect(nearestInDirection(candidates, { x: 0, y: 0 }, "right")?.id).toBe("straight");
    const offAxis = [at("far-side", 10, 20), at("near-side", 5, 10)];
    expect(nearestInDirection(offAxis, { x: 0, y: 0 }, "right")?.id).toBe("near-side");
  });

  it("breaks ties by input order, not by identity or number noise", () => {
    const candidates = [at("first", 10, 5), at("second", 10, -5)];
    expect(nearestInDirection(candidates, { x: 0, y: 0 }, "right")?.id).toBe("first");
    const reordered = [at("second", 10, -5), at("first", 10, 5)];
    expect(nearestInDirection(reordered, { x: 0, y: 0 }, "right")?.id).toBe("second");
  });

  it("skips candidates the predicate rejects, with the index of the input", () => {
    const candidates = [at("a", 10, 0), at("b", 20, 0), at("c", 30, 0)];
    const seen: number[] = [];
    const hit = nearestInDirection(candidates, { x: 0, y: 0 }, "right", {
      predicate: (candidate, index) => {
        seen.push(index);
        return candidate.id !== "a" && candidate.id !== "b";
      },
    });
    expect(hit?.id).toBe("c");
    expect(seen).toEqual([0, 1, 2]);
  });

  it("never returns a candidate with a broken measurement", () => {
    const broken: SpatialCandidate = { id: "broken", rect: { x: Number.NaN, y: 0, width: 0, height: 0 } };
    const candidates = [broken, at("fine", 0, 10)];
    expect(nearestInDirection(candidates, { x: 0, y: 0 }, "down")?.id).toBe("fine");
    expect(nearestInDirection([broken], { x: 0, y: 0 }, "down")).toBeUndefined();
  });

  it("works with negative coordinates, as a scrolled board does", () => {
    const candidates = [at("below", -500, -420), at("lower-right", -380, -400)];
    expect(nearestInDirection(candidates, { x: -500, y: -500 }, "right")?.id).toBe("lower-right");
    expect(nearestInDirection(candidates, { x: -500, y: -500 }, "down")?.id).toBe("below");
  });

  it("does not mutate the input array", () => {
    const candidates = [at("a", 10, 0), at("b", 20, 0)];
    nearestInDirection(candidates, { x: 0, y: 0 }, "right");
    expect(candidates.map((candidate) => candidate.id)).toEqual(["a", "b"]);
  });
});

describe("spatialMove", () => {
  it("moves one cell with each arrow on a regular grid", () => {
    const cells = grid();
    expect(spatialMove(cells, "r1c1", "ArrowUp")).toBe("r0c1");
    expect(spatialMove(cells, "r1c1", "ArrowDown")).toBe("r2c1");
    expect(spatialMove(cells, "r1c1", "ArrowLeft")).toBe("r1c0");
    expect(spatialMove(cells, "r1c1", "ArrowRight")).toBe("r1c2");
  });

  it("stays on the column when moving vertically from the edge", () => {
    const cells = grid();
    expect(spatialMove(cells, "r0c2", "ArrowDown")).toBe("r1c2");
    expect(spatialMove(cells, "r2c0", "ArrowUp")).toBe("r1c0");
  });

  it("does not wrap: the end of a row has nowhere to go", () => {
    const cells = grid();
    expect(spatialMove(cells, "r0c2", "ArrowRight")).toBeUndefined();
    expect(spatialMove(cells, "r1c0", "ArrowLeft")).toBeUndefined();
    expect(spatialMove(cells, "r0c1", "ArrowUp")).toBeUndefined();
    expect(spatialMove(cells, "r2c1", "ArrowDown")).toBeUndefined();
  });

  it("is undefined for an unknown key, an unknown id or an empty list", () => {
    const cells = grid();
    expect(spatialMove(cells, "r1c1", "Enter")).toBeUndefined();
    expect(spatialMove(cells, "nope", "ArrowRight")).toBeUndefined();
    expect(spatialMove([], "r1c1", "ArrowRight")).toBeUndefined();
  });

  it("sends Home and End to the ends of the current row", () => {
    const cells = grid();
    expect(spatialMove(cells, "r1c1", "Home")).toBe("r1c0");
    expect(spatialMove(cells, "r1c1", "End")).toBe("r1c2");
    expect(spatialMove(cells, "r2c1", "Home")).toBe("r2c0");
    expect(spatialMove(cells, "r0c1", "End")).toBe("r0c2");
  });

  it("has no Home or End on a single-column list, because the row holds one item", () => {
    const column = [at("a", 0, 0), at("b", 0, 40), at("c", 0, 80)];
    expect(spatialMove(column, "b", "Home")).toBeUndefined();
    expect(spatialMove(column, "b", "End")).toBeUndefined();
  });

  it("widens the row with the row option, for items of different heights", () => {
    // Same row, but the middle item's centre sits 10px lower.
    const row: SpatialCandidate[] = [
      { id: "left", rect: { x: 0, y: 0, width: 40, height: 40 } },
      { id: "middle", rect: { x: 60, y: 10, width: 40, height: 40 } },
      { id: "right", rect: { x: 120, y: 0, width: 40, height: 40 } },
    ];
    expect(spatialMove(row, "middle", "Home")).toBeUndefined();
    expect(spatialMove(row, "middle", "Home", { row: 20 })).toBe("left");
    expect(spatialMove(row, "middle", "End", { row: 20 })).toBe("right");
  });

  it("swaps Left and Right under rtl and leaves the vertical axis alone", () => {
    const cells = grid();
    expect(spatialMove(cells, "r1c1", "ArrowLeft", { rtl: true })).toBe("r1c2");
    expect(spatialMove(cells, "r1c1", "ArrowRight", { rtl: true })).toBe("r1c0");
    expect(spatialMove(cells, "r1c1", "ArrowUp", { rtl: true })).toBe("r0c1");
    expect(spatialMove(cells, "r1c1", "ArrowDown", { rtl: true })).toBe("r2c1");
  });

  it("puts Home at the right end of a row under rtl, because that is the start of reading", () => {
    const cells = grid();
    expect(spatialMove(cells, "r1c1", "Home", { rtl: true })).toBe("r1c2");
    expect(spatialMove(cells, "r1c1", "End", { rtl: true })).toBe("r1c0");
  });

  it("skips disabled candidates for arrows and for Home/End", () => {
    const cells = grid();
    // The nearest cell to the right is disabled, so the candidates on the rows
    // above and below compete; row-major order puts r0c2 first, and their scores
    // tie.
    const noRight = cells.filter((candidate) => candidate.id !== "r1c2");
    expect(spatialMove(noRight, "r1c1", "ArrowRight")).toBe("r0c2");
    expect(
      spatialMove(cells, "r1c1", "ArrowRight", { predicate: (candidate) => candidate.id !== "r1c2" }),
    ).toBe("r0c2");
    // Home and End only look towards the end they name, so a disabled end means
    // no move rather than a jump to the other end of the row.
    expect(
      spatialMove(cells, "r1c1", "End", { predicate: (candidate) => candidate.id !== "r1c2" }),
    ).toBeUndefined();
    expect(
      spatialMove(cells, "r1c2", "Home", { predicate: (candidate) => candidate.id !== "r1c0" }),
    ).toBe("r1c1");
    expect(
      spatialMove(cells, "r1c1", "Home", { predicate: (candidate) => candidate.id !== "r1c0" }),
    ).toBeUndefined();
  });
});
