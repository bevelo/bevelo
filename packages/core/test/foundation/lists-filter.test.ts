import { describe, expect, it } from "vite-plus/test";
import {
  filterItems,
  foldSearchText,
  matchesQuery,
  matchScore,
  rankItems,
} from "../../src/foundation/lists/filter";
import {
  findRows,
  nextMatch,
  rowText,
} from "../../src/foundation/lists/findable-rows";

interface Labelled {
  readonly id: string;
  readonly label: string;
}

const rows: readonly Labelled[] = [
  { id: "a", label: "Apple" },
  { id: "b", label: "Banana" },
  { id: "c", label: "Cherry" },
];

describe("foldSearchText", () => {
  it("lowercases and strips accents", () => {
    expect(foldSearchText("Café")).toBe("cafe");
    expect(foldSearchText("ÜBER")).toBe("uber");
    expect(foldSearchText("e\u0301")).toBe("e");
    expect(foldSearchText("İstanbul")).toBe("istanbul");
  });

  it("collapses whitespace, including the spaces that look like one", () => {
    expect(foldSearchText("  a \t b\n")).toBe("a b");
    expect(foldSearchText("a\u00a0b")).toBe("a b");
    expect(foldSearchText("a\u202fb")).toBe("a b");
  });

  it("leaves scripts without case or accents alone", () => {
    expect(foldSearchText("日本語")).toBe("日本語");
    expect(foldSearchText("🎉 Party")).toBe("🎉 party");
  });

  it("answers the empty string with the empty string", () => {
    expect(foldSearchText("")).toBe("");
    expect(foldSearchText("   ")).toBe("");
  });
});

describe("matchesQuery", () => {
  it("matches a folded substring in either direction", () => {
    expect(matchesQuery("Apple", "app")).toBe(true);
    expect(matchesQuery("Apple", "APPLE")).toBe(true);
    expect(matchesQuery("Café", "cafe")).toBe(true);
    expect(matchesQuery("cafe", "café")).toBe(true);
  });

  it("treats an empty query as matching everything", () => {
    expect(matchesQuery("Apple", "")).toBe(true);
    expect(matchesQuery("", "")).toBe(true);
    expect(matchesQuery("", "a")).toBe(false);
  });

  it("answers false for a query nothing contains", () => {
    expect(matchesQuery("Apple", "zzz")).toBe(false);
  });
});

describe("matchScore", () => {
  it("ranks exact, prefix, word start, substring and nothing", () => {
    expect(matchScore("apple", "apple")).toBe(4);
    expect(matchScore("Café", "cafe")).toBe(4);
    expect(matchScore("apple pie", "app")).toBe(3);
    expect(matchScore("save and continue", "cont")).toBe(2);
    expect(matchScore("contribute", "trib")).toBe(1);
    expect(matchScore("apple", "zzz")).toBe(0);
    expect(matchScore("", "a")).toBe(0);
  });

  it("scores everything the same for an empty query", () => {
    expect(matchScore("apple", "")).toBe(1);
    expect(matchScore("", "")).toBe(1);
    expect(matchScore("apple", "   ")).toBe(1);
  });

  it("ignores the padding around a query", () => {
    expect(matchScore("apple pie", " app ")).toBe(3);
  });
});

describe("filterItems", () => {
  it("keeps the rows a query leaves, in their own order", () => {
    const found = filterItems(rows, "an", (row) => row.label);
    expect(found.map((row) => row.id)).toEqual(["b"]);
    expect(found[0]).toBe(rows[1]);
  });

  it("returns every row for an empty query, as a copy", () => {
    const found = filterItems(rows, "", (row) => row.label);
    expect(found).toEqual(rows);
    expect(found).not.toBe(rows);
  });

  it("returns nothing when the query matches nothing", () => {
    expect(filterItems(rows, "zzz", (row) => row.label)).toEqual([]);
  });

  it("matches any of an item's pieces", () => {
    const items = [
      { id: "one", label: "Save", keywords: ["persist"] as const },
      { id: "two", label: "Open", keywords: [] as const },
    ];
    const found = filterItems(items, "persist", (item) => [item.label, ...item.keywords]);
    expect(found.map((item) => item.id)).toEqual(["one"]);
  });

  it("handles an empty list", () => {
    expect(filterItems([], "a", () => "")).toEqual([]);
  });
});

describe("rankItems", () => {
  const labelled: readonly Labelled[] = [
    { id: "one", label: "Contribute" },
    { id: "two", label: "Save and continue" },
    { id: "three", label: "Continue" },
  ];

  it("puts the best match first, prefixes over word starts", () => {
    const found = rankItems(labelled, "cont", (row) => row.label);
    expect(found.map((row) => row.id)).toEqual(["one", "three", "two"]);
  });

  it("puts an exact match above a prefix", () => {
    const found = rankItems(labelled, "continue", (row) => row.label);
    expect(found.map((row) => row.id)).toEqual(["three", "two"]);
  });

  it("keeps the original order when scores tie", () => {
    const tied: readonly Labelled[] = [
      { id: "a", label: "Abc" },
      { id: "b", label: "Abcdef" },
    ];
    expect(rankItems(tied, "abc", (row) => row.label).map((row) => row.id)).toEqual(["a", "b"]);
  });

  it("returns every row in order for an empty query", () => {
    expect(rankItems(labelled, "", (row) => row.label).map((row) => row.id)).toEqual([
      "one",
      "two",
      "three",
    ]);
  });

  it("returns nothing when the query matches nothing", () => {
    expect(rankItems(labelled, "zzz", (row) => row.label)).toEqual([]);
  });
});

describe("rowText", () => {
  it("joins a row's pieces with a space, so cells are not glued into a word", () => {
    expect(rowText("Alpha")).toBe("Alpha");
    expect(rowText(["ab", "cd"])).toBe("ab cd");
    expect(rowText([])).toBe("");
  });
});

describe("findRows", () => {
  const table = [
    { index: 0, text: "Alpha" },
    { index: 2, text: ["Beta", "cell"] },
    { index: 5, text: "Café" },
  ];

  it("reports the indexes of the rows that match, ascending", () => {
    expect(findRows(table, "cell")).toEqual([2]);
    expect(findRows(table, "cafe")).toEqual([5]);
    expect(findRows(table, "a")).toEqual([0, 2, 5]);
  });

  it("does not match across the space between two cells", () => {
    expect(findRows([{ index: 0, text: ["ab", "cd"] }], "abcd")).toEqual([]);
  });

  it("matches nothing for an empty query", () => {
    expect(findRows(table, "")).toEqual([]);
    expect(findRows(table, "   ")).toEqual([]);
  });

  it("matches nothing when the query matches nothing", () => {
    expect(findRows(table, "zzz")).toEqual([]);
    expect(findRows([], "a")).toEqual([]);
  });
});

describe("nextMatch", () => {
  const matches = [2, 5, 9];

  it("starts at the nearest match when nothing was shown yet", () => {
    expect(nextMatch(matches, null, 1)).toBe(2);
    expect(nextMatch(matches, null, -1)).toBe(9);
  });

  it("steps past the row on screen instead of landing on it again", () => {
    expect(nextMatch(matches, 2, 1)).toBe(5);
    expect(nextMatch(matches, 5, -1)).toBe(2);
    expect(nextMatch(matches, 4, 1)).toBe(5);
    expect(nextMatch(matches, 6, -1)).toBe(5);
  });

  it("wraps around, and stops at the end when wrapping is off", () => {
    expect(nextMatch(matches, 9, 1)).toBe(2);
    expect(nextMatch(matches, 2, -1)).toBe(9);
    expect(nextMatch(matches, 9, 1, { wrap: false })).toBeNull();
    expect(nextMatch(matches, 2, -1, { wrap: false })).toBeNull();
  });

  it("answers null when there is nothing to step to", () => {
    expect(nextMatch([], null, 1)).toBeNull();
    expect(nextMatch([], 5, -1)).toBeNull();
  });
});
