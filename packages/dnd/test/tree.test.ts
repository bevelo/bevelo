import { describe, expect, it } from "vite-plus/test";
import { projectTree, subtreeEnd } from "../src/pure/tree";
import type { TreeRules } from "../src/pure/state";
import { rowsTrack } from "./drag-fixtures";

// Visible rows, with the dragged leaf "x" last: a0 b1 c2 d1 e0 x0.
const rows = [
  ["a", 0],
  ["b", 1],
  ["c", 2],
  ["d", 1],
  ["e", 0],
  ["x", 0],
] as const;
const depth = new Map<string, number>(rows);
const track = rowsTrack(rows.map(([key]) => key));
const leaf = { ids: ["x"], carried: new Set(["x"]), height: 0 };

function project(gap: number, want: number, rules: Partial<TreeRules> = {}, source = leaf) {
  return projectTree({
    track,
    rules: { indent: 24, depthOf: (key) => depth.get(key) ?? 0, ...rules },
    gap,
    want,
    source,
  });
}

describe("projectTree", () => {
  it("the first row only allows the root", () => {
    expect(project(0, 3)).toEqual({ parentId: null, before: "a", depth: 0, index: 0 });
  });

  it("clamps to one deeper than the row above", () => {
    // Gap between c (depth 2) and d (depth 1).
    expect(project(3, 9)).toEqual({ parentId: "c", before: null, depth: 3, index: 3 });
  });

  it("clamps to the depth of the row below", () => {
    expect(project(3, 0)).toEqual({ parentId: "a", before: "d", depth: 1, index: 3 });
  });

  it("the last row allows the root or one level under it", () => {
    expect(project(5, 4)).toEqual({ parentId: "e", before: null, depth: 1, index: 5 });
    expect(project(5, 0)).toEqual({ parentId: null, before: null, depth: 0, index: 5 });
  });

  it("caps depth at maxDepth minus the carried subtree's height", () => {
    const subtree = { ids: ["x"], carried: new Set(["x"]), height: 1 };
    expect(project(3, 9, { maxDepth: 2 }, subtree)).toMatchObject({ depth: 1, parentId: "a" });
    expect(project(3, 9, { maxDepth: 1 }, subtree)).toBeNull();
  });

  it("walks down to a parent canNest accepts, and is null when none does", () => {
    const notC = (parentId: string | null) => parentId !== "c";
    expect(project(3, 9, { canNest: notC })).toMatchObject({ depth: 2, parentId: "b", before: null });
    expect(project(3, 9, { canNest: (parentId) => parentId === null })).toBeNull();
    expect(project(5, 1, { canNest: (parentId) => parentId === null })).toMatchObject({ depth: 0, parentId: null });
  });

  it("passes the ids to canNest", () => {
    const seen: (readonly string[])[] = [];
    project(1, 1, { canNest: (_, ids) => (seen.push(ids), true) });
    expect(seen).toEqual([["x"]]);
  });
});

describe("subtreeEnd", () => {
  it("is one past the last deeper row", () => {
    const depthOf = (key: string) => depth.get(key) ?? 0;
    expect(subtreeEnd(track, depthOf, 0)).toBe(4);
    expect(subtreeEnd(track, depthOf, 1)).toBe(3);
    expect(subtreeEnd(track, depthOf, 2)).toBe(3);
    expect(subtreeEnd(track, depthOf, 5)).toBe(6);
  });
});
