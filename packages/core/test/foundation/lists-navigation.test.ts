import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_PAGE_SIZE,
  enabledIds,
  firstEnabledId,
  lastEnabledId,
  listIntent,
  moveTarget,
  rowIndex,
} from "../../src/foundation/lists/keyboard";
import { isTypeaheadKey, typeaheadStep } from "../../src/foundation/lists/typeahead";
import type { NavigableRow, TypeaheadRow } from "../../src/foundation/lists/index";

const rows: readonly NavigableRow[] = [
  { id: "a" },
  { id: "b", disabled: true },
  { id: "c" },
  { id: "d", disabled: true },
  { id: "e" },
];

describe("listIntent", () => {
  it("maps the arrows to one row", () => {
    expect(listIntent({ key: "ArrowDown" })).toEqual({ kind: "move", step: 1 });
    expect(listIntent({ key: "ArrowUp" })).toEqual({ kind: "move", step: -1 });
  });

  it("jumps to an end with the command modifier", () => {
    expect(listIntent({ key: "ArrowDown", metaKey: true })).toEqual({ kind: "move", step: "last" });
    expect(listIntent({ key: "ArrowUp", metaKey: true })).toEqual({ kind: "move", step: "first" });
  });

  it("moves a page, default or asked for", () => {
    expect(listIntent({ key: "PageDown" })).toEqual({ kind: "move", step: DEFAULT_PAGE_SIZE });
    expect(listIntent({ key: "PageUp" }, { pageSize: 25 })).toEqual({ kind: "move", step: -25 });
  });

  it("falls back to the default page for a page size that cannot move", () => {
    expect(listIntent({ key: "PageDown" }, { pageSize: Number.NaN })).toEqual({
      kind: "move",
      step: DEFAULT_PAGE_SIZE,
    });
    expect(listIntent({ key: "PageDown" }, { pageSize: -3 })).toEqual({
      kind: "move",
      step: DEFAULT_PAGE_SIZE,
    });
    expect(listIntent({ key: "PageDown" }, { pageSize: 2.7 })).toEqual({ kind: "move", step: 2 });
  });

  it("leaves Home and End to a text field that asks for them", () => {
    expect(listIntent({ key: "Home" })).toEqual({ kind: "move", step: "first" });
    expect(listIntent({ key: "End" })).toEqual({ kind: "move", step: "last" });
    expect(listIntent({ key: "Home" }, { homeEnd: false })).toBeUndefined();
    expect(listIntent({ key: "End" }, { homeEnd: false })).toBeUndefined();
  });

  it("activates on Enter and Space, under either spelling", () => {
    expect(listIntent({ key: "Enter" })).toEqual({ kind: "activate" });
    expect(listIntent({ key: " " })).toEqual({ kind: "activate" });
    expect(listIntent({ key: "Spacebar" })).toEqual({ kind: "activate" });
  });

  it("reads the platform's Ctrl+N and Ctrl+P only where text fields have them", () => {
    expect(listIntent({ key: "n", ctrlKey: true }, { apple: true })).toEqual({ kind: "move", step: 1 });
    expect(listIntent({ key: "p", ctrlKey: true }, { apple: true })).toEqual({
      kind: "move",
      step: -1,
    });
    expect(listIntent({ key: "n", ctrlKey: true })).toBeUndefined();
    expect(listIntent({ key: "n", ctrlKey: true, shiftKey: true }, { apple: true })).toBeUndefined();
    expect(listIntent({ key: "n", ctrlKey: true, metaKey: true }, { apple: true })).toBeUndefined();
  });

  it("types a printable character, whatever case it arrives in", () => {
    expect(listIntent({ key: "n" })).toEqual({ kind: "type", text: "n" });
    expect(listIntent({ key: "N", shiftKey: true })).toEqual({ kind: "type", text: "N" });
    expect(listIntent({ key: "🎉" })).toEqual({ kind: "type", text: "🎉" });
  });

  it("says nothing about a key it does not own", () => {
    expect(listIntent({ key: "Escape" })).toBeUndefined();
    expect(listIntent({ key: "Tab" })).toBeUndefined();
    expect(listIntent({ key: "a", ctrlKey: true })).toBeUndefined();
    expect(listIntent({ key: "a", metaKey: true })).toBeUndefined();
    expect(listIntent({ key: "a", altKey: true })).toBeUndefined();
  });

  it("still moves for Alt with an arrow, because the component checks Alt first", () => {
    expect(listIntent({ key: "ArrowDown", altKey: true })).toEqual({ kind: "move", step: 1 });
  });
});

describe("moveTarget", () => {
  it("skips rows that cannot be reached", () => {
    expect(moveTarget(rows, null, 1)).toBe("a");
    expect(moveTarget(rows, "a", 1)).toBe("c");
    expect(moveTarget(rows, "c", 1)).toBe("e");
    expect(moveTarget(rows, "e", -1)).toBe("c");
  });

  it("lands on the last reachable row when stepping up from nothing", () => {
    expect(moveTarget(rows, null, -1)).toBe("e");
  });

  it("jumps to the first or last row that can be reached", () => {
    expect(moveTarget(rows, "c", "first")).toBe("a");
    expect(moveTarget(rows, "c", "last")).toBe("e");
    const disabledEnds = [{ id: "a", disabled: true }, { id: "b" }, { id: "c", disabled: true }];
    expect(moveTarget(disabledEnds, null, "first")).toBe("b");
    expect(moveTarget(disabledEnds, null, "last")).toBe("b");
  });

  it("wraps by default and clamps when asked not to", () => {
    expect(moveTarget(rows, "e", 1)).toBe("a");
    expect(moveTarget(rows, "a", -1)).toBe("e");
    expect(moveTarget(rows, "e", 1, { wrap: false })).toBe("e");
    expect(moveTarget(rows, "a", -1, { wrap: false })).toBe("a");
  });

  it("counts a page in reachable rows, not in data rows", () => {
    expect(moveTarget(rows, "a", 2)).toBe("e");
    expect(moveTarget(rows, "a", 2, { wrap: false })).toBe("e");
    expect(moveTarget(rows, "a", 3)).toBe("a");
  });

  it("landing on the same row for a step of zero", () => {
    expect(moveTarget(rows, "c", 0)).toBe("c");
    expect(moveTarget(rows, null, 0)).toBe("a");
  });

  it("takes a step larger than the list as its remainder", () => {
    expect(moveTarget(rows, "a", 7)).toBe("c");
    expect(moveTarget(rows, "a", 7, { wrap: false })).toBe("e");
    expect(moveTarget([{ id: "a" }, { id: "b" }], "a", 4)).toBe("a");
  });

  it("reads a fractional step as whole rows", () => {
    expect(moveTarget(rows, "a", 2.9)).toBe("e");
    expect(moveTarget(rows, "a", -2.9)).toBe("c");
  });

  it("stays put for a step it cannot read", () => {
    expect(moveTarget(rows, "c", Number.NaN)).toBe("c");
    expect(moveTarget(rows, "c", Number.POSITIVE_INFINITY)).toBe("c");
    expect(moveTarget(rows, null, Number.NaN)).toBe("a");
  });

  it("starts from the right end when the highlighted row is gone", () => {
    expect(moveTarget(rows, "zzz", 1)).toBe("a");
    expect(moveTarget(rows, "b", 1)).toBe("a");
    expect(moveTarget(rows, "zzz", -1)).toBe("e");
  });

  it("answers null when nothing can be reached", () => {
    expect(moveTarget([], null, 1)).toBeNull();
    expect(moveTarget([{ id: "a", disabled: true }], null, 1)).toBeNull();
    expect(moveTarget([{ id: "a", disabled: true }], null, "first")).toBeNull();
  });

  it("treats a duplicated id as one row", () => {
    const doubled = [{ id: "a" }, { id: "a" }, { id: "b" }];
    expect(enabledIds(doubled)).toEqual(["a", "b"]);
    expect(moveTarget(doubled, "a", 1)).toBe("b");
    expect(moveTarget(doubled, "a", 2)).toBe("a");
  });
});

describe("enabledIds and friends", () => {
  it("lists the reachable ids in order", () => {
    expect(enabledIds(rows)).toEqual(["a", "c", "e"]);
    expect(firstEnabledId(rows)).toBe("a");
    expect(lastEnabledId(rows)).toBe("e");
  });

  it("answers null for a list with nothing reachable", () => {
    expect(firstEnabledId([])).toBeNull();
    expect(lastEnabledId([])).toBeNull();
    expect(firstEnabledId([{ id: "a", disabled: true }])).toBeNull();
    expect(lastEnabledId([{ id: "a", disabled: true }])).toBeNull();
  });

  it("counts positions over every row, disabled ones included", () => {
    expect(rowIndex(rows, "a")).toBe(0);
    expect(rowIndex(rows, "b")).toBe(1);
    expect(rowIndex(rows, "zzz")).toBe(-1);
    expect(rowIndex([], "a")).toBe(-1);
  });
});

describe("typeaheadStep", () => {
  const labels: readonly TypeaheadRow[] = [
    { id: "a", label: "Apple" },
    { id: "b", label: "Apricot" },
    { id: "c", label: "Banana", disabled: true },
    { id: "d", label: "Blueberry" },
    { id: "e" },
    { id: "f", label: "Café" },
  ];

  it("reaches a row by the start of its label", () => {
    expect(typeaheadStep(labels, null, "", "a")).toEqual({
      buffer: "a",
      target: "a",
      claimed: true,
    });
  });

  it("skips disabled rows and rows without a label", () => {
    expect(typeaheadStep(labels, null, "", "b").target).toBe("d");
    expect(typeaheadStep(labels, null, "", "e").target).toBeNull();
    expect(typeaheadStep(labels, null, "", "e").buffer).toBe("");
  });

  it("extends the buffer while the extension still matches", () => {
    expect(typeaheadStep(labels, null, "b", "l")).toEqual({
      buffer: "bl",
      target: "d",
      claimed: true,
    });
  });

  it("restarts the search from the new letter when the extension stops matching", () => {
    expect(typeaheadStep(labels, "d", "bl", "c")).toEqual({
      buffer: "c",
      target: "f",
      claimed: true,
    });
  });

  it("does not claim a letter that moved nothing, and clears the buffer", () => {
    expect(typeaheadStep(labels, null, "bl", "x")).toEqual({
      buffer: "",
      target: null,
      claimed: false,
    });
  });

  it("cycles to the next row with the same letter, and wraps to the first", () => {
    expect(typeaheadStep(labels, "a", "a", "a").target).toBe("b");
    expect(typeaheadStep(labels, "b", "a", "a").target).toBe("a");
  });

  it("searches past a highlight it cannot find", () => {
    expect(typeaheadStep(labels, "zzz", "", "a").target).toBe("a");
  });

  it("stops at the end when wrapping is off", () => {
    expect(typeaheadStep(labels, "d", "", "a", { wrap: false }).target).toBeNull();
    expect(typeaheadStep(labels, "d", "", "a").target).toBe("a");
  });

  it("matches accents without typing them, both ways", () => {
    expect(typeaheadStep(labels, null, "", "c").target).toBe("f");
    expect(typeaheadStep(labels, null, "", "a").target).toBe("a");
    expect(typeaheadStep(labels, null, "", "A").target).toBe("a");
  });

  it("ignores a space and an empty list", () => {
    expect(typeaheadStep(labels, null, "", " ")).toEqual({
      buffer: "",
      target: null,
      claimed: false,
    });
    expect(typeaheadStep([], null, "", "a")).toEqual({ buffer: "", target: null, claimed: false });
  });
});

describe("isTypeaheadKey", () => {
  it("accepts one printable character with no command modifier", () => {
    expect(isTypeaheadKey({ key: "a" })).toBe(true);
    expect(isTypeaheadKey({ key: "A", shiftKey: true })).toBe(true);
    expect(isTypeaheadKey({ key: "🎉" })).toBe(true);
  });

  it("rejects named keys and shortcuts", () => {
    expect(isTypeaheadKey({ key: "Enter" })).toBe(false);
    expect(isTypeaheadKey({ key: "a", ctrlKey: true })).toBe(false);
    expect(isTypeaheadKey({ key: "a", metaKey: true })).toBe(false);
    expect(isTypeaheadKey({ key: "a", altKey: true })).toBe(false);
  });
});
