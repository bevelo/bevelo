// The select-all arithmetic a compound checkbox group shares across adapters.

import { describe, expect, it } from "vite-plus/test";
import {
  checkboxGroupParentState,
  toggleCheckboxGroupAll,
  toggleCheckboxGroupId,
} from "../src/primitives/checkbox-group-logic";

describe("checkboxGroupParentState", () => {
  it.each([
    [[], [], "unchecked"],
    [["a"], [], "unchecked"],
    [[], ["a", "b"], "unchecked"],
    [["a"], ["a", "b"], "indeterminate"],
    [["b", "a"], ["a", "b"], "checked"],
    [["a", "x"], ["a"], "checked"],
  ] as const)("%j of %j is %s", (chosen, all, state) => {
    expect(checkboxGroupParentState(chosen, all)).toBe(state);
  });
});

describe("toggleCheckboxGroupId", () => {
  it("appends an unchosen id and removes a chosen one, leaving the input alone", () => {
    const chosen = ["a"];
    expect(toggleCheckboxGroupId(chosen, "b")).toEqual(["a", "b"]);
    expect(toggleCheckboxGroupId(chosen, "a")).toEqual([]);
    expect(chosen).toEqual(["a"]);
  });
});

describe("toggleCheckboxGroupAll", () => {
  it.each([
    [[], [], undefined],
    [[], ["a", "b"], ["a", "b"]],
    [["a"], ["a", "b"], ["a", "b"]],
    [["a", "b"], ["a", "b"], []],
  ] as const)("%j with %j becomes %j", (chosen, all, next) => {
    expect(toggleCheckboxGroupAll(chosen, all)).toEqual(next);
  });
});
