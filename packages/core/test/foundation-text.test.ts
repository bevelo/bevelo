import { describe, expect, it } from "vite-plus/test";
import {
  formatBytes,
  formatList,
  initials,
  pluralise,
  truncate,
} from "../src/foundation/text";

describe("initials", () => {
  it("keeps the first and last word's letters", () => {
    expect(initials("Ada Lovelace")).toBe("AL");
    expect(initials("  Grace   Brewster Hopper ")).toBe("GH");
    expect(initials("Ada")).toBe("A");
    expect(initials("")).toBe("");
    expect(initials("   ")).toBe("");
  });

  it("uppercases non-ASCII letters without breaking them", () => {
    expect(initials("Élodie Durand")).toBe("ÉD");
    expect(initials("Łukasz Żółkiewski")).toBe("ŁŻ");
  });

  it("takes a maximum: one letter, or more middle words", () => {
    expect(initials("Grace Brewster Hopper", 1)).toBe("G");
    expect(initials("Grace Brewster Hopper", 2)).toBe("GH");
    expect(initials("Grace Brewster Hopper", 3)).toBe("GBH");
    expect(initials("Grace Brewster Hopper", 9)).toBe("GBH");
    expect(initials("Ada Lovelace", 1)).toBe("A");
    expect(initials("Ada Lovelace", 0)).toBe("");
    expect(initials("A B C D", 2)).toBe("AD");
    expect(initials("A B C D", 3)).toBe("ABD");
  });
});

describe("truncate", () => {
  it("returns short enough text unchanged", () => {
    expect(truncate("hello", 5)).toBe("hello");
    expect(truncate("hello", 10)).toBe("hello");
    expect(truncate("", 0)).toBe("");
  });

  it("cuts and marks the cut with an ellipsis", () => {
    expect(truncate("hello", 4)).toBe("hell\u2026");
    expect(truncate("hello", 0)).toBe("\u2026");
    expect(truncate("hello", 4, "...")).toBe("hell...");
  });

  it("counts code points, so an emoji is never split", () => {
    expect(truncate("\u{1f600}\u{1f600}\u{1f600}", 2)).toBe("\u{1f600}\u{1f600}\u2026");
    expect(truncate("a\u{1f600}b", 2)).toBe("a\u{1f600}\u2026");
  });

  it("treats a non-finite limit as nothing to keep", () => {
    expect(truncate("hello", Number.NaN)).toBe("\u2026");
  });
});

describe("formatBytes", () => {
  it("uses binary units and one decimal", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1024 * 1024)).toBe("1 MB");
    expect(formatBytes(1024 * 1024 * 1.5)).toBe("1.5 MB");
    expect(formatBytes(1024 ** 4)).toBe("1 TB");
  });

  it("renders a non-positive or non-finite size as zero bytes", () => {
    expect(formatBytes(-5)).toBe("0 B");
    expect(formatBytes(Number.NaN)).toBe("0 B");
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe("0 B");
  });

  it("stops at the largest unit rather than inventing one", () => {
    expect(formatBytes(1024 ** 5)).toBe("1024 TB");
  });
});

describe("pluralise", () => {
  it("is singular only for exactly one", () => {
    expect(pluralise(1, "item")).toBe("item");
    expect(pluralise(0, "item")).toBe("items");
    expect(pluralise(2, "item")).toBe("items");
    expect(pluralise(-1, "item")).toBe("items");
    expect(pluralise(1.5, "item")).toBe("items");
  });

  it("takes the irregular plural from the caller", () => {
    expect(pluralise(2, "child", "children")).toBe("children");
    expect(pluralise(1, "child", "children")).toBe("child");
    expect(pluralise(0, "person", "people")).toBe("people");
  });
});

describe("formatList", () => {
  it("joins with the locale's conjunction", () => {
    expect(formatList([], "long", "en-US")).toBe("");
    expect(formatList(["a"], "long", "en-US")).toBe("a");
    expect(formatList(["a", "b"], "long", "en-US")).toBe("a and b");
    expect(formatList(["a", "b", "c"], "long", "en-US")).toBe("a, b, and c");
  });

  it("honours the style", () => {
    expect(formatList(["a", "b", "c"], "narrow", "en-US")).toBe("a, b, c");
    expect(formatList(["a", "b"], "short", "en-US")).toBe("a & b");
  });

  it("uses the locale's own word for and", () => {
    expect(formatList(["a", "b"], "long", "de-DE")).toBe("a und b");
    expect(formatList(["a", "b"], "long", "fr-FR")).toBe("a et b");
  });
});
