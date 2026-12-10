import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createTriggerSession } from "../src/trigger-session";
import type { TriggerEditorChange, TriggerSession, TriggerSessionEditor } from "../src/trigger-session";
import type { TriggerDefinition } from "../src/primitives/trigger-menu-logic";

function memoryEditor(initial = "") {
  let text = initial;
  let caret = initial.length;
  let composing = false;
  const listeners = new Set<(change: TriggerEditorChange) => void>();
  const editor: TriggerSessionEditor = {
    element: undefined,
    textBefore(length) {
      const offset = Math.max(0, caret - length);
      return { text: text.slice(offset, caret), offset };
    },
    caret: () => caret,
    rectAt: () => null,
    replace(range, inserted) {
      text = text.slice(0, range.start) + inserted + text.slice(range.end);
      caret = range.start + inserted.length;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    composing: () => composing,
    submit: () => {},
    focus: () => {},
  };
  const emit = (change: TriggerEditorChange): void => {
    for (const listener of Array.from(listeners)) listener(change);
  };
  return {
    editor,
    text: () => text,
    caret: () => caret,
    setComposing(next: boolean) {
      composing = next;
    },
    type(inserted: string, user = true) {
      const range = { start: caret, end: caret };
      text = text.slice(0, caret) + inserted + text.slice(caret);
      caret += inserted.length;
      emit({ type: "input", range, inserted, user });
    },
    moveCaret(next: number) {
      caret = next;
      emit({ type: "selection" });
    },
  };
}

function sessionFor(
  target: ReturnType<typeof memoryEditor>,
  triggers: readonly TriggerDefinition[],
): TriggerSession {
  const session = createTriggerSession({
    triggers: () => triggers,
    editor: () => target.editor,
    onState: () => {},
  });
  session.attach();
  return session;
}

function key(session: TriggerSession, value: string, init: KeyboardEventInit = {}): void {
  session.onKeyDown(new KeyboardEvent("keydown", { key: value, bubbles: true, cancelable: true, ...init }));
}

afterEach(() => {
  vi.useRealTimers();
});

describe("trigger session state", () => {
  it("opens for a user's trigger edit, not for a programmatic write or caret movement", () => {
    const triggers = [{ char: "@", items: ["Ada"] }];
    const typed = memoryEditor("");
    const typedSession = sessionFor(typed, triggers);
    typed.type("@");
    expect(typedSession.state()).toMatchObject({ open: true, active: true, query: "" });
    typedSession.dispose();

    const written = memoryEditor("");
    const writtenSession = sessionFor(written, triggers);
    written.type("@", false);
    expect(writtenSession.state().active).toBe(false);
    writtenSession.dispose();

    const moved = memoryEditor("@ada");
    const movedSession = sessionFor(moved, triggers);
    moved.moveCaret(4);
    expect(movedSession.state().active).toBe(false);
    movedSession.dispose();
  });

  it("keeps an Escape-dismissed match closed, then reopens it with Ctrl+Space", () => {
    const target = memoryEditor("");
    const session = sessionFor(target, [{ char: "@", items: ["Ada"] }]);
    target.type("@");
    key(session, "Escape");
    expect(session.state().active).toBe(false);

    target.type("a");
    expect(session.state().active).toBe(false);

    key(session, " ", { ctrlKey: true });
    expect(session.state()).toMatchObject({ open: true, active: true, query: "a" });
    session.dispose();
  });

  it("closes when the caret leaves the match", () => {
    const target = memoryEditor("");
    const session = sessionFor(target, [{ char: "@", items: ["Ada"] }]);
    target.type("@");
    target.moveCaret(0);
    expect(session.state().active).toBe(false);
    session.dispose();
  });

  it("does not open from composition state", () => {
    const target = memoryEditor("");
    const session = sessionFor(target, [{ char: "@", items: ["Ada"] }]);
    target.setComposing(true);
    target.type("@");
    expect(session.state().active).toBe(false);
    session.dispose();
  });

  it("collects a command argument and completes the insertion", () => {
    const target = memoryEditor("");
    const session = sessionFor(target, [
      {
        char: "/",
        boundary: "start",
        items: [
          {
            value: "assign",
            label: "Assign",
            arguments: [{ name: "user", required: true, items: [{ value: "ada", label: "Ada" }] }],
          },
        ],
      },
    ]);
    target.type("/");
    session.choose("assign");
    expect(target.text()).toBe("/Assign ");
    expect(session.state()).toMatchObject({ active: true, inArguments: true, argument: "user" });

    target.type("a");
    key(session, "Tab");
    expect(target.text()).toBe("/Assign ada ");
    expect(session.state().active).toBe(false);
    session.dispose();
  });

  it("keeps only the latest asynchronous answer", async () => {
    vi.useFakeTimers();
    type Answer = readonly { readonly value: string }[];
    const pending: Array<{ readonly query: string; readonly resolve: (items: Answer) => void }> = [];
    const target = memoryEditor("");
    const session = sessionFor(target, [
      {
        char: "#",
        items: (query) =>
          new Promise<Answer>((resolve) => {
            pending.push({ query, resolve });
          }),
      },
    ]);

    target.type("#");
    target.type("a");
    vi.advanceTimersByTime(150);
    target.type("b");
    vi.advanceTimersByTime(150);
    expect(pending.map((entry) => entry.query)).toEqual(["a", "ab"]);

    pending[0]!.resolve([{ value: "stale" }]);
    await Promise.resolve();
    expect(session.state().items.map((item) => item.value)).toEqual([]);

    pending[1]!.resolve([{ value: "fresh" }]);
    await Promise.resolve();
    expect(session.state().items.map((item) => item.value)).toEqual(["fresh"]);
    session.dispose();
  });
});
