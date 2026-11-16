import { describe, expect, it } from "vite-plus/test";
import {
  normalizeOpenSet,
  openState,
  resolveOpen,
  resolveOpenSet,
  toggleOpen,
  toggleOpenSet,
} from "../../src/foundation/disclosure";

describe("openState", () => {
  it("is the value a stylesheet reads", () => {
    expect(openState(true)).toBe("open");
    expect(openState(false)).toBe("closed");
  });
});

describe("resolveOpen", () => {
  it("lets a controlled value win, including an explicit false", () => {
    expect(resolveOpen(true, false)).toBe(true);
    expect(resolveOpen(false, true)).toBe(false);
  });

  it("keeps the component's own value while the host controls nothing", () => {
    expect(resolveOpen(undefined, true)).toBe(true);
    expect(resolveOpen(undefined, false)).toBe(false);
  });
});

describe("normalizeOpenSet", () => {
  it("drops duplicates and keeps the first occurrence", () => {
    expect(normalizeOpenSet(["a", "b", "a"], "multiple")).toEqual(["a", "b"]);
  });

  it("keeps only the first item in single mode", () => {
    expect(normalizeOpenSet(["b", "a"], "single")).toEqual(["b"]);
  });

  it("answers an empty set for a value that is not a list", () => {
    expect(normalizeOpenSet(undefined as unknown as readonly string[], "single")).toEqual([]);
    expect(normalizeOpenSet(null as unknown as readonly string[], "multiple")).toEqual([]);
  });

  it("drops entries that are not strings instead of merging their keys", () => {
    expect(normalizeOpenSet(["a", 2, "b"] as unknown as readonly string[], "multiple")).toEqual(["a", "b"]);
  });

  it("keeps an empty set empty", () => {
    expect(normalizeOpenSet([], "multiple")).toEqual([]);
  });
});

describe("resolveOpenSet", () => {
  it("lets a controlled set win, normalised for the type", () => {
    expect(resolveOpenSet(["a", "b"], ["c"], "single")).toEqual(["a"]);
    expect(resolveOpenSet(["a", "b"], ["c"], "multiple")).toEqual(["a", "b"]);
  });

  it("falls back to the component's own set", () => {
    expect(resolveOpenSet(undefined, ["c", "c"], "multiple")).toEqual(["c"]);
  });

  it("normalises an empty controlled set to empty rather than falling back", () => {
    expect(resolveOpenSet([], ["c"], "multiple")).toEqual([]);
  });
});

describe("toggleOpen", () => {
  it("is the other value", () => {
    expect(toggleOpen(true)).toBe(false);
    expect(toggleOpen(false)).toBe(true);
  });
});

describe("toggleOpenSet", () => {
  it("opens a closed item, replacing the open one in single mode", () => {
    expect(toggleOpenSet(["a"], "b")).toEqual(["b"]);
    expect(toggleOpenSet([], "b")).toEqual(["b"]);
  });

  it("adds to a multiple group without closing the others", () => {
    expect(toggleOpenSet(["a"], "b", { type: "multiple" })).toEqual(["a", "b"]);
  });

  it("closes an open item in either mode", () => {
    expect(toggleOpenSet(["a"], "a")).toEqual([]);
    expect(toggleOpenSet(["a", "b"], "b", { type: "multiple" })).toEqual(["a"]);
  });

  it("keeps the last open item open when single mode is not collapsible", () => {
    const open = ["a"] as const;
    expect(toggleOpenSet(open, "a", { collapsible: false })).toBe(open);
  });

  it("still closes in multiple mode when not collapsible — the rule is about the last panel", () => {
    expect(toggleOpenSet(["a", "b"], "a", { type: "multiple", collapsible: false })).toEqual(["b"]);
  });

  it("reads an unnormalised set before deciding", () => {
    expect(toggleOpenSet(["a", "b"], "b")).toEqual(["b"]);
    expect(toggleOpenSet(["a", "a"], "a", { type: "multiple" })).toEqual([]);
  });

  it("preserves the caller's identity when the answer is the same set", () => {
    const open = ["a", "b"] as const;
    expect(toggleOpenSet(open, "c", { type: "single", collapsible: false })).not.toBe(open);
    const last = ["c"] as const;
    expect(toggleOpenSet(last, "c", { collapsible: false })).toBe(last);
  });

  it("ignores a key that is not a string", () => {
    const open = ["a"] as const;
    expect(toggleOpenSet(open, 2 as unknown as string)).toBe(open);
  });
});