// Pure equality helpers: shallow record/array checks and deep plain-data equality.

import { describe, expect, it } from "vite-plus/test";
import { deepEqualPlain, shallowEqualArray, shallowEqualRecord } from "../src/pure/equal";

describe("shallowEqualRecord", () => {
  it("treats identical references and matching null/undefined as equal", () => {
    const record = { a: 1, b: "x" };
    expect(shallowEqualRecord(record, record)).toBe(true);
    expect(shallowEqualRecord(undefined, undefined)).toBe(true);
    expect(shallowEqualRecord(null, null)).toBe(true);
    expect(shallowEqualRecord(null, undefined)).toBe(false);
    expect(shallowEqualRecord(record, undefined)).toBe(false);
    expect(shallowEqualRecord(undefined, record)).toBe(false);
  });

  it("compares own enumerable properties with Object.is semantics", () => {
    expect(shallowEqualRecord({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(shallowEqualRecord({ a: Number.NaN }, { a: Number.NaN })).toBe(true);
    expect(shallowEqualRecord({ a: +0 }, { a: -0 })).toBe(false);
    expect(shallowEqualRecord({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(shallowEqualRecord({ a: 1, b: 2 }, { a: 1 })).toBe(false);
  });

  it("distinguishes missing keys from keys explicitly set to undefined", () => {
    expect(shallowEqualRecord({ a: undefined }, { b: undefined })).toBe(false);
    expect(shallowEqualRecord({ a: undefined }, { a: undefined })).toBe(true);
  });

  it("ignores inherited prototype properties", () => {
    const proto = { inherited: 1 };
    const a = Object.assign(Object.create(proto) as object, { own: 2 });
    const b = { own: 2 };
    expect(shallowEqualRecord(a, b)).toBe(true);
  });
});

describe("shallowEqualArray", () => {
  it("compares references, nullish values, lengths, and elements", () => {
    const items = ["a", "b"];
    expect(shallowEqualArray(items, items)).toBe(true);
    expect(shallowEqualArray(undefined, undefined)).toBe(true);
    expect(shallowEqualArray(null, null)).toBe(true);
    expect(shallowEqualArray(null, undefined)).toBe(false);
    expect(shallowEqualArray([], [])).toBe(true);
    expect(shallowEqualArray(["a", "b"], ["a", "b"])).toBe(true);
    expect(shallowEqualArray(["a", "b"], ["a"])).toBe(false);
    expect(shallowEqualArray(["a", "b"], ["b", "a"])).toBe(false);
    expect(shallowEqualArray([Number.NaN], [Number.NaN])).toBe(true);
    expect(shallowEqualArray([+0], [-0])).toBe(false);
  });
});

describe("deepEqualPlain", () => {
  it("handles primitives, nested objects, nested arrays, and shape mismatches", () => {
    expect(deepEqualPlain(Number.NaN, Number.NaN)).toBe(true);
    expect(deepEqualPlain(+0, -0)).toBe(false);
    expect(deepEqualPlain(null, {})).toBe(false);
    expect(deepEqualPlain({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(deepEqualPlain({ a: [1, { b: 2 }] }, { a: [1, { b: 3 }] })).toBe(false);
    expect(deepEqualPlain([1, 2], { 0: 1, 1: 2 })).toBe(false);
    expect(deepEqualPlain({ a: undefined }, { b: undefined })).toBe(false);
    expect(deepEqualPlain({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(deepEqualPlain([1, 2], [1, 2, 3])).toBe(false);
  });
});
