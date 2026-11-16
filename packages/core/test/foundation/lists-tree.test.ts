import { describe, expect, it } from "vite-plus/test";
import {
  treeCollapse,
  treeCollection,
  treeExpand,
  treeIntent,
  treeMove,
  treeRows,
  treeToggle,
  treeWindow,
} from "../../src/foundation/lists/tree-collection";
import type { TreeData } from "../../src/foundation/lists/tree-collection";

/** A host's own node shape: children are its own type, and the label is its own field. */
interface TestNode {
  readonly id: string;
  readonly label: string;
  readonly children?: readonly TestNode[];
  readonly disabled?: boolean;
}

const items = (): TestNode[] => [
  {
    id: "src",
    label: "src",
    children: [
      {
        id: "src/index.ts",
        label: "index.ts",
        children: [{ id: "src/index.test.ts", label: "index.test.ts" }],
      },
      { id: "src/util.ts", label: "util.ts" },
    ],
  },
  { id: "docs", label: "docs", children: [] },
  { id: "README.md", label: "README.md" },
  { id: "off", label: "off", disabled: true, children: [{ id: "off/a", label: "a" }] },
];

const data = items();
const collection = treeCollection(data);
const idsOf = (rows: readonly { readonly id: string }[]): string[] => rows.map((row) => row.id);

describe("treeCollection", () => {
  it("lists every node parents first, in declared order", () => {
    expect(idsOf(collection.nodes)).toEqual([
      "src",
      "src/index.ts",
      "src/index.test.ts",
      "src/util.ts",
      "docs",
      "README.md",
      "off",
      "off/a",
    ]);
    expect(idsOf(collection.roots)).toEqual(["src", "docs", "README.md", "off"]);
  });

  it("answers every link the tree is asked for", () => {
    expect(collection.parentOf.get("src")).toBeNull();
    expect(collection.parentOf.get("src/index.test.ts")).toBe("src/index.ts");
    expect(collection.parentOf.get("missing")).toBeUndefined();
    expect(idsOf(collection.childrenOf.get("src") ?? [])).toEqual([
      "src/index.ts",
      "src/util.ts",
    ]);
    expect(collection.childrenOf.get("README.md")).toEqual([]);
    expect(collection.depthOf.get("src")).toBe(1);
    expect(collection.depthOf.get("src/index.ts")).toBe(2);
    expect(collection.depthOf.get("src/index.test.ts")).toBe(3);
    expect(collection.expandableOf.get("src")).toBe(true);
    expect(collection.expandableOf.get("docs")).toBe(true);
    expect(collection.expandableOf.get("README.md")).toBe(false);
    expect(collection.nodeOf.get("src")).toBe(data[0]);
    expect(collection.nodeOf.get("README.md")).toBe(data[2]);
  });

  it("inherits disabled down the subtree", () => {
    expect(collection.disabledOf.get("off")).toBe(true);
    expect(collection.disabledOf.get("off/a")).toBe(true);
    expect(collection.disabledOf.get("src")).toBe(false);
    expect(collection.disabledOf.get("missing")).toBeUndefined();
  });

  it("keeps the first node with an id and drops the later one", () => {
    const duplicate = treeCollection<TestNode>([
      { id: "a", label: "a", children: [{ id: "b", label: "first" }] },
      { id: "b", label: "second" },
    ]);
    expect(idsOf(duplicate.nodes)).toEqual(["a", "b"]);
    expect(idsOf(duplicate.roots)).toEqual(["a"]);
    expect(duplicate.parentOf.get("b")).toBe("a");
    expect(duplicate.nodeOf.get("b")?.label).toBe("first");
    expect(idsOf(duplicate.childrenOf.get("a") ?? [])).toEqual(["b"]);
  });

  it("reads an empty tree as no nodes and no roots", () => {
    const empty = treeCollection<TestNode>([]);
    expect(empty.nodes).toEqual([]);
    expect(empty.roots).toEqual([]);
    expect(empty.parentOf.size).toBe(0);
  });
});

describe("treeRows", () => {
  it("draws the roots when nothing is open", () => {
    const rows = treeRows(collection, []);
    expect(idsOf(rows)).toEqual(["src", "docs", "README.md", "off"]);
    expect(rows.map((row) => row.depth)).toEqual([1, 1, 1, 1]);
    expect(rows.map((row) => row.expandable)).toEqual([true, true, false, true]);
    expect(rows.map((row) => row.expanded)).toEqual([false, false, false, false]);
    expect(rows.map((row) => row.disabled)).toEqual([false, false, false, true]);
    expect(rows.map((row) => row.index)).toEqual([0, 1, 2, 3]);
    expect(rows[0]?.parentId).toBeNull();
    expect(rows[0]?.node).toBe(data[0]);
  });

  it("draws the children of the open branches, to any depth", () => {
    expect(idsOf(treeRows(collection, ["src"]))).toEqual([
      "src",
      "src/index.ts",
      "src/util.ts",
      "docs",
      "README.md",
      "off",
    ]);
    const deep = treeRows(collection, ["src", "src/index.ts"]);
    expect(idsOf(deep)).toEqual([
      "src",
      "src/index.ts",
      "src/index.test.ts",
      "src/util.ts",
      "docs",
      "README.md",
      "off",
    ]);
    expect(deep.map((row) => row.depth)).toEqual([1, 2, 3, 2, 1, 1, 1]);
    expect(deep[2]?.parentId).toBe("src/index.ts");
  });

  it("ignores an open id that has nothing to open", () => {
    expect(idsOf(treeRows(collection, ["README.md"]))).toEqual(idsOf(treeRows(collection, [])));
    expect(idsOf(treeRows(collection, ["missing"]))).toEqual(idsOf(treeRows(collection, [])));
  });

  it("draws the children of a disabled branch, disabled with it", () => {
    const rows = treeRows(collection, ["off"]);
    expect(idsOf(rows)).toEqual(["src", "docs", "README.md", "off", "off/a"]);
    expect(rows[4]?.disabled).toBe(true);
  });

  it("answers fresh rows for every call, so a renderer can compare them", () => {
    expect(treeRows(collection, [])).not.toBe(treeRows(collection, []));
  });
});

describe("expand and collapse", () => {
  it("opens a node and every ancestor with it, outermost first", () => {
    expect(treeExpand(collection, [], "src/index.test.ts")).toEqual([
      "src",
      "src/index.ts",
      "src/index.test.ts",
    ]);
    expect(treeExpand(collection, [], "src/index.ts")).toEqual(["src", "src/index.ts"]);
    expect(treeExpand(collection, ["docs"], "src/util.ts")).toEqual([
      "docs",
      "src",
      "src/util.ts",
    ]);
  });

  it("returns the same set, by reference, when the node is already open", () => {
    const expanded = ["src", "src/index.ts"];
    expect(treeExpand(collection, expanded, "src/index.ts")).toBe(expanded);
    expect(treeExpand(collection, expanded, "src")).toBe(expanded);
    expect(treeExpand(collection, expanded, "missing")).toBe(expanded);
  });

  it("opens a root on its own", () => {
    expect(treeExpand(collection, [], "README.md")).toEqual(["README.md"]);
  });

  it("closes only the node, keeping the branches open inside it", () => {
    expect(treeCollapse(collection, ["src", "src/index.ts"], "src")).toEqual(["src/index.ts"]);
    expect(treeCollapse(collection, ["src"], "missing")).toEqual(["src"]);
    expect(treeCollapse(collection, ["src"], "docs")).toEqual(["src"]);
  });

  it("toggles an open branch, a closed one, and nothing at all on a leaf", () => {
    expect(treeToggle(collection, [], "src")).toEqual(["src"]);
    expect(treeToggle(collection, ["src"], "src")).toEqual([]);
    // Opening a branch under closed ancestors opens the path to it.
    expect(treeToggle(collection, [], "src/index.ts")).toEqual(["src", "src/index.ts"]);
    // A leaf has no twisty, so a press on it changes nothing.
    const closed = ["docs"];
    expect(treeToggle(collection, closed, "README.md")).toBe(closed);
    expect(treeToggle(collection, closed, "src/util.ts")).toBe(closed);
    expect(treeToggle(collection, closed, "missing")).toBe(closed);
  });
});

describe("the visible-row window", () => {
  const rows = treeRows(collection, ["src", "src/index.ts"]);

  it("windows the rows with the list window's arithmetic", () => {
    expect(treeWindow(rows, { scroll: 0, viewport: 100, size: 30 })).toEqual({
      window: { start: 0, end: 5, offset: 0, total: 210 },
      rows: rows.slice(0, 5),
    });
    expect(treeWindow(rows, { scroll: 60, viewport: 100, size: 30 })).toEqual({
      window: { start: 1, end: 7, offset: 30, total: 210 },
      rows: rows.slice(1, 7),
    });
  });

  it("adds no overscan for an overscan of none", () => {
    expect(treeWindow(rows, { scroll: 0, viewport: 100, size: 30, overscan: 0 }).window).toEqual({
      start: 0,
      end: 4,
      offset: 0,
      total: 210,
    });
  });

  it("reads a per-row size", () => {
    const even = treeWindow(rows, {
      scroll: 0,
      viewport: 100,
      size: (index) => (index < 3 ? 50 : 10),
    });
    expect(even.window.total).toBe(3 * 50 + 4 * 10);
    expect(even.rows).toHaveLength(3);
  });

  it("answers no rows for no rows", () => {
    expect(treeWindow([], { scroll: 0, viewport: 100, size: 30 })).toEqual({
      window: { start: 0, end: 0, offset: 0, total: 0 },
      rows: [],
    });
  });
});

describe("treeMove", () => {
  const rows = treeRows(collection, ["src", "src/index.ts"]);

  it("moves one drawn row at a time", () => {
    expect(treeMove(rows, "src", "next")).toBe("src/index.ts");
    expect(treeMove(rows, "src/index.test.ts", "next")).toBe("src/util.ts");
    expect(treeMove(rows, "src/util.ts", "previous")).toBe("src/index.test.ts");
    expect(treeMove(rows, "docs", "previous")).toBe("src/util.ts");
  });

  it("stays put at an end rather than clearing the cursor", () => {
    expect(treeMove(rows, "README.md", "next")).toBe("README.md");
    expect(treeMove(rows, "src", "previous")).toBe("src");
  });

  it("starts at the near end when there is no cursor or its row is gone", () => {
    expect(treeMove(rows, null, "next")).toBe("src");
    expect(treeMove(rows, null, "previous")).toBe("README.md");
    expect(treeMove(rows, null, "first")).toBe("src");
    expect(treeMove(rows, null, "last")).toBe("README.md");
    // A row that exists in the data but is not drawn — its parent is collapsed.
    expect(treeMove(rows, "off/a", "next")).toBe("src");
    expect(treeMove(rows, "off/a", "previous")).toBe("README.md");
  });

  it("climbs to the parent and enters the first child", () => {
    expect(treeMove(rows, "src/index.test.ts", "parent")).toBe("src/index.ts");
    expect(treeMove(rows, "src", "parent")).toBeNull();
    expect(treeMove(rows, null, "parent")).toBeNull();
    expect(treeMove(rows, "src", "first-child")).toBe("src/index.ts");
    expect(treeMove(rows, "src/index.ts", "first-child")).toBe("src/index.test.ts");
    expect(treeMove(rows, "src/util.ts", "first-child")).toBeNull();
    expect(treeMove(rows, "docs", "first-child")).toBeNull();
  });

  it("steps to the next or previous sibling, over a whole subtree", () => {
    expect(treeMove(rows, "src/index.ts", "next-sibling")).toBe("src/util.ts");
    expect(treeMove(rows, "src/util.ts", "next-sibling")).toBeNull();
    expect(treeMove(rows, "src/index.test.ts", "next-sibling")).toBeNull();
    expect(treeMove(rows, "src", "next-sibling")).toBe("docs");
    expect(treeMove(rows, "src/util.ts", "previous-sibling")).toBe("src/index.ts");
    expect(treeMove(rows, "src/index.ts", "previous-sibling")).toBeNull();
    expect(treeMove(rows, "docs", "previous-sibling")).toBe("src");
    expect(treeMove(rows, null, "next-sibling")).toBeNull();
  });

  it("steps over a disabled row", () => {
    const small = treeRows(
      treeCollection<TestNode>([
        { id: "a", label: "a", disabled: true },
        { id: "b", label: "b" },
      ]),
      [],
    );
    expect(treeMove(small, null, "next")).toBe("b");
    expect(treeMove(small, null, "first")).toBe("b");
    expect(treeMove(small, "b", "previous")).toBe("b");
  });
});

describe("treeIntent", () => {
  const rows = treeRows(collection, ["src"]);

  it("moves the cursor with the four arrows and the two ends", () => {
    expect(treeIntent(rows, "src", "ArrowDown")).toEqual({ kind: "focus", id: "src/index.ts" });
    expect(treeIntent(rows, "src/index.ts", "ArrowUp")).toEqual({ kind: "focus", id: "src" });
    expect(treeIntent(rows, null, "ArrowDown")).toEqual({ kind: "focus", id: "src" });
    expect(treeIntent(rows, null, "ArrowUp")).toEqual({ kind: "focus", id: "README.md" });
    expect(treeIntent(rows, "src/util.ts", "Home")).toEqual({ kind: "focus", id: "src" });
    expect(treeIntent(rows, "src", "End")).toEqual({ kind: "focus", id: "README.md" });
  });

  it("opens a closed branch and enters an open one", () => {
    expect(treeIntent(rows, "docs", "ArrowRight")).toEqual({ kind: "expand", id: "docs" });
    expect(treeIntent(rows, "src/index.ts", "ArrowRight")).toEqual({
      kind: "expand",
      id: "src/index.ts",
    });
    expect(treeIntent(rows, "src", "ArrowRight")).toEqual({ kind: "focus", id: "src/index.ts" });
    expect(treeIntent(rows, "src/util.ts", "ArrowRight")).toBeNull();
    expect(treeIntent(rows, "README.md", "ArrowRight")).toBeNull();
  });

  it("closes an open branch and climbs out of a closed one", () => {
    expect(treeIntent(rows, "src", "ArrowLeft")).toEqual({ kind: "collapse", id: "src" });
    expect(treeIntent(rows, "src/index.ts", "ArrowLeft")).toEqual({ kind: "focus", id: "src" });
    expect(treeIntent(rows, "src/util.ts", "ArrowLeft")).toEqual({ kind: "focus", id: "src" });
    expect(treeIntent(rows, "README.md", "ArrowLeft")).toBeNull();
    expect(treeIntent(rows, "docs", "ArrowLeft")).toBeNull();
  });

  it("activates on Enter and Space", () => {
    expect(treeIntent(rows, "src", "Enter")).toEqual({ kind: "activate" });
    expect(treeIntent(rows, "src", " ")).toEqual({ kind: "activate" });
    expect(treeIntent(rows, "src", "Spacebar")).toEqual({ kind: "activate" });
  });

  it("has no opinion about a key it does not own", () => {
    expect(treeIntent(rows, "src", "Tab")).toBeNull();
    expect(treeIntent(rows, "src", "Escape")).toBeNull();
    expect(treeIntent(rows, "src", "a")).toBeNull();
  });

  it("answers nothing for a cursor that is not drawn", () => {
    expect(treeIntent(rows, "src/index.test.ts", "ArrowRight")).toBeNull();
    expect(treeIntent(rows, "src/index.test.ts", "ArrowLeft")).toBeNull();
    expect(treeIntent(rows, null, "ArrowRight")).toBeNull();
  });
});

describe("the node shape", () => {
  it("accepts a node type with no extra fields", () => {
    const plain: TreeData[] = [{ id: "a", children: [{ id: "b" }] }];
    const tree = treeCollection(plain);
    expect(idsOf(tree.nodes)).toEqual(["a", "b"]);
    expect(tree.depthOf.get("b")).toBe(2);
  });
});
