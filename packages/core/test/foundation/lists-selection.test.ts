import { describe, expect, it } from "vite-plus/test";
import {
  emptySelection,
  extendSelection,
  selectAllIn,
  selectRow,
  selectionHas,
  selectionOf,
  toggleRangeIn,
  toggleRow,
  withoutRow,
} from "../../src/foundation/lists/selection";
import { groupItems, sectionItems } from "../../src/foundation/lists/grouping";
import type { Selection } from "../../src/foundation/lists/index";

const order = ["a", "b", "c", "d", "e"];

describe("selectionOf", () => {
  it("copies the ids it is given", () => {
    const ids = ["a", "b"];
    const selection = selectionOf(ids, "a");
    ids.push("c");
    expect(selection).toEqual({ ids: ["a", "b"], anchor: "a" });
  });

  it("starts empty when asked for nothing", () => {
    expect(emptySelection).toEqual({ ids: [], anchor: null });
  });
});

describe("selectionHas", () => {
  it("answers whether an id is chosen", () => {
    const selection = selectionOf(["a", "b"]);
    expect(selectionHas(selection, "a")).toBe(true);
    expect(selectionHas(selection, "z")).toBe(false);
    expect(selectionHas(emptySelection, "a")).toBe(false);
  });
});

describe("selectRow", () => {
  it("replaces the selection in a single-select list", () => {
    const first = selectRow(emptySelection, "a");
    expect(first).toEqual({ ids: ["a"], anchor: "a" });
    expect(selectRow(first, "b")).toEqual({ ids: ["b"], anchor: "b" });
  });

  it("adds to a multi-select selection without duplicating", () => {
    const one = selectRow(emptySelection, "a", "multiple");
    const two = selectRow(one, "b", "multiple");
    expect(two).toEqual({ ids: ["a", "b"], anchor: "b" });
    expect(selectRow(two, "a", "multiple")).toEqual({ ids: ["a", "b"], anchor: "a" });
  });

  it("keeps the order the rows were chosen in", () => {
    const selection = selectRow(selectRow(emptySelection, "c", "multiple"), "a", "multiple");
    expect(selection.ids).toEqual(["c", "a"]);
  });
});

describe("toggleRow", () => {
  it("adds an unchosen row and removes a chosen one", () => {
    const added = toggleRow(emptySelection, "a");
    expect(added).toEqual({ ids: ["a"], anchor: "a" });
    expect(toggleRow(added, "a")).toEqual({ ids: [], anchor: "a" });
  });

  it("leaves the other rows where they were", () => {
    const selection: Selection = { ids: ["a", "b", "c"], anchor: "a" };
    expect(toggleRow(selection, "b")).toEqual({ ids: ["a", "c"], anchor: "b" });
  });
});

describe("extendSelection", () => {
  it("takes every row between the anchor and the target, either way", () => {
    const from = selectionOf(["a"], "a");
    expect(extendSelection(from, order, "c")).toEqual({ ids: ["a", "b", "c"], anchor: "a" });
    expect(extendSelection(selectionOf(["c"], "c"), order, "a")).toEqual({
      ids: ["a", "b", "c"],
      anchor: "c",
    });
  });

  it("keeps the anchor, so a second shift-press redraws from the same place", () => {
    const once = extendSelection(selectionOf(["a"], "a"), order, "c");
    expect(extendSelection(once, order, "e")).toEqual({ ids: ["a", "b", "c", "d", "e"], anchor: "a" });
  });

  it("starts from the first chosen row when there is no anchor", () => {
    expect(extendSelection({ ids: ["b"], anchor: null }, order, "d")).toEqual({
      ids: ["b", "c", "d"],
      anchor: "b",
    });
  });

  it("makes the first shift-press a plain selection when nothing is chosen", () => {
    expect(extendSelection(emptySelection, order, "c")).toEqual({ ids: ["c"], anchor: "c" });
  });

  it("falls back to the first chosen row when the anchor was filtered out", () => {
    expect(extendSelection({ ids: ["c"], anchor: "gone" }, order, "e")).toEqual({
      ids: ["c", "d", "e"],
      anchor: "c",
    });
  });

  it("collapses to the target when the target is not in the order", () => {
    expect(extendSelection(selectionOf(["a"], "a"), order, "z")).toEqual({ ids: ["z"], anchor: "z" });
  });

  it("changes nothing when the list shows nothing", () => {
    const selection = selectionOf(["a"], "a");
    expect(extendSelection(selection, [], "b")).toBe(selection);
  });
});

describe("toggleRangeIn", () => {
  it("unions a forward range without removing rows outside it", () => {
    const selection: Selection = { ids: ["e"], anchor: "a" };
    expect(toggleRangeIn(selection, order, "c", true)).toEqual({
      ids: ["e", "a", "b", "c"],
      anchor: "c",
    });
  });

  it("unions a reverse range in display order", () => {
    const selection: Selection = { ids: [], anchor: "d" };
    expect(toggleRangeIn(selection, order, "b", true)).toEqual({
      ids: ["b", "c", "d"],
      anchor: "b",
    });
  });

  it("does not duplicate rows already inside the range", () => {
    const selection: Selection = { ids: ["x", "b"], anchor: "a" };
    expect(toggleRangeIn(selection, order, "c", true)).toEqual({
      ids: ["x", "b", "a", "c"],
      anchor: "c",
    });
  });

  it("subtracts only the range and keeps outside rows", () => {
    const selection: Selection = { ids: ["x", "a", "b", "c", "e"], anchor: "a" };
    expect(toggleRangeIn(selection, order, "c", false)).toEqual({
      ids: ["x", "e"],
      anchor: "c",
    });
  });

  it("uses the first visible chosen row when the anchor is missing", () => {
    const selection: Selection = { ids: ["e", "c"], anchor: "gone" };
    expect(toggleRangeIn(selection, order, "e", true)).toEqual({
      ids: ["e", "c", "d"],
      anchor: "e",
    });
  });

  it("adds or removes only the target when the target is outside the order", () => {
    expect(toggleRangeIn(selectionOf(["a"], "a"), order, "z", true)).toEqual({
      ids: ["a", "z"],
      anchor: "z",
    });
    expect(toggleRangeIn(selectionOf(["a", "z"], "a"), order, "z", false)).toEqual({
      ids: ["a"],
      anchor: "z",
    });
  });

  it("adds or removes only the target when the list shows nothing", () => {
    expect(toggleRangeIn(selectionOf(["a"], "a"), [], "b", true)).toEqual({
      ids: ["a", "b"],
      anchor: "b",
    });
    expect(toggleRangeIn(selectionOf(["a", "b"], "a"), [], "b", false)).toEqual({
      ids: ["a"],
      anchor: "b",
    });
  });
});

describe("selectAllIn", () => {
  it("adds every row the filter left, after the ones already chosen", () => {
    expect(selectAllIn(selectionOf(["x"], "x"), ["a", "b"])).toEqual({
      ids: ["x", "a", "b"],
      anchor: "x",
    });
  });

  it("removes them all once they are all chosen, leaving the rest", () => {
    const selection: Selection = { ids: ["a", "x", "b"], anchor: "b" };
    expect(selectAllIn(selection, ["a", "b"])).toEqual({ ids: ["x"], anchor: "x" });
  });

  it("leaves the anchor alone when it was not among the removed rows", () => {
    expect(selectAllIn({ ids: ["x", "a"], anchor: "x" }, ["a"])).toEqual({
      ids: ["x"],
      anchor: "x",
    });
  });

  it("changes nothing when the filter left nothing", () => {
    const selection = selectionOf(["a"], "a");
    expect(selectAllIn(selection, [])).toBe(selection);
  });

  it("does not duplicate a row that was chosen before the filter", () => {
    expect(selectAllIn(selectionOf(["a"], "a"), ["a", "b"])).toEqual({
      ids: ["a", "b"],
      anchor: "a",
    });
  });
});

describe("withoutRow", () => {
  it("removes one row", () => {
    expect(withoutRow({ ids: ["a", "b"], anchor: "b" }, "a")).toEqual({
      ids: ["b"],
      anchor: "b",
    });
  });

  it("moves the anchor to the first row left when the anchor itself goes", () => {
    expect(withoutRow({ ids: ["a", "b", "c"], anchor: "b" }, "b")).toEqual({
      ids: ["a", "c"],
      anchor: "a",
    });
  });

  it("answers the same selection when the row was not chosen", () => {
    const selection = selectionOf(["a"], "a");
    expect(withoutRow(selection, "z")).toBe(selection);
  });
});

interface Grouped {
  readonly name: string;
  readonly group: string | undefined;
}

const named: readonly Grouped[] = [
  { name: "one", group: "a" },
  { name: "two", group: "b" },
  { name: "three", group: "a" },
  { name: "four", group: "b" },
];

describe("groupItems", () => {
  it("buckets rows under their group, groups in first-seen order", () => {
    const groups = groupItems(named, (row) => row.group ?? "");
    expect(groups.map((group) => group.key)).toEqual(["a", "b"]);
    expect(groups[0]?.items.map((row) => row.name)).toEqual(["one", "three"]);
    expect(groups[1]?.items.map((row) => row.name)).toEqual(["two", "four"]);
  });

  it("follows the display order the host asked for, then the rest", () => {
    const groups = groupItems(named, (row) => row.group ?? "", { order: ["b"] });
    expect(groups.map((group) => group.key)).toEqual(["b", "a"]);
  });

  it("drops a group with no rows, and ignores a repeated key", () => {
    const groups = groupItems(named, (row) => row.group ?? "", {
      order: ["gone", "a", "a"],
    });
    expect(groups.map((group) => group.key)).toEqual(["a", "b"]);
  });

  it("answers nothing for an empty list", () => {
    expect(groupItems([], (row: Grouped) => row.group ?? "")).toEqual([]);
  });
});

describe("sectionItems", () => {
  it("keeps the data's order and starts a run when the heading changes", () => {
    const sections = sectionItems(named, (row) => row.group);
    expect(sections.map((section) => section.group)).toEqual(["a", "b", "a", "b"]);
    expect(sections.map((section) => section.items.map((row) => row.name))).toEqual([
      ["one"],
      ["two"],
      ["three"],
      ["four"],
    ]);
  });

  it("keeps consecutive ungrouped rows together as their own run", () => {
    const rows: readonly Grouped[] = [
      { name: "one", group: undefined },
      { name: "two", group: undefined },
      { name: "three", group: "a" },
      { name: "four", group: undefined },
    ];
    const sections = sectionItems(rows, (row) => row.group);
    expect(sections.map((section) => section.group)).toEqual([undefined, "a", undefined]);
    expect(sections[0]?.items.map((row) => row.name)).toEqual(["one", "two"]);
  });

  it("answers nothing for an empty list", () => {
    expect(sectionItems([], (row: Grouped) => row.group)).toEqual([]);
  });
});
