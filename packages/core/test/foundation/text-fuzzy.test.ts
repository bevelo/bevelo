import { describe, expect, it } from "vite-plus/test";
import { filterItems, foldSearchText, rankItems } from "../../src/foundation/lists/filter";
import { fuzzyMatch, fuzzyScore, rankFuzzy } from "../../src/foundation/text-fuzzy";

interface Labelled {
  readonly id: string;
  readonly label: string;
}

const commands: readonly Labelled[] = [
  { id: "sidebar", label: "Sidebar" },
  { id: "settings", label: "Settings" },
  { id: "user-settings", label: "User Settings" },
  { id: "user-settings-advanced", label: "User Settings Advanced" },
  { id: "save", label: "Save" },
];

const labels = (items: readonly Labelled[]): string[] => items.map((item) => item.label);

describe("fuzzyMatch", () => {
  it("scores the whole text as an exact match", () => {
    expect(fuzzyMatch("Settings", "settings")).toEqual({
      score: 1,
      ranges: [{ start: 0, end: 8 }],
    });
  });

  it("answers an empty query with a full score and nothing highlighted", () => {
    expect(fuzzyMatch("Settings", "")).toEqual({ score: 1, ranges: [] });
    expect(fuzzyMatch("Settings", "   ")).toEqual({ score: 1, ranges: [] });
  });

  it("scores nothing when the letters are not there in order", () => {
    expect(fuzzyScore("Settings", "sx")).toBe(0);
    expect(fuzzyScore("Settings", "xt")).toBe(0);
    expect(fuzzyScore("", "a")).toBe(0);
    expect(fuzzyScore("Settings", "settingss")).toBe(0);
  });

  it("folds case and accents the way foldSearchText does", () => {
    expect(fuzzyScore("Café", "cafe")).toBe(1);
    expect(fuzzyScore("Café", "CAFÉ")).toBe(1);
    expect(fuzzyScore("ÜBER", "uber")).toBe(1);
    expect(fuzzyScore("İstanbul", "istanbul")).toBe(1);
    expect(fuzzyMatch("Café", "cafe").ranges).toEqual([{ start: 0, end: 4 }]);
    // A decomposed accent is one grapheme, so the range covers both code units.
    expect(fuzzyMatch("Cafe\u0301", "cafe").ranges).toEqual([{ start: 0, end: 5 }]);
  });

  it("keeps the bands in order: prefix, word start, substring, then letters", () => {
    const prefix = fuzzyScore("Settings", "set");
    const wordStart = fuzzyScore("User Settings", "set");
    const substring = fuzzyScore("Resetting", "set");
    const letters = fuzzyScore("Save Everything Today", "set");
    expect(prefix).toBeGreaterThan(wordStart);
    expect(wordStart).toBeGreaterThan(substring);
    expect(substring).toBeGreaterThan(letters);
    expect(letters).toBeGreaterThan(0);
  });

  it("finds initials, which a substring filter cannot", () => {
    expect(fuzzyScore("Sidebar", "sd")).toBeGreaterThan(0);
    expect(fuzzyScore("User Settings", "usr st")).toBeGreaterThan(0);
    expect(rankItems(commands, "sd", (item) => item.label)).toEqual([]);
    expect(rankItems(commands, "usr st", (item) => item.label)).toEqual([]);
  });

  it("prefers a run over letters scattered through the same text", () => {
    expect(fuzzyScore("Sidebar", "side")).toBeGreaterThan(fuzzyScore("Sidebar", "sdr"));
  });

  it("highlights the letters it matched, in the original's offsets", () => {
    expect(fuzzyMatch("Sidebar", "sd").ranges).toEqual([
      { start: 0, end: 1 },
      { start: 2, end: 3 },
    ]);
    // "st" is the initials of one two-letter run and the start of another, so it is
    // two ranges: one per run of matched letters.
    expect(fuzzyMatch("User Settings", "st").ranges).toEqual([
      { start: 5, end: 6 },
      { start: 7, end: 8 },
    ]);
    expect(fuzzyMatch("Café Menu", "menu").ranges).toEqual([{ start: 5, end: 9 }]);
  });

  it("merges touching ranges into one span", () => {
    expect(fuzzyMatch("Sidebar", "side").ranges).toEqual([{ start: 0, end: 4 }]);
  });

  it("points an emoji range at the whole cluster", () => {
    const text = "🎉 Party";
    expect(fuzzyMatch(text, "party").ranges).toEqual([{ start: 3, end: 8 }]);
  });

  it("requires the tokens in the order they were typed", () => {
    expect(fuzzyScore("User Settings", "usr st")).toBeGreaterThan(0);
    expect(fuzzyScore("User Settings", "st usr")).toBe(0);
  });

  it("scores a token pair that spans everything above a pair that does not", () => {
    const whole = fuzzyScore("User Settings", "user settings");
    const partial = fuzzyScore("User Settings Advanced", "user settings");
    expect(whole).toBe(1);
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(whole);
  });

  it("counts a match at the end of a word as a word start", () => {
    expect(fuzzyMatch("Save and continue", "cont").ranges).toEqual([{ start: 9, end: 13 }]);
  });
});

describe("rankFuzzy", () => {
  it("puts the initials match first for a two-word query", () => {
    expect(labels(rankFuzzy(commands, "usr st", (item) => item.label).map((hit) => hit.item)).slice(0, 2)).toEqual([
      "User Settings",
      "User Settings Advanced",
    ]);
  });

  it("finds the sidebar from its initials, which no substring filter does", () => {
    const found = labels(rankFuzzy(commands, "sd", (item) => item.label).map((hit) => hit.item));
    expect(found[0]).toBe("Sidebar");
    expect(found.length).toBeGreaterThan(0);
    expect(rankItems(commands, "sd", (item) => item.label)).toEqual([]);
  });

  it("puts an exact label above a prefix of a longer one", () => {
    const items: readonly Labelled[] = [
      { id: "a", label: "Settings Advanced" },
      { id: "b", label: "Settings" },
    ];
    expect(labels(rankFuzzy(items, "settings", (item) => item.label).map((hit) => hit.item))).toEqual([
      "Settings",
      "Settings Advanced",
    ]);
  });

  it("keeps the original order when scores tie", () => {
    const items: readonly Labelled[] = [
      { id: "a", label: "User Settings" },
      { id: "b", label: "User Settings Panel" },
    ];
    expect(rankFuzzy(items, "usr st", (item) => item.label).map((hit) => hit.item.id)).toEqual(["a", "b"]);
  });

  it("returns everything in order for an empty query", () => {
    const hits = rankFuzzy(commands, "", (item) => item.label);
    expect(hits.map((hit) => hit.item.id)).toEqual(commands.map((command) => command.id));
    expect(hits.every((hit) => hit.score === 1 && hit.ranges.length === 0)).toBe(true);
  });

  it("drops the items that do not match", () => {
    expect(labels(rankFuzzy(commands, "zzz", (item) => item.label).map((hit) => hit.item))).toEqual([]);
  });

  it("scores an item by its best piece", () => {
    const items = [
      { id: "one", label: "Save", keywords: ["persist"] as const },
      { id: "two", label: "Open", keywords: [] as const },
    ];
    const hits = rankFuzzy(items, "persist", (item) => [item.label, ...item.keywords]);
    expect(hits.map((hit) => hit.item.id)).toEqual(["one"]);
    expect(hits[0]?.ranges).toEqual([{ start: 0, end: 7 }]);
  });

  it("keeps at most the limit asked for", () => {
    expect(rankFuzzy(commands, "", (item) => item.label, { limit: 2 }).length).toBe(2);
    expect(rankFuzzy(commands, "", (item) => item.label, { limit: 0 })).toEqual([]);
  });

  it("finds what the substring filter over the same list does, and more", () => {
    const byFilter = labels(rankItems(commands, "set", (item) => item.label));
    const byFuzzy = labels(rankFuzzy(commands, "set", (item) => item.label).map((hit) => hit.item));
    for (const label of byFilter) {
      expect(byFuzzy).toContain(label);
    }
    expect(byFuzzy).toContain("User Settings");
  });

  it("agrees with foldSearchText on the cases the fold makes equal", () => {
    const pairs: readonly (readonly [string, string])[] = [
      ["Café", "cafe"],
      ["CAFÉ", "cafe"],
      ["e\u0301", "e"],
      ["İstanbul", "istanbul"],
    ];
    for (const [sample, query] of pairs) {
      expect(foldSearchText(sample)).toBe(foldSearchText(query));
      expect(fuzzyScore(sample, query)).toBe(1);
    }
    expect(filterItems(["Café", "CAFÉ", "e\u0301"], "cafe", (item) => item).length).toBe(2);
  });
});
