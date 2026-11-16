import { describe, expect, it } from "vite-plus/test";
import {
  breakLines,
  createTextMeasure,
  formatBytes,
  formatList,
  graphemes,
  initials,
  paragraphs,
  pluralise,
  titleCase,
  truncate,
  truncateToWidth,
  words,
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

describe("graphemes, words and paragraphs", () => {
  it("splits by what a person sees, not by UTF-16 units", () => {
    expect(graphemes("")).toEqual([]);
    expect(graphemes("abc")).toEqual(["a", "b", "c"]);
    // One emoji with a skin-tone modifier is one character, four code units.
    expect(graphemes("\u{1f44d}\u{1f3fd}")).toHaveLength(1);
    // A family joined by zero-width joiners is one character too.
    expect(graphemes("\u{1f468}\u200d\u{1f469}\u200d\u{1f467}")).toHaveLength(1);
    // e + combining acute is one character.
    expect(graphemes("e\u0301")).toHaveLength(1);
    expect(graphemes("a\u{1f600}b")).toHaveLength(3);
  });

  it("finds words and drops the punctuation between them", () => {
    expect(words("Hello, world!")).toEqual(["Hello", "world"]);
    expect(words("")).toEqual([]);
    expect(words("   ")).toEqual([]);
    expect(words("don't")).toEqual(["don't"]);
    expect(words("caf\u00e9 cr\u00e8me")).toEqual(["caf\u00e9", "cr\u00e8me"]);
    expect(words("\u4f60\u597d\u4e16\u754c")).toEqual(["\u4f60\u597d", "\u4e16\u754c"]);
  });

  it("keeps paragraphs, including a blank line and a single trailing break", () => {
    expect(paragraphs("")).toEqual([]);
    expect(paragraphs("one")).toEqual(["one"]);
    expect(paragraphs("one\ntwo")).toEqual(["one", "two"]);
    expect(paragraphs("one\n\ntwo")).toEqual(["one", "", "two"]);
    expect(paragraphs("one\r\ntwo")).toEqual(["one", "two"]);
    expect(paragraphs("one\n")).toEqual(["one"]);
  });
});

describe("titleCase", () => {
  it("capitalises every word but the small ones inside the title", () => {
    expect(titleCase("the quick brown fox jumps over the lazy dog")).toBe(
      "The Quick Brown Fox Jumps over the Lazy Dog",
    );
    expect(titleCase("a tale of two cities")).toBe("A Tale of Two Cities");
    // The first and last words are capitalised even when they are small.
    expect(titleCase("of mice and men")).toBe("Of Mice and Men");
    expect(titleCase("what are you waiting for")).toBe("What Are You Waiting For");
  });

  it("leaves a word that already carries a capital alone", () => {
    // A capital inside the word is a stronger signal than the rule: "API" and
    // "iPhone" stay as written. A lowercase "api" is cased like any word —
    // knowing acronyms would need a dictionary, which the host has, not this.
    expect(titleCase("the API and the iPhone")).toBe("The API and the iPhone");
    expect(titleCase("HELLO world")).toBe("HELLO World");
    expect(titleCase("the api")).toBe("The Api");
  });

  it("cases both sides of a hyphen", () => {
    expect(titleCase("a state-of-the-art design")).toBe("A State-of-the-Art Design");
  });

  it("is total about empty, odd and non-ASCII text", () => {
    expect(titleCase("")).toBe("");
    expect(titleCase("   ")).toBe("");
    expect(titleCase("  hello   world  ")).toBe("Hello World");
    expect(titleCase("caf\u00e9 \u00e9t\u00e9")).toBe("Caf\u00e9 \u00c9t\u00e9");
    expect(titleCase("don't stop")).toBe("Don't Stop");
  });

  it("accepts the host's own small words", () => {
    expect(titleCase("war and peace", { smallWords: [] })).toBe("War And Peace");
    expect(titleCase("war over peace", { smallWords: ["and"] })).toBe("War Over Peace");
    expect(titleCase("war over peace")).toBe("War over Peace");
  });
});

describe("truncateToWidth", () => {
  const measure = (text: string): number => graphemes(text).length;

  it("returns text that fits unchanged", () => {
    expect(truncateToWidth("hello", 5, measure)).toEqual({ text: "hello", truncated: false });
    expect(truncateToWidth("", 5, measure)).toEqual({ text: "", truncated: false });
    expect(truncateToWidth("hello", Number.POSITIVE_INFINITY, measure)).toEqual({
      text: "hello",
      truncated: false,
    });
  });

  it("cuts earlier to leave room for the ellipsis", () => {
    // The ellipsis is inside the budget: seven characters and the mark make eight.
    expect(truncateToWidth("hello world", 8, measure)).toEqual({
      text: "hello w\u2026",
      truncated: true,
    });
    expect(truncateToWidth("hello world", 9, measure)).toEqual({
      text: "hello wo\u2026",
      truncated: true,
    });
  });

  it("can drop the partial last word instead, when the host asks", () => {
    const wholeWords = { wholeWords: true } as const;
    expect(truncateToWidth("hello world", 8, measure, wholeWords)).toEqual({
      text: "hello\u2026",
      truncated: true,
    });
    expect(truncateToWidth("hi abcdefghij", 10, measure, wholeWords)).toEqual({
      text: "hi\u2026",
      truncated: true,
    });
    // With no space to fall back to, the single word is still cut through.
    expect(truncateToWidth("abcdefghij", 4, measure, wholeWords)).toEqual({
      text: "abc\u2026",
      truncated: true,
    });
  });

  it("cuts the last word when there is no boundary to fall back to", () => {
    expect(truncateToWidth("abcdefghij", 4, measure)).toEqual({
      text: "abc\u2026",
      truncated: true,
    });
  });

  it("shows nothing when not even the ellipsis fits", () => {
    expect(truncateToWidth("hello", 0, measure)).toEqual({ text: "", truncated: true });
    expect(truncateToWidth("hello", Number.NaN, measure)).toEqual({ text: "", truncated: true });
    expect(truncateToWidth("hello", 0.5, measure)).toEqual({ text: "", truncated: true });
  });

  it("does not leave a space between the text and the ellipsis", () => {
    expect(truncateToWidth("hello world", 7, measure)).toEqual({
      text: "hello\u2026",
      truncated: true,
    });
    expect(truncateToWidth("hello world", 7, measure, { wholeWords: true })).toEqual({
      text: "hello\u2026",
      truncated: true,
    });
  });

  it("never splits a character, and takes its own ellipsis", () => {
    expect(truncateToWidth("\u{1f44d}\u{1f3fd}\u{1f44d}\u{1f3fd}\u{1f44d}\u{1f3fd}", 2, measure)).toEqual({
      text: "\u{1f44d}\u{1f3fd}\u2026",
      truncated: true,
    });
    expect(truncateToWidth("hello", 4, measure, { ellipsis: "..." })).toEqual({
      text: "h...",
      truncated: true,
    });
  });
});

describe("breakLines", () => {
  const measure = (text: string): number => graphemes(text).length;

  it("wraps greedily at word boundaries", () => {
    expect(breakLines("hello world", 5, measure)).toEqual(["hello", "world"]);
    expect(breakLines("hello world", 11, measure)).toEqual(["hello world"]);
    expect(breakLines("one two three", 7, measure)).toEqual(["one two", "three"]);
  });

  it("breaks a word that is wider than a line by itself", () => {
    expect(breakLines("abcdefghij", 4, measure)).toEqual(["abcd", "efgh", "ij"]);
    expect(breakLines("hi supercalifragilistic", 5, measure)).toEqual([
      "hi",
      "super",
      "calif",
      "ragil",
      "istic",
    ]);
  });

  it("keeps paragraph breaks and blank lines", () => {
    expect(breakLines("", 5, measure)).toEqual([]);
    expect(breakLines("a\n\nb", 5, measure)).toEqual(["a", "", "b"]);
    expect(breakLines("   ", 5, measure)).toEqual([""]);
  });

  it("handles a zero and a non-finite width without looping", () => {
    expect(breakLines("ab", 0, measure)).toEqual(["a", "b"]);
    expect(breakLines("ab cd", Number.NaN, measure)).toEqual(["a", "b", "c", "d"]);
    expect(breakLines("ab", Number.POSITIVE_INFINITY, measure)).toEqual(["ab"]);
  });
});

describe("createTextMeasure", () => {
  it("measures a string once, and keeps the font in the key", () => {
    let calls = 0;
    const metrics = createTextMeasure((text: string, font: string) => {
      calls += 1;
      return text.length * (font === "14px Inter" ? 1 : 2);
    });
    expect(metrics.width("14px Inter", "hello")).toBe(5);
    expect(metrics.width("14px Inter", "hello")).toBe(5);
    expect(calls).toBe(1);
    // The same string in another font is a different width, not a cache hit.
    expect(metrics.width("20px Inter", "hello")).toBe(10);
    expect(calls).toBe(2);
    expect(metrics.size).toBe(2);
  });

  it("evicts the least recently used width and forgets on clear", () => {
    let calls = 0;
    const metrics = createTextMeasure(
      (text: string) => {
        calls += 1;
        return text.length;
      },
      { limit: 2 },
    );
    metrics.width("f", "a");
    metrics.width("f", "b");
    // A hit refreshes a, so b is the one that goes.
    metrics.width("f", "a");
    metrics.width("f", "c");
    expect(metrics.size).toBe(2);
    metrics.width("f", "a");
    expect(calls).toBe(3);
    metrics.width("f", "b");
    expect(calls).toBe(4);
    metrics.clear();
    expect(metrics.size).toBe(0);
    metrics.width("f", "a");
    expect(calls).toBe(5);
  });

  it("treats a nonsense limit as the default one", () => {
    const metrics = createTextMeasure((text: string) => text.length, { limit: Number.NaN });
    for (let index = 0; index < 500; index += 1) {
      metrics.width("f", `word-${index}`);
    }
    expect(metrics.size).toBe(500);
  });
});
