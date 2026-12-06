// What choosing an item writes: the default insertion, or only the host's own
// text when `onSelect` calls `insert`, for text fields and token hosts alike.

import { describe, expect, it, vi } from "vite-plus/test";
import { createTriggerSession } from "../src/trigger-menu-session";
import type { TriggerSelectDetails, TriggerSessionEditor } from "../src/trigger-menu-session";
import type { TriggerTokenSink } from "../src/trigger-field-context";

function choose(onSelect?: (value: string, details: TriggerSelectDetails) => unknown, sink?: TriggerTokenSink): string {
  let text = "hi @ad";
  const editor: TriggerSessionEditor = {
    element: undefined,
    textBefore: (length) => ({ text: text.slice(-length), offset: Math.max(0, text.length - length) }),
    caret: () => text.length,
    rectAt: () => null,
    replace: (range, next) => {
      text = text.slice(0, range.start) + next + text.slice(range.end);
    },
    subscribe: () => () => {},
    composing: () => false,
    submit: () => {},
    focus: () => {},
  };
  const session = createTriggerSession({
    triggers: () => [{ char: "@", items: [{ value: "ada", label: "Ada" }] }],
    editor: () => editor,
    onState: () => {},
    ...(onSelect === undefined ? {} : { onSelect }),
    ...(sink === undefined ? {} : { tokenSink: () => sink }),
  });
  session.attach();
  session.reopen();
  session.choose("ada");
  session.dispose();
  return text;
}

describe("choosing a trigger menu item", () => {
  it("writes the trigger and label over the match", () => {
    expect(choose()).toBe("hi @Ada ");
  });

  it("writes only the host's text when onSelect inserts", () => {
    expect(choose((_value, details) => details.insert("Countess Lovelace"))).toBe("hi Countess Lovelace");
  });

  it("adds no token when onSelect inserts", () => {
    const sink = vi.fn<TriggerTokenSink>();
    expect(choose((_value, details) => details.insert("Ada L."), sink)).toBe("hi Ada L.");
    expect(sink).not.toHaveBeenCalled();
  });
});
