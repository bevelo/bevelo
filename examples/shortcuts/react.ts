// The shortcuts example module: a basic page-level example and a scoped one.
//
// @bevelo/shortcuts has no hooks on purpose (one listener, a registry and named
// scopes are policy, not React), so both examples bind through an instance
// created in an effect and disposed on teardown. The hint text is
// formatShortcut, and the aria-keyshortcuts value is the instance's
// keyshortcutsFor, which is the only place that knows a registration's id.
//
// This file is .ts, not .tsx: nothing in the examples registry imports it, so
// the two examples are built with createElement rather than JSX, and the
// variants stay data in the shape the registry uses: an Example with a render
// function.
//
// The clear binding is "mod+backspace" rather than plain "escape": dispatch
// refuses a chord without a command modifier while the keystroke is going into
// a text field, and has no opt-out for that.

import { createElement, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createShortcuts, formatShortcut } from "@bevelo/shortcuts";
import type { Shortcuts } from "@bevelo/shortcuts";
import type { Example } from "../src/types";

/** The keys hint a button shows for its own binding. */
const SAVE_KEYS = "mod+s";
const SCOPE_SAVE_KEYS = "mod+enter";
const SCOPE_CLEAR_KEYS = "mod+backspace";

/** A stack of examples and their log, using the shared layout classes. */
function stack(children: ReactNode): ReactNode {
  return createElement("div", { className: "stack" }, children);
}

/** A row of controls, using the shared layout classes. */
function row(children: ReactNode): ReactNode {
  return createElement("div", { className: "row" }, children);
}

/** The one-line log every example in this repo reports through. */
function log(message: string): ReactNode {
  return createElement("p", { "data-log": true }, message);
}

/**
 * The basic example: a page-level shortcut for a new note and for
 * saving, with the hint and the aria-keyshortcuts value read from the kit rather
 * than typed twice.
 */
function BasicExample(): ReactNode {
  const [status, setStatus] = useState("Press N or the keys to save.");
  const [saveKeyshortcuts, setSaveKeyshortcuts] = useState<string | undefined>(undefined);

  useEffect(() => {
    const shortcuts = createShortcuts();
    const unregisterNew = shortcuts.register("n", () => setStatus("Note created"), {
      id: "new-note",
      description: "New note",
    });
    const unregisterSave = shortcuts.register(SAVE_KEYS, () => setStatus("Saved"), {
      id: "save",
      description: "Save",
    });
    setSaveKeyshortcuts(shortcuts.keyshortcutsFor("save"));
    return () => {
      unregisterNew();
      unregisterSave();
      shortcuts.dispose();
    };
  }, []);

  return stack([
    row(
      createElement(
        "button",
        { type: "button", "aria-keyshortcuts": "N", onClick: () => setStatus("Note created") },
        "New note ",
        createElement("kbd", { "aria-hidden": true }, "N"),
      ),
    ),
    row(
      createElement(
        "button",
        {
          type: "button",
          "aria-keyshortcuts": saveKeyshortcuts,
          onClick: () => setStatus("Saved"),
        },
        "Save ",
        createElement("kbd", { "aria-hidden": true }, formatShortcut(SAVE_KEYS)),
      ),
    ),
    log(status),
  ]);
}

/**
 * The scoped example: both chords are registered in the "note"
 * scope, which the textarea turns on while it has focus, and the save is
 * additionally gated on the note not being empty.
 */
function ScopeExample(): ReactNode {
  const [text, setText] = useState("");
  const [status, setStatus] = useState("Focus the note to turn on its shortcuts.");
  const shortcutsRef = useRef<Shortcuts | undefined>(undefined);
  const textRef = useRef("");

  useEffect(() => {
    const shortcuts = createShortcuts();
    shortcutsRef.current = shortcuts;
    const unregisterSave = shortcuts.register(
      SCOPE_SAVE_KEYS,
      () => setStatus("Characters saved: " + String(textRef.current.trim().length)),
      { id: "save-note", scope: "note", when: () => textRef.current.trim() !== "", description: "Save the note" },
    );
    const unregisterClear = shortcuts.register(
      SCOPE_CLEAR_KEYS,
      () => {
        textRef.current = "";
        setText("");
        setStatus("Cleared");
      },
      { id: "clear-note", scope: "note", description: "Clear the note" },
    );
    return () => {
      unregisterSave();
      unregisterClear();
      shortcuts.dispose();
      shortcutsRef.current = undefined;
    };
  }, []);

  return stack([
    createElement("textarea", {
      "aria-label": "Note",
      placeholder: "Write a note...",
      value: text,
      onChange: (event: { target: { value: string } }) => {
        textRef.current = event.target.value;
        setText(event.target.value);
      },
      onFocus: () => shortcutsRef.current?.setScope("note", true),
      onBlur: () => shortcutsRef.current?.setScope("note", false),
    }),
    log(status),
  ]);
}

/** The two variants, in the shape the examples registry uses. */
export const examples: readonly Example[] = [
  {
    id: "shortcuts-basic",
    title: "Basic",
    description:
      "Two page-level shortcuts and the hint text for one of them: the label in the kbd comes from formatShortcut, so it reads Command on a Mac and Ctrl elsewhere.",
    render: BasicExample,
  },
  {
    id: "shortcuts-scope",
    title: "Scoped",
    description:
      "Both shortcuts are registered in the note scope, which the textarea turns on while it is focused, and the save is gated on the note being non-empty.",
    render: ScopeExample,
  },
];
