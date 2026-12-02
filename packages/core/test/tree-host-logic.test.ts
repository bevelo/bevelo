import { describe, expect, it } from "vite-plus/test";
import {
  flattenTree,
  toggleTreeId,
  treeAncestorIds,
  treeBranchIds,
  treeFromPaths,
  treeOpenedIds,
  treeSelectionIds,
  treeSelectStep,
} from "../src";
import type { TreeItem } from "../src";

const items: TreeItem[] = [
  { id: "a", label: "A", children: [{ id: "a1", label: "A1", children: [{ id: "a1x", label: "A1x" }] }] },
  { id: "b", label: "B" },
  { id: "c", label: "C", branch: true },
];

describe("tree host logic", () => {
  it("treats a `branch` node with no children as an expandable parent", () => {
    const rows = flattenTree(items, new Set(["c"]), false);
    const c = rows.find((row) => row.item.id === "c");
    expect(c?.hasChildren).toBe(true);
    expect(c?.expanded).toBe(true);
    expect(rows.map((row) => row.item.id)).toEqual(["a", "b", "c"]);
    expect(flattenTree([{ id: "x", label: "X", children: [] }], new Set(), false)[0]?.hasChildren).toBe(false);
  });

  it.each([
    [undefined, []],
    [null, []],
    ["a", ["a"]],
    [["a", "b"], ["a", "b"]],
    [[], []],
  ] as const)("treeSelectionIds(%j) is %j", (value, expected) => {
    expect(treeSelectionIds(value)).toEqual(expected);
  });

  it.each([
    ["single", ["a"], "b", { selected: ["b"], select: true, action: true }],
    [undefined, [], "b", { selected: ["b"], select: true, action: true }],
    ["multiple", ["a"], "b", { selected: ["a", "b"], select: true, action: false }],
    ["multiple", ["a", "b"], "a", { selected: ["b"], select: true, action: false }],
    ["none", ["a"], "b", { selected: undefined, select: false, action: true }],
  ] as const)("treeSelectStep(%s, %j, %s)", (mode, selected, id, expected) => {
    expect(treeSelectStep(mode, selected, id)).toEqual(expected);
  });

  it("toggles an id in a list without mutating it", () => {
    const list = ["a"];
    expect(toggleTreeId(list, "b")).toEqual(["a", "b"]);
    expect(toggleTreeId(list, "a")).toEqual([]);
    expect(list).toEqual(["a"]);
  });

  it("lists branches depth first, including unloaded ones", () => {
    expect(treeBranchIds(items)).toEqual(["a", "a1", "c"]);
    expect(treeBranchIds([])).toEqual([]);
  });

  it("finds ancestors outermost first", () => {
    expect(treeAncestorIds(items, "a1x")).toEqual(["a", "a1"]);
    expect(treeAncestorIds(items, "b")).toEqual([]);
    expect(treeAncestorIds(items, "missing")).toEqual([]);
  });

  it("reports the ids an expansion change opened", () => {
    expect(treeOpenedIds(["a"], ["a", "b"])).toEqual(["b"]);
    expect(treeOpenedIds(["a", "b"], ["a"])).toEqual([]);
  });

  it("builds a tree from paths, sharing prefixes", () => {
    expect(treeFromPaths(["src/a.ts", "src/lib/", "README.md", "", "src/lib/b.ts"])).toEqual([
      {
        id: "src",
        label: "src",
        children: [
          { id: "src/a.ts", label: "a.ts" },
          { id: "src/lib", label: "lib", children: [{ id: "src/lib/b.ts", label: "b.ts" }] },
        ],
      },
      { id: "README.md", label: "README.md" },
    ]);
    expect(treeFromPaths([])).toEqual([]);
  });
});
