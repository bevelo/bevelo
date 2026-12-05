// The composed combobox's decisions: what each gesture reports, in which order,
// and what a read-only, disabled or full selection refuses.

import { describe, expect, it } from "vite-plus/test";
import {
  comboboxLimitReached,
  comboboxMatchSegments,
  comboboxMatcher,
  comboboxSelectAllState,
  comboboxStep,
  comboboxValueList,
  comboboxValueText,
} from "../src/primitives/combobox-logic";
import type { ComboboxPolicy, ComboboxSnapshot } from "../src/primitives/combobox-logic";

const policy = (overrides: Partial<ComboboxPolicy> = {}): ComboboxPolicy => ({
  multiple: false,
  maxSelected: undefined,
  allowCustomValue: false,
  disabled: false,
  readOnly: false,
  loop: true,
  labelFor: (value) => value.toUpperCase(),
  ...overrides,
});

const snapshot = (overrides: Partial<ComboboxSnapshot> = {}): ComboboxSnapshot => ({
  values: [],
  open: false,
  query: "",
  active: undefined,
  ...overrides,
});

describe("comboboxMatcher", () => {
  const entry = { value: "ny", label: "New York", keywords: ["Big Apple"] };
  it.each([
    [undefined, "york", true],
    ["contains", "apple", true],
    ["startsWith", "york", false],
    ["startsWith", "new", true],
    ["startsWith", "big", true],
    ["fuzzy", "w y", true],
    [false, "zzz", true],
    [true, "zzz", false],
    [undefined, "   ", true],
  ] as const)("filter %s with %j matches: %s", (filter, query, expected) => {
    expect(comboboxMatcher(filter)(entry, query)).toBe(expected);
  });

  it("uses the host's predicate as given", () => {
    expect(comboboxMatcher((option) => option.value === "ny")(entry, "x")).toBe(true);
  });
});

describe("value helpers", () => {
  it.each([
    [undefined, []],
    [null, []],
    ["", []],
    ["a", ["a"]],
    [["a", "b"], ["a", "b"]],
  ] as const)("comboboxValueList(%j) is %j", (value, expected) => {
    expect(comboboxValueList(value)).toEqual(expected);
  });

  it("splits a label around the query", () => {
    expect(comboboxMatchSegments("Berlin", "RL")).toEqual([
      { text: "Be", match: false },
      { text: "rl", match: true },
      { text: "in", match: false },
    ]);
    expect(comboboxMatchSegments("Berlin", "ber")).toEqual([
      { text: "Ber", match: true },
      { text: "lin", match: false },
    ]);
    expect(comboboxMatchSegments("Berlin", "")).toEqual([{ text: "Berlin", match: false }]);
    expect(comboboxMatchSegments("Berlin", "x")).toEqual([{ text: "Berlin", match: false }]);
  });

  it("folds the labels past maxLabels into a count", () => {
    expect(comboboxValueText(["A", "B", "C"])).toBe("A, B, C");
    expect(comboboxValueText(["A", "B", "C"], 1)).toBe("A and 2 more");
    expect(comboboxValueText(["A", "B", "C"], 2, (count) => `${count} others`)).toBe("A, B, and 1 others");
    expect(comboboxValueText([], 0)).toBe("");
  });

  it("marks select-all checked or mixed against the matching rows", () => {
    expect(comboboxSelectAllState(0, 3)).toEqual({ checked: false, indeterminate: false });
    expect(comboboxSelectAllState(1, 3)).toEqual({ checked: false, indeterminate: true });
    expect(comboboxSelectAllState(3, 3)).toEqual({ checked: true, indeterminate: false });
  });

  it("reports a full selection only for an unselected value", () => {
    const rules = { multiple: true, maxSelected: 2 };
    expect(comboboxLimitReached(["a", "b"], "c", rules)).toBe(true);
    expect(comboboxLimitReached(["a", "b"], "a", rules)).toBe(false);
    expect(comboboxLimitReached(["a"], "c", rules)).toBe(false);
    expect(comboboxLimitReached(["a", "b"], "c", { multiple: false, maxSelected: 2 })).toBe(false);
  });
});

describe("comboboxStep", () => {
  it("a single choice reports the value, the label as text, then the close", () => {
    const step = comboboxStep(snapshot({ open: true }), { type: "toggle", value: "a" }, policy());
    expect(step.reports).toEqual([
      { kind: "value", values: ["a"], reason: "item-press" },
      { kind: "query", query: "A" },
      { kind: "open", open: false, reason: "item-press" },
    ]);
  });

  it("a multiple choice adds and removes without closing", () => {
    const rules = policy({ multiple: true });
    expect(comboboxStep(snapshot({ values: ["a"] }), { type: "toggle", value: "b" }, rules).reports).toEqual([
      { kind: "value", values: ["a", "b"], reason: "item-press" },
    ]);
    expect(comboboxStep(snapshot({ values: ["a", "b"] }), { type: "toggle", value: "a" }, rules).reports).toEqual([
      { kind: "value", values: ["b"], reason: "item-press" },
    ]);
  });

  it("refuses a value past maxSelected but still allows removing one", () => {
    const rules = policy({ multiple: true, maxSelected: 1 });
    expect(comboboxStep(snapshot({ values: ["a"] }), { type: "toggle", value: "b" }, rules).reports).toEqual([]);
    expect(comboboxStep(snapshot({ values: ["a"] }), { type: "toggle", value: "a" }, rules).reports).toHaveLength(1);
  });

  it("read-only and disabled refuse every change and the opening", () => {
    for (const rules of [policy({ readOnly: true, multiple: true }), policy({ disabled: true, multiple: true })]) {
      const state = snapshot({ values: ["a"] });
      expect(comboboxStep(state, { type: "toggle", value: "b" }, rules).reports).toEqual([]);
      expect(comboboxStep(state, { type: "remove", value: "a" }, rules).reports).toEqual([]);
      expect(comboboxStep(state, { type: "clear" }, rules).reports).toEqual([]);
      expect(comboboxStep(state, { type: "selectAll", enabled: ["a", "b"] }, rules).reports).toEqual([]);
      expect(comboboxStep(state, { type: "type", text: "x" }, rules).reports).toEqual([]);
      expect(comboboxStep(state, { type: "open", open: true, reason: "imperative" }, rules).reports).toEqual([]);
    }
  });

  it("select-all selects every enabled row, then clears once all are chosen", () => {
    const rules = policy({ multiple: true });
    expect(comboboxStep(snapshot({ values: ["a"] }), { type: "selectAll", enabled: ["a", "b"] }, rules).reports).toEqual([
      { kind: "value", values: ["a", "b"], reason: "select-all" },
    ]);
    expect(
      comboboxStep(snapshot({ values: ["b", "a"] }), { type: "selectAll", enabled: ["a", "b"] }, rules).reports,
    ).toEqual([{ kind: "value", values: [], reason: "select-all" }]);
    expect(comboboxStep(snapshot(), { type: "selectAll", enabled: ["a"] }, policy()).reports).toEqual([]);
  });

  it("removes a chip, clears, and sets a value imperatively", () => {
    const rules = policy({ multiple: true });
    expect(comboboxStep(snapshot({ values: ["a", "b"] }), { type: "remove", value: "a" }, rules).reports).toEqual([
      { kind: "value", values: ["b"], reason: "chip-remove" },
    ]);
    expect(comboboxStep(snapshot({ values: ["a"] }), { type: "clear" }, rules).reports).toEqual([
      { kind: "value", values: [], reason: "clear" },
      { kind: "query", query: "" },
    ]);
    expect(comboboxStep(snapshot(), { type: "set", value: "b" }, policy()).reports).toEqual([
      { kind: "value", values: ["b"], reason: "imperative" },
      { kind: "query", query: "B" },
    ]);
    expect(comboboxStep(snapshot(), { type: "set", value: null }, rules).reports).toEqual([
      { kind: "value", values: [], reason: "imperative" },
    ]);
  });

  it("typing reports the text and opens a closed panel once", () => {
    expect(comboboxStep(snapshot(), { type: "type", text: "be" }, policy()).reports).toEqual([
      { kind: "query", query: "be" },
      { kind: "open", open: true, reason: "input-change" },
    ]);
    expect(comboboxStep(snapshot({ open: true }), { type: "type", text: "ber" }, policy()).reports).toEqual([
      { kind: "query", query: "ber" },
    ]);
  });

  it("ArrowDown opens and highlights the first row, then wraps when loop is on", () => {
    const visible = ["a", "b", "c"];
    const first = comboboxStep(snapshot(), { type: "key", key: "ArrowDown", visible }, policy());
    expect(first).toEqual({
      reports: [
        { kind: "open", open: true, reason: "keyboard" },
        { kind: "highlight", value: "a", index: 0 },
      ],
      handled: true,
    });
    const wrap = comboboxStep(snapshot({ open: true, active: "c" }), { type: "key", key: "ArrowDown", visible }, policy());
    expect(wrap.reports).toEqual([{ kind: "highlight", value: "a", index: 0 }]);
    const stop = comboboxStep(
      snapshot({ open: true, active: "c" }),
      { type: "key", key: "ArrowDown", visible },
      policy({ loop: false }),
    );
    expect(stop).toEqual({ reports: [], handled: true });
    const up = comboboxStep(snapshot({ open: true }), { type: "key", key: "ArrowUp", visible }, policy());
    expect(up.reports).toEqual([{ kind: "highlight", value: "c", index: 2 }]);
    const upWrap = comboboxStep(snapshot({ open: true, active: "a" }), { type: "key", key: "ArrowUp", visible }, policy());
    expect(upWrap.reports).toEqual([{ kind: "highlight", value: "c", index: 2 }]);
  });

  it("ArrowDown over no mounted rows opens a closed panel; otherwise it is not handled", () => {
    expect(comboboxStep(snapshot(), { type: "key", key: "ArrowDown", visible: [] }, policy())).toEqual({
      reports: [{ kind: "open", open: true, reason: "keyboard" }],
      handled: true,
    });
    expect(comboboxStep(snapshot({ open: true }), { type: "key", key: "ArrowDown", visible: [] }, policy())).toEqual({
      reports: [],
      handled: false,
    });
    expect(comboboxStep(snapshot(), { type: "key", key: "ArrowUp", visible: [] }, policy()).handled).toBe(false);
  });

  it("Enter chooses the highlighted visible row, else the typed text when custom values are allowed", () => {
    const chosen = comboboxStep(
      snapshot({ open: true, active: "b" }),
      { type: "key", key: "Enter", visible: ["a", "b"] },
      policy({ multiple: true }),
    );
    expect(chosen).toEqual({ reports: [{ kind: "value", values: ["b"], reason: "item-press" }], handled: true });
    const hidden = comboboxStep(
      snapshot({ open: true, active: "b", query: " Oslo " }),
      { type: "key", key: "Enter", visible: ["a"] },
      policy({ multiple: true, allowCustomValue: true }),
    );
    expect(hidden.reports).toEqual([{ kind: "value", values: ["Oslo"], reason: "item-press" }]);
    const refused = comboboxStep(
      snapshot({ query: "Oslo" }),
      { type: "key", key: "Enter", visible: [] },
      policy({ multiple: true }),
    );
    expect(refused.handled).toBe(false);
  });

  it("Escape closes an open panel only", () => {
    expect(comboboxStep(snapshot({ open: true }), { type: "key", key: "Escape", visible: [] }, policy())).toEqual({
      reports: [{ kind: "open", open: false, reason: "escape" }],
      handled: true,
    });
    expect(comboboxStep(snapshot(), { type: "key", key: "Escape", visible: [] }, policy()).handled).toBe(false);
  });

  it("reports a highlight only when it moves", () => {
    expect(comboboxStep(snapshot({ active: "a" }), { type: "highlight", value: "a", index: 0 }, policy()).reports).toEqual([]);
    expect(comboboxStep(snapshot(), { type: "highlight", value: "a", index: 0 }, policy()).reports).toEqual([
      { kind: "highlight", value: "a", index: 0 },
    ]);
  });
});
