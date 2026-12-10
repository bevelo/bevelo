import { describe, expect, it } from "vite-plus/test";
import {
  commandHighlighted,
  commandKeyAction,
  commandRunnable,
  commandTextSegments,
  filterTriggerItems,
  matchTrigger,
  normalizeTriggerItems,
  resolveCommandFilter,
  spliceFieldText,
  triggerInsertText,
} from "../src/index";
import type { CommandEntry, TriggerDefinition } from "../src/index";

const rows: readonly CommandEntry[] = [
  { value: "calendar", label: "Calendar" },
  { value: "emoji", label: "Search Emoji", keywords: ["smile"] },
  { value: "calculator", label: "Calculator", disabled: true },
  { value: "profile", label: "Profile" },
];

describe("inline command logic", () => {
  it.each([
    [undefined, "cal", ["calendar"]],
    [false, "zzz", ["calendar", "emoji", "profile"]],
    ["contains", "moj", ["emoji"]],
    ["startsWith", "pro", ["profile"]],
    ["startsWith", "file", []],
    ["contains", "smi", ["emoji"]],
    ["contains", "", ["calendar", "emoji", "profile"]],
  ] as const)("filter %s with %j keeps %j, skipping disabled rows", (mode, query, kept) => {
    const runnable = commandRunnable(rows, query, resolveCommandFilter(mode));
    expect(runnable.map((row) => row.value)).toEqual(kept);
  });

  it("highlights the requested row while it is runnable, else the first", () => {
    const runnable = commandRunnable(rows, "", resolveCommandFilter(undefined));
    expect(commandHighlighted(runnable, "profile")).toBe("profile");
    expect(commandHighlighted(runnable, "calculator")).toBe("calendar");
    expect(commandHighlighted([], "profile")).toBeUndefined();
  });

  it.each([
    ["ArrowDown", "profile", { kind: "highlight", value: "calendar", index: 0 }],
    ["ArrowDown", undefined, { kind: "highlight", value: "calendar", index: 0 }],
    ["ArrowUp", "calendar", { kind: "highlight", value: "profile", index: 2 }],
    ["ArrowUp", undefined, { kind: "highlight", value: "profile", index: 2 }],
    ["Home", "profile", { kind: "highlight", value: "calendar", index: 0 }],
    ["End", "calendar", { kind: "highlight", value: "profile", index: 2 }],
    ["Enter", "emoji", { kind: "run", value: "emoji" }],
    ["Enter", undefined, { kind: "run", value: "calendar" }],
  ] as const)("%s from %s", (key, from, expected) => {
    const runnable = commandRunnable(rows, "", resolveCommandFilter(undefined));
    const action = commandKeyAction(runnable, from, key);
    expect(action === undefined ? undefined : { ...action, entry: undefined, value: action.entry.value }).toEqual({
      ...expected,
      entry: undefined,
    });
  });

  it("ignores other keys and empty lists", () => {
    expect(commandKeyAction(rows, "calendar", "a")).toBeUndefined();
    expect(commandKeyAction([], undefined, "ArrowDown")).toBeUndefined();
  });

  it.each([
    ["Composition", "", [{ text: "Composition", match: false }]],
    ["Composition", "pos", [
      { text: "Com", match: false },
      { text: "pos", match: true },
      { text: "ition", match: false },
    ]],
    ["Composition", "COM", [{ text: "Com", match: true }, { text: "position", match: false }]],
    ["Styling", "ing ", [{ text: "Styl", match: false }, { text: "ing", match: true }]],
    ["Styling", "xyz", [{ text: "Styling", match: false }]],
  ] as const)("segments %s around %j", (text, query, segments) => {
    expect(commandTextSegments(text, query)).toEqual(segments);
  });
});

describe("trigger menu logic", () => {
  const slash: TriggerDefinition = { char: "/" };
  const at: TriggerDefinition = { char: "@", spaces: 1 };

  it.each([
    ["/he", 3, { char: "/", start: 0, query: "he" }],
    ["say /he", 7, { char: "/", start: 4, query: "he" }],
    ["a/he", 4, undefined],
    ["/he llo", 7, undefined],
    ["@ada lo", 7, { char: "@", start: 0, query: "ada lo" }],
    ["hi", 2, undefined],
    ["", 0, undefined],
  ] as const)("%j at %i", (text, caret, expected) => {
    const match = matchTrigger(text, caret, [slash, at]);
    expect(match === undefined ? undefined : { char: match.trigger.char, start: match.start, query: match.query }).toEqual(
      expected,
    );
  });

  it("honours start, any and maxLength", () => {
    expect(matchTrigger("x /a", 4, [{ char: "/", boundary: "start" }])).toBeUndefined();
    expect(matchTrigger("x/a", 3, [{ char: "/", boundary: "any" }])?.query).toBe("a");
    expect(matchTrigger("/abcd", 5, [{ char: "/", maxLength: 3 }])).toBeUndefined();
  });

  it("normalizes, filters and inserts", () => {
    const items = normalizeTriggerItems(["Ada", { value: "grace", label: "Grace", keywords: ["hopper"] }]);
    expect(items).toEqual([{ value: "Ada", label: "Ada" }, { value: "grace", label: "Grace", keywords: ["hopper"] }]);
    expect(filterTriggerItems(items, "hop").map((item) => item.value)).toEqual(["grace"]);
    expect(filterTriggerItems(items, "a", "startsWith").map((item) => item.value)).toEqual(["Ada"]);
    expect(filterTriggerItems(items, "zz", false)).toHaveLength(2);
    expect(triggerInsertText(undefined, { value: "grace", label: "Grace" })).toBe("Grace ");
    expect(triggerInsertText({ char: "@", insert: (item) => "@" + item.value }, { value: "grace" })).toBe("@grace");
    expect(spliceFieldText("hi /gr there", 3, 6, "Grace ")).toEqual({ value: "hi Grace  there", caret: 9 });
  });
});
