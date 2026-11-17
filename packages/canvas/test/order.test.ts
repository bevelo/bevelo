// orderAfter: the append-only fractional key. Its contract is that every key sorts strictly after
// the one it was given, and that a long run of appends never breaks that, whatever the length.

import { describe, expect, it } from "vite-plus/test";
import { orderAfter } from "../src/order";

describe("canvas: orderAfter", () => {
  it("starts at the lowest digit when there is no previous key", () => {
    expect(orderAfter(undefined)).toBe("0");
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

  it("grows the key at the 62nd append and keeps sorting past that boundary", () => {
    let key: string | undefined;
    const keys: string[] = [];
    for (let index = 0; index < 63; index += 1) {
      key = orderAfter(key);
      keys.push(key);
    }
    // The first 62 keys are one character; the 63rd is the first two-character key.
    expect(keys[61]).toBe("z");
    expect(keys[62]).toBe("z0");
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
