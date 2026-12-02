// The editor mode of `TriggerMenu` on Svelte: with children, the menu opens
// from a text field (an `editor` adapter, or the `<TriggerMenuInput>` inside
// it) when a trigger character is typed, and the host composes the panel from
// the parts. core's trigger-field binding reads the field and loads the items;
// this scope keeps its state and hands it to the parts through context.
//
// Internal: not exported from any public subpath.

import { getContext, setContext } from "svelte";
import { bindTriggerField, initialTriggerFieldState, insertTriggerItem, textFieldAdapter } from "@bevelo/core";
import type { TextEditorAdapter, TriggerDefinition, TriggerFieldState } from "@bevelo/core";

/** The imperative surface `TriggerMenu`'s `api()` returns, in either mode. */
export interface TriggerMenuApi {
  /** Opens the panel. */
  open(options?: { readonly trigger?: string | undefined }): void;
  /** Closes the panel. */
  close(): void;
  /** Opens a closed panel, or closes an open one. */
  toggle(): void;
  /** Whether the panel is on screen right now. */
  isOpen(): boolean;
  /** Moves focus back to the trigger or the field. */
  focus(): void;
  /** Inserts text into the field at its caret; a no-op on the button. */
  insert(text: string): void;
}

/** What `onSelect`'s second argument carries. */
export interface TriggerMenuSelectDetails {
  readonly trigger?: string | undefined;
  readonly arguments: Record<string, string>;
  readonly insert: (text: string) => void;
}

/** What `<TriggerMenuEmpty>` and `<TriggerMenuStatus>` snippets receive. */
export interface TriggerMenuListState {
  readonly empty: boolean;
  readonly loading: boolean;
  readonly query: string;
  readonly count: number;
  readonly status: string;
}

/** The props the scope reads, through a getter so they stay live. */
export interface TriggerMenuEditorOptions {
  readonly open?: boolean | undefined;
  readonly editor?: TextEditorAdapter | undefined;
  readonly triggers?: readonly TriggerDefinition[] | undefined;
  readonly onSelect?: ((value: string, details: TriggerMenuSelectDetails) => unknown) | undefined;
  readonly onQueryChange?: ((query: string, details: { readonly trigger?: string | undefined }) => void) | undefined;
}

/** The editor mode's state and the operations its parts call. */
export class TriggerMenuEditorScope {
  #options: () => TriggerMenuEditorOptions;
  field = $state.raw<TriggerFieldState>(initialTriggerFieldState(undefined));
  input = $state.raw<HTMLInputElement | HTMLTextAreaElement | null>(null);

  constructor(options: () => TriggerMenuEditorOptions) {
    this.#options = options;
    this.field = initialTriggerFieldState(options().triggers);
  }

  readonly editor = $derived.by<TextEditorAdapter | undefined>(() => {
    const input = this.input;
    return this.#options().editor ?? (input === null ? undefined : textFieldAdapter(input));
  });
  readonly open = $derived.by(() => this.#options().open ?? this.field.open);
  readonly listState: TriggerMenuListState = $derived.by(() => ({
    empty: this.field.items.length === 0,
    loading: this.field.status === "loading",
    query: this.field.query,
    count: this.field.items.length,
    status: this.field.status,
  }));

  /** Binds the field while an editor and triggers exist; call inside `$effect`. */
  bind(): (() => void) | undefined {
    const target = this.editor;
    const triggers = this.#options().triggers;
    if (target === undefined || triggers === undefined || triggers.length === 0) return undefined;
    return bindTriggerField(target, {
      triggers,
      onState: (next) => {
        this.field = next(this.field);
      },
      onQueryChange: (query, details) => this.#options().onQueryChange?.(query, details),
    });
  }

  setOpen = (next: boolean): void => {
    this.field = { ...this.field, open: next };
  };

  insert = (text: string): void => {
    const target = this.editor;
    if (target === undefined) return;
    target.insertText(text);
    target.focus();
  };

  choose = (value: string, label: string | undefined): void => {
    const target = this.editor;
    const current = this.field;
    if (target !== undefined) insertTriggerItem(target, current, { value, label });
    this.setOpen(false);
    this.#options().onSelect?.(value, { trigger: current.trigger?.char, arguments: {}, insert: this.insert });
  };

  readonly api: TriggerMenuApi = {
    open: () => this.setOpen(true),
    close: () => this.setOpen(false),
    toggle: () => this.setOpen(!this.open),
    isOpen: () => this.open,
    focus: () => this.editor?.focus(),
    insert: (text) => this.insert(text),
  };
}

const SCOPE = Symbol("trigger-menu-editor");

export function provideTriggerMenuEditor(scope: TriggerMenuEditorScope): void {
  setContext(SCOPE, scope);
}

export function triggerMenuEditor(): TriggerMenuEditorScope | undefined {
  return getContext<TriggerMenuEditorScope | undefined>(SCOPE);
}
