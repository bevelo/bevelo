// The trigger session's native input/textarea editor. DOM event timing,
// composition state, selection notification and undo-preserving replacement
// live here so every framework uses the same field semantics.
//
// Internal module: not a public subpath.

import { notifyListeners } from "@bevelo/runtime/store";
import { caretBoxAt } from "./caret-mirror";
import { diffText } from "../foundation/text-trigger";
import type { TextOffsetRange } from "../foundation/text-trigger";
import type { TriggerEditorChange, TriggerSessionEditor } from "./trigger-session";

/** What a trigger menu's field must be for the session to read its caret. */
export type TriggerFieldElement = HTMLInputElement | HTMLTextAreaElement;

/**
 * The session's editor for an `<input>` or a `<textarea>`. Its `replace` goes
 * through the browser's own insertion command, so one Undo takes the whole
 * insertion back and the typing before it stays on the undo stack.
 */
export function createTriggerFieldEditor(field: TriggerFieldElement): TriggerSessionEditor {
  const listeners = new Set<(change: TriggerEditorChange) => void>();
  let previous = field.value;
  let composing = false;
  let programmatic = false;
  let lastSelection = "";

  const focused = (): boolean => field.ownerDocument.activeElement === field;
  const emit = (change: TriggerEditorChange): void => {
    notifyListeners(listeners, change);
  };

  function noteSelection(): void {
    const key = `${field.selectionStart}:${field.selectionEnd}`;
    if (key === lastSelection) return;
    lastSelection = key;
    emit({ type: "selection" });
  }

  function onBeforeInput(): void {
    if (!composing) previous = field.value;
  }

  function readInput(event: Event, user: boolean): void {
    if ((event as InputEvent).isComposing !== true) composing = false;
    if (composing) return;
    const value = field.value;
    const { range, inserted } = diffText(previous, value);
    previous = value;
    emit({ type: "input", range, inserted, user });
    noteSelection();
  }

  // React reads a controlled field in its own listener at the root, after this
  // one, and microtasks run between a real event's listeners: a render the menu
  // set off first would put the old value back. So the change waits until the
  // event has reached the window.
  function onInput(event: Event): void {
    const user = !programmatic && event.isTrusted;
    const view = field.ownerDocument.defaultView;
    if (view === null || !event.bubbles || !field.isConnected) {
      readInput(event, user);
      return;
    }
    let done = false;
    const run = (seen?: Event): void => {
      if (done || (seen !== undefined && seen !== event)) return;
      done = true;
      view.removeEventListener("input", run);
      readInput(event, user);
    };
    view.addEventListener("input", run);
    // A listener that stopped the event keeps it from the window.
    setTimeout(run);
  }

  function onCompositionStart(): void {
    composing = true;
    previous = field.value;
  }

  function onCompositionEnd(): void {
    composing = false;
    const value = field.value;
    const { range, inserted } = diffText(previous, value);
    previous = value;
    if (range.start !== range.end || inserted !== "") {
      emit({ type: "input", range, inserted, user: true });
    }
  }

  function onBlur(): void {
    composing = false;
    lastSelection = "";
    emit({ type: "selection" });
  }

  const SELECTION_EVENTS = ["keyup", "pointerup", "focus"] as const;

  function attach(): void {
    field.addEventListener("beforeinput", onBeforeInput);
    field.addEventListener("input", onInput);
    field.addEventListener("compositionstart", onCompositionStart);
    field.addEventListener("compositionend", onCompositionEnd);
    field.addEventListener("blur", onBlur);
    field.ownerDocument.addEventListener("selectionchange", noteSelection);
    for (const type of SELECTION_EVENTS) field.addEventListener(type, noteSelection);
  }

  function detach(): void {
    field.removeEventListener("beforeinput", onBeforeInput);
    field.removeEventListener("input", onInput);
    field.removeEventListener("compositionstart", onCompositionStart);
    field.removeEventListener("compositionend", onCompositionEnd);
    field.removeEventListener("blur", onBlur);
    field.ownerDocument.removeEventListener("selectionchange", noteSelection);
    for (const type of SELECTION_EVENTS) field.removeEventListener(type, noteSelection);
  }

  return {
    element: field,
    textBefore(length) {
      if (!focused()) return null;
      const at = field.selectionEnd ?? 0;
      const offset = Math.max(0, at - length);
      return { text: field.value.slice(offset, at), offset };
    },
    caret: () => (focused() && field.selectionStart !== null && field.selectionStart === field.selectionEnd ? field.selectionEnd : null),
    rectAt: (offset) => caretBoxAt(field, offset),
    replace(range, text) {
      programmatic = true;
      try {
        insertFieldText(field, range, text);
      } finally {
        programmatic = false;
      }
      previous = field.value;
    },
    subscribe(listener) {
      if (listeners.size === 0) attach();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) detach();
      };
    },
    composing: () => composing,
    submit: () => field.form?.requestSubmit(),
    focus: () => field.focus(),
  };
}

/** Wraps a native `<input>` or `<textarea>` as a trigger-session editor. */
export function textFieldAdapter(element: TriggerFieldElement): TriggerSessionEditor {
  return createTriggerFieldEditor(element);
}

/**
 * Replaces a range as one native edit, so one Undo takes it back and the typing
 * before it stays. Writing `value` would empty the browser's undo stack;
 * `execCommand` is the only path all three engines undo, and `setRangeText` is
 * the fallback where it is refused.
 */
function insertFieldText(field: TriggerFieldElement, range: TextOffsetRange, text: string): void {
  if (field.ownerDocument.activeElement !== field) field.focus({ preventScroll: true });
  field.setSelectionRange(range.start, range.end);
  let inserted = false;
  try {
    inserted =
      text === "" && range.start !== range.end
        ? field.ownerDocument.execCommand("delete", false)
        : field.ownerDocument.execCommand("insertText", false, text);
  } catch {
    inserted = false;
  }
  if (inserted) return;
  field.setRangeText(text, range.start, range.end, "end");
  field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
}
