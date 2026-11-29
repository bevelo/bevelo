// orderAfter: the append-only fractional key. Its contract is that every key sorts strictly after
// the one it was given, and that a long run of appends never breaks that, whatever the length.

import { describe, expect, it } from "vite-plus/test";
import { orderAfter, orderBefore, orderBetween } from "../src/order";

describe("canvas: orderAfter", () => {
  it("starts at the lowest digit that is not 0 when there is no previous key", () => {
    expect(orderAfter(undefined)).toBe("1");
  });

  it("200 appends in a row sort as strings in the order they were made", () => {
    const keys: string[] = [];
    let last: string | undefined;
    for (let index = 0; index < 200; index += 1) {
      last = orderAfter(last);
      keys.push(last);
    }
    // The append order is the sort order: a string sort of the keys reproduces the sequence.
    expect([...keys].sort()).toEqual(keys);
    // And the keys are distinct, so no two appends collide.
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("grows the key at the 62nd append, never to a trailing 0, and keeps sorting past that boundary", () => {
    let key: string | undefined;
    const keys: string[] = [];
    for (let index = 0; index < 63; index += 1) {
      key = orderAfter(key);
      keys.push(key);
    }
    // The first 61 keys are one character ("1" to "z"); the 62nd is the first two-character key.
    expect(keys[60]).toBe("z");
    expect(keys[61]).toBe("z1");
    expect(keys.some((k) => k.endsWith("0"))).toBe(false);
    for (let index = 1; index < keys.length; index += 1) {
      expect(keys[index]! > keys[index - 1]!).toBe(true);
    }
  });

  it("always returns a key strictly greater than the one it was given", () => {
    for (const after of ["0", "8", "Z", "z", "z0", "zz", "a9"]) {
      expect(orderAfter(after) > after).toBe(true);
    }
  });

  it("is a pure function of its argument", () => {
    expect(orderAfter("M")).toBe(orderAfter("M"));
  });
});

describe("canvas: orderBetween", () => {
  it("returns a key strictly between two keys, and never one ending in 0", () => {
    const pairs: Array<[string | undefined, string | undefined]> = [
      [undefined, undefined],
      [undefined, "1"],
      ["1", "2"],
      ["1", undefined],
      ["z", "z1"],
      ["V", "W"],
      ["a", "a01"],
      ["10V", "11"],
      ["zz", undefined],
    ];
    for (const [low, high] of pairs) {
      const key = orderBetween(low, high);
      if (low !== undefined) expect(key > low).toBe(true);
      if (high !== undefined) expect(key < high).toBe(true);
      expect(key.endsWith("0")).toBe(false);
    }
  });

  it("splits the same gap 200 times without colliding", () => {
    let high = "2";
    const low = "1";
    const seen = new Set<string>();
    for (let index = 0; index < 200; index += 1) {
      const key = orderBetween(low, high);
      expect(key > low && key < high).toBe(true);
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      high = key;
    }
  });

  it("orderBefore goes in front of the first key", () => {
    expect(orderBefore("1") < "1").toBe(true);
    expect(orderBefore(undefined)).toBe(orderBetween(undefined, undefined));
  });

  it("throws for bounds out of order, and for a legacy pair with nothing between", () => {
    expect(() => orderBetween("b", "a")).toThrow(/does not sort before/);
    expect(() => orderBetween("z", "z0")).toThrow(/no key between/);
  });
});
