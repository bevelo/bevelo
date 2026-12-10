// Native text field adapter helpers. Trigger-menu editor sessions are owned by
// ./trigger-session; this module only exposes the compatibility element wrapper
// shape the framework adapters still accept.
//
// Internal module: not a public subpath.

import { spliceFieldText } from "../primitives/trigger-menu-logic";

/** What a trigger menu needs from a text editor: its text, its caret, and an edit. */
export interface TextEditorAdapter {
  readonly element: HTMLInputElement | HTMLTextAreaElement;
  getText(): string;
  getCaret(): number;
  /** Replaces `[replaceFrom, replaceTo)` (the selection when absent) with `text`. */
  insertText(text: string, replaceFrom?: number, replaceTo?: number): void;
  focus(): void;
}

/** Wraps a native `<input>` or `<textarea>` as a `TextEditorAdapter`. */
export function textFieldAdapter(element: HTMLInputElement | HTMLTextAreaElement): TextEditorAdapter {
  return {
    element,
    getText: () => element.value,
    getCaret: () => element.selectionStart ?? element.value.length,
    insertText(text, replaceFrom, replaceTo) {
      const from = replaceFrom ?? element.selectionStart ?? element.value.length;
      const to = replaceTo ?? element.selectionEnd ?? from;
      const next = spliceFieldText(element.value, from, to, text);
      element.value = next.value;
      element.setSelectionRange(next.caret, next.caret);
      // A host listening for `input` (a controlled field, a form library) sees
      // the edit the same way it sees typing.
      element.dispatchEvent(new Event("input", { bubbles: true }));
    },
    focus: () => element.focus(),
  };
}
