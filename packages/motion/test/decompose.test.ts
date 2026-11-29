import { describe, expect, it } from "vite-plus/test";
import { decomposePair } from "../src/pure/decompose";
import { parseValue } from "../src/pure/values";
import type { ParsedValue } from "../src/pure/types";

const parsed = (input: number | string): ParsedValue => parseValue(input);

describe("decomposePair: numeric axis", () => {
  it("interpolates number to number on one lane", () => {
    const plan = decomposePair(parsed(10), parsed(20));
    expect(plan).toMatchObject({ kind: "lanes", count: 1, from: [10], to: [20] });
    if (plan.kind === "lanes") expect(plan.format([15])).toBe("15");
  });

  it("carries the target's unit when a number meets a unit", () => {
    const plan = decomposePair(parsed(10), parsed("20px"));
    expect(plan).toMatchObject({ kind: "lanes", count: 1, from: [10], to: [20] });
    if (plan.kind === "lanes") expect(plan.format([15])).toBe("15px");
  });

  it("drops the unit when a unit meets a number target", () => {
    const plan = decomposePair(parsed("10px"), parsed(20));
    expect(plan).toMatchObject({ kind: "lanes", count: 1, from: [10], to: [20] });
    if (plan.kind === "lanes") expect(plan.format([15])).toBe("15");
  });

  it("interpolates same-unit pairs and jumps on a unit mismatch", () => {
    const same = decomposePair(parsed("10px"), parsed("20px"));
    expect(same.kind).toBe("lanes");
    if (same.kind === "lanes") expect(same.format([15])).toBe("15px");

    const mismatch = decomposePair(parsed("10px"), parsed("20%"));
    expect(mismatch).toEqual({ kind: "jump", value: "20%" });
  });
});


  it("uses zero as the fallback lane value for numeric formatters", () => {
    const numeric = decomposePair(parsed(1), parsed(2));
    if (numeric.kind === "lanes") expect(numeric.format([])).toBe("0");

    const unit = decomposePair(parsed(1), parsed("2px"));
    if (unit.kind === "lanes") expect(unit.format([])).toBe("0px");

    const color = decomposePair(parsed("#000"), parsed("#fff"));
    if (color.kind === "lanes") expect(color.format([])).toBe("rgba(0, 0, 0, 1)");
  });

  it("jumps numeric targets whose source has no single numeric axis", () => {
    expect(decomposePair(parsed("#000"), parsed(10))).toEqual({ kind: "jump", value: 10 });
    expect(decomposePair(parsed("0px 0px"), parsed(10))).toEqual({ kind: "jump", value: 10 });
    expect(decomposePair(parsed("auto"), parsed(10))).toEqual({ kind: "jump", value: 10 });
  });

  it("jumps unit and complex targets whose sources cannot share their shape", () => {
    expect(decomposePair(parsed("#000"), parsed("10px"))).toEqual({ kind: "jump", value: "10px" });
    expect(decomposePair(parsed("0px 0px"), parsed("10px"))).toEqual({ kind: "jump", value: "10px" });
    expect(decomposePair(parsed(0), parsed("10px 4px"))).toEqual({ kind: "jump", value: "10px 4px" });
  });

describe("decomposePair: colours", () => {
  it("decomposes to rgba lanes whatever notation the source used", () => {
    const plan = decomposePair(parsed("#fff"), parsed("rgb(0, 0, 0)"));
    expect(plan).toMatchObject({ kind: "lanes", count: 4 });
    if (plan.kind === "lanes") {
      expect(plan.from).toEqual([255, 255, 255, 1]);
      expect(plan.to).toEqual([0, 0, 0, 1]);
      expect(plan.format([128, 128, 128, 0.5])).toBe("rgba(128, 128, 128, 0.5)");
    }
  });

  it("jumps when the source is not a colour", () => {
    expect(decomposePair(parsed("10px"), parsed("#000"))).toEqual({
      kind: "jump",
      value: "rgba(0, 0, 0, 1)",
    });
  });
});

describe("decomposePair: complex strings", () => {
  it("shares lanes when the templates have the same shape", () => {
    const plan = decomposePair(parsed("0px 0px 0px rgba(0,0,0,0)"), parsed("10px 4px 2px rgba(0,0,0,.5)"));
    expect(plan.kind).toBe("lanes");
    if (plan.kind === "lanes") {
      expect(plan.count).toBe(7);
      expect(plan.format(plan.to)).toBe("10px 4px 2px rgba(0,0,0,0.5)");
    }
  });

  it("jumps when the number count differs", () => {
    expect(decomposePair(parsed("0px 0px"), parsed("10px 4px 2px"))).toEqual({
      kind: "jump",
      value: "10px 4px 2px",
    });
  });
});

describe("decomposePair: jumps", () => {
  it("jumps to an opaque target with its own text", () => {
    expect(decomposePair(parsed("10px"), parsed("auto"))).toEqual({ kind: "jump", value: "auto" });
  });

  it("jumps when the source is opaque", () => {
    expect(decomposePair(parsed("auto"), parsed("#000"))).toEqual({
      kind: "jump",
      value: "rgba(0, 0, 0, 1)",
    });
  });

  it("jumps a colour target met by a complex source", () => {
    expect(decomposePair(parsed("0px 0px"), parsed("#fff"))).toEqual({
      kind: "jump",
      value: "rgba(255, 255, 255, 1)",
    });
  });
});
