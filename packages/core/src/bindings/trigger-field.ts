// A text field that opens a trigger menu: typing "/" or "@" reports a session
// (which trigger, where it starts, the query after it, the items for it) and
// leaving the trigger closes it.
//
// ../primitives/trigger-menu-logic decides what a caret position means; this
// module owns the effects: the field's input listener, the loader's
// AbortController and promise settlement, and the edit a chosen item writes.
// Every adapter's `TriggerMenu` in editor mode binds a field through it.
//
// Internal module: not a public subpath.

import {
  filterTriggerItems,
  matchTrigger,
  normalizeTriggerItems,
  spliceFieldText,
  triggerInsertText,
} from "../primitives/trigger-menu-logic";
import type { TriggerDefinition, TriggerMenuDataItem } from "../primitives/trigger-menu-logic";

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

/** Where a trigger menu's field stands. */
export interface TriggerFieldState {
  readonly open: boolean;
  readonly items: readonly TriggerMenuDataItem[];
  /** Where the active trigger character sits in the text. */
  readonly start: number;
  readonly query: string;
  readonly status: "idle" | "loading" | "error";
  readonly trigger?: TriggerDefinition | undefined;
}

/** The closed state a field starts in: the first trigger's fixed items, so a host can show them. */
export function initialTriggerFieldState(triggers: readonly TriggerDefinition[] | undefined): TriggerFieldState {
  const first = triggers?.[0]?.items;
  return { open: false, items: Array.isArray(first) ? normalizeTriggerItems(first) : [], start: 0, query: "", status: "idle" };
}

export interface TriggerFieldOptions {
  readonly triggers: readonly TriggerDefinition[];
  /** Reports every state change, including each keystroke's query. */
  readonly onState: (next: (previous: TriggerFieldState) => TriggerFieldState) => void;
  /** Reports the query each time an active trigger's text changes. */
  readonly onQueryChange?: ((query: string, details: { readonly trigger: string }) => void) | undefined;
}

/**
 * Listens to the editor's field and reports trigger sessions. A loader's
 * answer is kept only while its request is the latest; a newer keystroke
 * aborts the one in flight. Returns the unbind.
 */
export function bindTriggerField(editor: TextEditorAdapter, options: TriggerFieldOptions): () => void {
  let pending: AbortController | null = null;
  const onInput = (): void => {
    const match = matchTrigger(editor.getText(), editor.getCaret(), options.triggers);
    if (match === undefined) {
      pending?.abort();
      pending = null;
      options.onState((previous) => (previous.open ? { ...previous, open: false } : previous));
      return;
    }
    const { trigger, start, query } = match;
    options.onQueryChange?.(query, { trigger: trigger.char });
    const source = trigger.items;
    if (typeof source === "function") {
      pending?.abort();
      const request = new AbortController();
      pending = request;
      options.onState((previous) => ({ ...previous, open: true, start, query, status: "loading", trigger }));
      source(query, { signal: request.signal }).then(
        (loaded) => {
          if (request.signal.aborted) return;
          options.onState(() => ({ open: true, items: normalizeTriggerItems(loaded), start, query, status: "idle", trigger }));
        },
        () => {
          if (!request.signal.aborted) options.onState((previous) => ({ ...previous, status: "error" }));
        },
      );
      return;
    }
    const items = filterTriggerItems(normalizeTriggerItems(source), query, trigger.filter);
    options.onState(() => ({ open: true, items, start, query, status: "idle", trigger }));
  };
  editor.element.addEventListener("input", onInput);
  return () => {
    pending?.abort();
    editor.element.removeEventListener("input", onInput);
  };
}

/**
 * Writes a chosen item over the active trigger and its query, the trigger's
 * `insert` deciding the text, and puts focus back in the field.
 */
export function insertTriggerItem(
  editor: TextEditorAdapter,
  state: TriggerFieldState,
  item: { readonly value: string; readonly label?: string | undefined },
): void {
  editor.insertText(triggerInsertText(state.trigger, item), state.start, editor.getCaret());
  editor.focus();
}
