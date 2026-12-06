// A token input's value model: offsets, the codec round trip and the range edits.

import { describe, expect, it } from "vite-plus/test";
import {
  normalizeTokenValue,
  replaceTokenValue,
  sameTokenValue,
  sliceTokenValue,
  tokenValueAt,
  tokenValueDeletionEnd,
  tokenValueIdsIn,
  tokenValueLength,
  tokenValueLineBoundary,
  tokenValueText,
  tokenValueWordBoundary,
  withFreshTokenId,
} from "../src/primitives/token-input-model";
import { segmentsFromText, segmentsToText } from "../src/primitives/token-segments-logic";
import type { TokenSegmentCodec, TokenSegments } from "../src/primitives/token-segments-logic";

const a = { type: "file", value: "src/a.ts", label: "a.ts" };
const b = { type: "file", value: "src/b.ts", label: "b.ts" };
const pattern = /\[@([^\]]*)\]\((\w+):([^)]*)\)/g;
const codec: TokenSegmentCodec = {
  parse(text) {
    const parts: (string | { type: string; value: string; label: string })[] = [];
    let last = 0;
    for (const match of text.matchAll(pattern)) {
      if (match.index > last) parts.push(text.slice(last, match.index));
      parts.push({ type: match[2]!, value: match[3]!, label: match[1]! });
      last = match.index + match[0].length;
    }
    if (last < text.length) parts.push(text.slice(last));
    return parts;
  },
  format: (token) => `[@${token.label}](${token.type}:${token.value})`,
};

describe("normalizeTokenValue", () => {
  it("merges text, drops empty text and gives every token an id", () => {
    expect(normalizeTokenValue(["a", "", "b", a, "", "c"])).toEqual(["ab", { ...a, id: "file-src/a.ts" }, "c"]);
  });

  it("keeps a token's id and re-ids a repeat of an earlier one", () => {
    const value = normalizeTokenValue([{ ...a, id: "x" }, { ...b, id: "x" }]);
    expect(value.map((segment) => (typeof segment === "string" ? segment : segment.id))).toEqual(["x", "file-src/b.ts"]);
  });

  it("derives a fresh id past one a later token holds", () => {
    const value = normalizeTokenValue([a, { ...b, id: "file-src/a.ts" }]);
    expect(value.map((segment) => (typeof segment === "string" ? segment : segment.id))).toEqual([
      "file-src/a.ts-2",
      "file-src/a.ts",
    ]);
  });
});

describe("offsets", () => {
  const value = normalizeTokenValue(["ab", a, "cd"]);

  it("counts a token as one offset", () => {
    expect(tokenValueLength(value)).toBe(5);
    expect(tokenValueText(value)).toBe("ab￼cd");
    expect(tokenValueAt(value, 2)?.label).toBe("a.ts");
    expect(tokenValueAt(value, 1)).toBeUndefined();
    expect(tokenValueAt(value, -1)).toBeUndefined();
  });

  it("slices between offsets, keeping a token whole", () => {
    expect(sliceTokenValue(value, 1, 4)).toEqual(["b", value[1], "c"]);
    expect(sliceTokenValue(value, 3)).toEqual(["cd"]);
  });

  it("lists the tokens a range covers", () => {
    expect(tokenValueIdsIn(value, { start: 0, end: 5 })).toEqual(["file-src/a.ts"]);
    expect(tokenValueIdsIn(value, { start: 2, end: 2 })).toEqual([]);
    expect(tokenValueIdsIn(value, { start: 3, end: 5 })).toEqual([]);
  });
});

describe("replaceTokenValue", () => {
  const value = normalizeTokenValue(["ab", a, "cd"]);

  it("inserts text at a caret and merges it with its neighbours", () => {
    expect(replaceTokenValue(value, { start: 2, end: 2 }, ["|"])).toEqual(["ab|", value[1], "cd"]);
  });

  it("removes a token as one offset and joins the text around it", () => {
    expect(replaceTokenValue(value, { start: 2, end: 3 }, [])).toEqual(["abcd"]);
  });

  it("replaces a range with tokens", () => {
    const next = replaceTokenValue(value, { start: 0, end: 2 }, [b]);
    expect(tokenValueText(next)).toBe("￼￼cd");
    expect(next.map((segment) => (typeof segment === "string" ? segment : segment.id))).toEqual([
      "file-src/b.ts",
      "file-src/a.ts",
      "cd",
    ]);
  });
});

describe("deletion boundaries", () => {
  const value = normalizeTokenValue(["one ", a, "two three"]);

  it("stops a word deletion at a token, and takes a token that is next", () => {
    const end = tokenValueLength(value);
    expect(tokenValueWordBoundary(value, end, -1)).toBe(end - "three".length);
    expect(tokenValueWordBoundary(value, 8, -1)).toBe(5);
    expect(tokenValueWordBoundary(value, 5, -1)).toBe(4);
    expect(tokenValueWordBoundary(value, 4, 1)).toBe(5);
  });

  it("finds a line's edges and the newline beyond them", () => {
    const lines = normalizeTokenValue(["ab\ncd"]);
    expect(tokenValueLineBoundary(lines, 5, -1)).toBe(3);
    expect(tokenValueLineBoundary(lines, 3, -1)).toBe(2);
    expect(tokenValueLineBoundary(lines, 0, 1)).toBe(2);
    expect(tokenValueLineBoundary(lines, 2, 1)).toBe(3);
  });

  it("deletes both halves of a surrogate pair and stays inside the value", () => {
    const emoji = normalizeTokenValue(["a\u{1F600}"]);
    expect(tokenValueDeletionEnd("deleteContentBackward", emoji, 3, -1)).toBe(1);
    expect(tokenValueDeletionEnd("deleteContentBackward", emoji, 0, -1)).toBe(0);
    expect(tokenValueDeletionEnd("deleteContentForward", emoji, 3, 1)).toBe(3);
    expect(tokenValueDeletionEnd("deleteWordBackward", value, tokenValueLength(value), -1)).toBe(9);
  });
});

describe("codec round trip", () => {
  it("writes tokens as codec text and reads them back", () => {
    const text = "Summarize [@a.ts](file:src/a.ts) and [@b.ts](file:src/b.ts)\nplease";
    const value = segmentsFromText(text, codec);
    expect(value.filter((segment) => typeof segment !== "string")).toHaveLength(2);
    expect(segmentsToText(value, codec)).toBe(text);
  });

  it("writes labels without a codec", () => {
    expect(segmentsToText(normalizeTokenValue(["hi ", a]), "")).toBe("hi a.ts");
  });

  it("reads a value and its normalized form as the same", () => {
    const value: TokenSegments = ["x", { ...a, id: "t" }];
    expect(sameTokenValue(value, normalizeTokenValue(value))).toBe(true);
    expect(sameTokenValue(value, ["x", { ...a, id: "t", label: "other" }])).toBe(false);
  });
});

describe("withFreshTokenId", () => {
  it("keeps a free id and derives one past those taken", () => {
    const value = normalizeTokenValue([a]);
    expect(withFreshTokenId(value, { ...b, id: "free" }).id).toBe("free");
    expect(withFreshTokenId(value, a).id).toBe("file-src/a.ts-2");
  });
});
