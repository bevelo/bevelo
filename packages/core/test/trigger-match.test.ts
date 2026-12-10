import { describe, expect, it } from "vite-plus/test";
import {
  diffText,
  findTriggerMatch,
  isValidTriggerQuery,
  mapDismissedMatch,
  normalizeTriggerText,
} from "../src/foundation/text-trigger";

describe("trigger text matching", () => {
  it("finds the nearest valid trigger before the caret", () => {
    const match = findTriggerMatch("hi @ada /he", 0, [{ char: "@" }, { char: "/" }]);
    expect(match).toMatchObject({ start: 8, query: "he" });
    expect(match?.trigger.char).toBe("/");
  });

  it("treats full-width trigger forms as their ASCII forms", () => {
    expect(normalizeTriggerText("＠ada")).toBe("@ada");
    expect(findTriggerMatch("＠ada", 0, [{ char: "@" }])).toMatchObject({ start: 0, query: "ada" });
  });

  it("accepts opening punctuation before a word-boundary trigger", () => {
    expect(findTriggerMatch("hello (@ad", 0, [{ char: "@" }])).toMatchObject({ start: 7, query: "ad" });
    expect(findTriggerMatch("hello x@ad", 0, [{ char: "@" }])).toBeUndefined();
  });

  it("enforces spaces, newlines, length, and per-character patterns", () => {
    expect(isValidTriggerQuery("ada lo", { char: "@", spaces: 1 })).toBe(true);
    expect(isValidTriggerQuery("ada  lo", { char: "@", spaces: 2 })).toBe(false);
    expect(isValidTriggerQuery("ada\nlo", { char: "@", spaces: 3 })).toBe(false);
    expect(isValidTriggerQuery("x".repeat(51), { char: "@" })).toBe(false);
    expect(isValidTriggerQuery("abc123", { char: "@", pattern: /[a-z]/ })).toBe(false);
  });

  it("does not carry regex lastIndex state across characters", () => {
    const pattern = /[a-z]/g;
    expect(isValidTriggerQuery("abc", { char: "@", pattern })).toBe(true);
    expect(isValidTriggerQuery("abc", { char: "@", pattern })).toBe(true);
  });

  it("moves dismissed matches through edits and forgets them when the trigger is edited", () => {
    const dismissed = { char: "@", start: 4, end: 8 };
    expect(mapDismissedMatch(dismissed, { start: 0, end: 0 }, 2)).toEqual({ char: "@", start: 6, end: 10 });
    expect(mapDismissedMatch(dismissed, { start: 6, end: 7 }, 3)).toEqual({ char: "@", start: 4, end: 10 });
    expect(mapDismissedMatch(dismissed, { start: 4, end: 5 }, 0)).toBeUndefined();
    expect(mapDismissedMatch(dismissed, { start: 9, end: 10 }, 1)).toEqual(dismissed);
  });

  it("diffs text as one replaced range", () => {
    expect(diffText("hello world", "hello brave world")).toEqual({
      range: { start: 6, end: 6 },
      inserted: "brave ",
    });
    expect(diffText("abcdef", "abqef")).toEqual({
      range: { start: 2, end: 4 },
      inserted: "q",
    });
  });
});
