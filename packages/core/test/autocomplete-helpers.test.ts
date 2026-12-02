import { describe, expect, it } from "vite-plus/test";
import {
  autocompleteItemValues,
  autocompleteLoopStep,
  autocompleteSections,
  matchSegments,
} from "../src/index";
import type { AutocompleteItem } from "../src/index";

describe("matchSegments", () => {
  it("splits around the first case-insensitive occurrence", () => {
    expect(matchSegments("Blueberry", "BER")).toEqual([
      { text: "Blue", match: false },
      { text: "ber", match: true },
      { text: "ry", match: false },
    ]);
  });

  it("is one unmatched segment for an empty query or no occurrence", () => {
    expect(matchSegments("Apple", "  ")).toEqual([{ text: "Apple", match: false }]);
    expect(matchSegments("Apple", "kiwi")).toEqual([{ text: "Apple", match: false }]);
  });
});

const items: AutocompleteItem[] = [
  "Recent",
  { type: "separator" },
  { type: "group", label: "Tree fruits", items: ["Apple", "Pear"] },
  { type: "separator" },
  { type: "group", label: "Berries", items: ["Blueberry"] },
];

describe("autocomplete items", () => {
  it("flattens groups into the primitive's options", () => {
    expect(autocompleteItemValues(items)).toEqual(["Recent", "Apple", "Pear", "Blueberry"]);
  });

  it("lays visible suggestions out by group with their visible index", () => {
    expect(autocompleteSections(items, ["Apple", "Pear", "Blueberry"])).toEqual([
      { kind: "group", label: "Tree fruits", rows: [{ option: "Apple", index: 0 }, { option: "Pear", index: 1 }] },
      { kind: "separator" },
      { kind: "group", label: "Berries", rows: [{ option: "Blueberry", index: 2 }] },
    ]);
  });

  it("drops emptied groups and dangling separators", () => {
    expect(autocompleteSections(items, ["Pear"])).toEqual([
      { kind: "group", label: "Tree fruits", rows: [{ option: "Pear", index: 0 }] },
    ]);
  });
});

describe("autocompleteLoopStep", () => {
  const visible = ["a", "b", "c"];

  it("wraps past either end", () => {
    expect(autocompleteLoopStep("ArrowDown", visible, "c")).toBe("first");
    expect(autocompleteLoopStep("ArrowUp", visible, "a")).toBe("last");
  });

  it("leaves every other step to the primitive", () => {
    expect(autocompleteLoopStep("ArrowDown", visible, "b")).toBeUndefined();
    expect(autocompleteLoopStep("ArrowUp", visible, undefined)).toBeUndefined();
    expect(autocompleteLoopStep("ArrowDown", [], undefined)).toBeUndefined();
  });
});
