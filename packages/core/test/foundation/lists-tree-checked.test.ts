import { describe, expect, it } from "vite-plus/test";
import { treeCollection } from "../../src/foundation/lists/tree-collection";
import { treeChecked, treeToggleChecked } from "../../src/foundation/lists/tree-checked";
import type { TreeCheck } from "../../src/foundation/lists/tree-checked";

interface TestNode {
  readonly id: string;
  readonly label: string;
  readonly children?: readonly TestNode[];
  readonly disabled?: boolean;
}

const items = (): TestNode[] => [
  {
    id: "root",
    label: "root",
    children: [
      {
        id: "a",
        label: "a",
        children: [
          { id: "a1", label: "a1" },
          { id: "a2", label: "a2" },
        ],
      },
      { id: "b", label: "b", children: [{ id: "b1", label: "b1" }] },
    ],
  },
  { id: "c", label: "c" },
  { id: "d", label: "d", disabled: true, children: [{ id: "d1", label: "d1" }] },
  { id: "e", label: "e", children: [] },
];

const collection = treeCollection(items());
const statesOf = (value: readonly string[]): ReadonlyMap<string, TreeCheck> =>
  treeChecked(collection, value);
const stateOf = (value: readonly string[], id: string): TreeCheck =>
  treeChecked(collection, value).get(id) ?? false;

describe("treeChecked", () => {
  it("answers for every node, unchecked when nothing is checked", () => {
    const states = statesOf([]);
    expect(states.size).toBe(collection.nodes.length);
    expect([...states.values()]).toEqual(new Array(collection.nodes.length).fill(false));
  });

  it("derives a branch from its descendants", () => {
    expect(stateOf(["a1"], "a1")).toBe(true);
    expect(stateOf(["a1"], "a2")).toBe(false);
    expect(stateOf(["a1"], "a")).toBe("mixed");
    expect(stateOf(["a1"], "root")).toBe("mixed");
    expect(stateOf(["a1"], "b")).toBe(false);
    expect(stateOf(["a1", "a2"], "a")).toBe(true);
    expect(stateOf(["a1", "a2"], "root")).toBe("mixed");
    expect(stateOf(["a1", "a2", "b1"], "root")).toBe(true);
    expect(stateOf(["a1", "a2", "b1"], "b")).toBe(true);
    expect(stateOf(["a1", "b1"], "root")).toBe("mixed");
  });

  it("reads a branch id in the value as everything under it", () => {
    expect(stateOf(["a"], "a1")).toBe(true);
    expect(stateOf(["a"], "a2")).toBe(true);
    expect(stateOf(["a"], "a")).toBe(true);
    expect(stateOf(["a"], "root")).toBe("mixed");
    expect(stateOf(["root"], "root")).toBe(true);
  });

  it("ignores an id the tree does not have, and a duplicate", () => {
    expect(statesOf(["missing"]).size).toBe(collection.nodes.length);
    expect(stateOf(["missing"], "root")).toBe(false);
    expect(stateOf(["a1", "a1"], "a")).toBe("mixed");
    expect(stateOf(["a1", "a1", "a2"], "a")).toBe(true);
  });

  it("checks a leaf of a disabled branch as no leaf at all", () => {
    expect(stateOf(["d1"], "d1")).toBe(false);
    expect(stateOf(["d1"], "d")).toBe(false);
    // The refused leaf is not part of the fraction, so the branch is checked.
    expect(stateOf(["a1", "a2", "b1", "d1"], "root")).toBe(true);
  });

  it("reads a branch with no children as a leaf of its own", () => {
    expect(stateOf(["e"], "e")).toBe(true);
    expect(stateOf(["e"], "root")).toBe(false);
  });

  it("asks a custom policy which leaves it may check", () => {
    const all = treeChecked(collection, ["d1"], { checkable: () => true });
    expect(all.get("d1")).toBe(true);
    expect(all.get("d")).toBe(true);
    // Excluding a2 makes a's checkable leaves a1 alone, so a is checked, not mixed.
    const withoutA2 = treeChecked(collection, ["a1"], { checkable: (id) => id !== "a2" });
    expect(withoutA2.get("a")).toBe(true);
    expect(withoutA2.get("root")).toBe("mixed");
  });

  it("sees a subtree whether or not it is drawn", () => {
    // No expanded ids are involved: a checked leaf deep in a closed branch still counts.
    expect(stateOf(["b1"], "root")).toBe("mixed");
  });
});

describe("treeToggleChecked", () => {
  const toggle = (value: readonly string[], id: string, checkable?: (id: string) => boolean) =>
    checkable === undefined
      ? treeToggleChecked(collection, value, id)
      : treeToggleChecked(collection, value, id, { checkable });

  it("checks a leaf and unchecks it again", () => {
    expect(toggle([], "a1")).toEqual(["a1"]);
    expect(toggle(["a1"], "a1")).toEqual([]);
  });

  it("checks every checkable leaf under a branch", () => {
    expect(toggle([], "a")).toEqual(["a1", "a2"]);
    expect(toggle([], "root")).toEqual(["a1", "a2", "b1"]);
    expect(toggle([], "e")).toEqual(["e"]);
  });

  it("completes a mixed branch instead of clearing it", () => {
    expect(toggle(["a1"], "a")).toEqual(["a1", "a2"]);
    expect(stateOf(toggle(["a1"], "a"), "a")).toBe(true);
  });

  it("clears a fully checked branch", () => {
    expect(toggle(["a1", "a2"], "a")).toEqual([]);
    expect(toggle(["a1", "a2", "b1"], "root")).toEqual([]);
  });

  it("makes a checked parent partial when one child is unchecked", () => {
    const partial = toggle(["a1", "a2", "b1"], "a1");
    expect(partial).toEqual(["a2", "b1"]);
    expect(stateOf(partial, "a")).toBe("mixed");
    expect(stateOf(partial, "root")).toBe("mixed");
    expect(stateOf(partial, "b")).toBe(true);
  });

  it("returns the value in tree order however it was pressed", () => {
    expect(toggle(["b1"], "root")).toEqual(["a1", "a2", "b1"]);
    expect(toggle(["b1", "a1"], "root")).toEqual(["a1", "a2", "b1"]);
    // A value written as a branch id comes back as leaves.
    expect(toggle(["a"], "a1")).toEqual(["a2"]);
  });

  it("leaves a node with nothing checkable under it alone, by reference", () => {
    const value: readonly string[] = ["a1"];
    expect(toggle(value, "d1")).toBe(value);
    expect(toggle(value, "d")).toBe(value);
    expect(toggle(value, "missing")).toBe(value);
    expect(toggle(value, "a2", (id) => id !== "a2")).toBe(value);
  });

  it("keeps a custom policy's refusals", () => {
    const onlyA2 = (id: string) => id === "a2";
    expect(toggle([], "a", onlyA2)).toEqual(["a2"]);
    // Read with the same policy: a's only checkable leaf is checked, so a is checked.
    expect(treeChecked(collection, ["a2"], { checkable: onlyA2 }).get("a")).toBe(true);
  });

  it("checking a branch whose leaves are partly checked leaves it checked", () => {
    const value = toggle(["a1"], "root");
    expect(value).toEqual(["a1", "a2", "b1"]);
    expect(stateOf(value, "root")).toBe(true);
  });
});
