import { describe, expect, it } from "vite-plus/test";
import {
  bindTriggerField,
  initialTriggerFieldState,
  insertTriggerItem,
  textFieldAdapter,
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
import type { CommandEntry, TriggerDefinition, TriggerFieldState } from "../src/index";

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

describe("trigger field binding", () => {
  function field(): { input: HTMLInputElement; type: (text: string) => void } {
    const input = document.createElement("input");
    document.body.append(input);
    return {
      input,
      type(text) {
        input.value = text;
        input.setSelectionRange(text.length, text.length);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      },
    };
  }

  it("opens on a trigger, filters, reports the query, closes off it and inserts the choice", () => {
    const { input, type } = field();
    const editor = textFieldAdapter(input);
    let state: TriggerFieldState = initialTriggerFieldState([{ char: "@", items: ["Ada", "Grace"] }]);
    const queries: string[] = [];
    const unbind = bindTriggerField(editor, {
      triggers: [{ char: "@", items: ["Ada", "Grace"] }],
      onState: (next) => {
        state = next(state);
      },
      onQueryChange: (query) => queries.push(query),
    });
    expect(state.items.map((item) => item.value)).toEqual(["Ada", "Grace"]);
    type("hi @gr");
    expect(state).toMatchObject({ open: true, start: 3, query: "gr", status: "idle" });
    expect(state.items.map((item) => item.value)).toEqual(["Grace"]);
    expect(queries).toEqual(["gr"]);
    insertTriggerItem(editor, state, { value: "Grace", label: "Grace" });
    expect(input.value).toBe("hi Grace ");
    expect(document.activeElement).toBe(input);
    type("hi Grace x");
    expect(state.open).toBe(false);
    unbind();
    input.remove();
  });

  it("keeps only the latest loader answer and reports loading", async () => {
    const { input, type } = field();
    const resolvers: ((items: string[]) => void)[] = [];
    let state = initialTriggerFieldState(undefined);
    const unbind = bindTriggerField(textFieldAdapter(input), {
      triggers: [{ char: "/", items: () => new Promise((resolve) => resolvers.push(resolve)) }],
      onState: (next) => {
        state = next(state);
      },
    });
    type("/a");
    type("/ab");
    expect(state.status).toBe("loading");
    resolvers[0]!(["stale"]);
    resolvers[1]!(["fresh"]);
    await Promise.resolve();
    await Promise.resolve();
    expect(state).toMatchObject({ status: "idle", query: "ab" });
    expect(state.items.map((item) => item.value)).toEqual(["fresh"]);
    unbind();
    input.remove();
  });
});
