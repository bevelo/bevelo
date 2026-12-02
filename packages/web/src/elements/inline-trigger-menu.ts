// <bevelo-inline-trigger-menu> — a trigger menu on a text field the host
// writes in light DOM: typing a trigger character ("@", "/") opens the
// content and lists the trigger's items. It is the web form of the other
// adapters' `TriggerMenu` editor mode.
//
//   <bevelo-inline-trigger-menu>
//     <input data-part="input">                 or set `editor` to an adapter
//     <div data-slot="content">                 hidden while the menu is closed
//       <div data-part="status"></div>
//       <div data-part="empty">Nobody found</div>
//       <div data-part="list"></div>            the element renders the rows
//     </div>
//   </bevelo-inline-trigger-menu>
//
// `triggers` is the trigger list; `renderItem` replaces a row's content. core's
// trigger-field binding reads the field and loads the items; this element
// writes the rows, the open state and the list state back onto the markup.
//
// Events: `bevelo-query-change` ({ query, trigger }), `bevelo-select`
// ({ value, trigger, arguments, insert }), `bevelo-open-change` ({ open }).
//
// @stable — follows semver.

import { bindTriggerField, initialTriggerFieldState, insertTriggerItem, textFieldAdapter } from "@bevelo/core";
import type { TextEditorAdapter, TriggerDefinition, TriggerFieldState, TriggerMenuDataItem } from "@bevelo/core";
import { elementBase, registerElement } from "../runtime/index";

/** The element's `api`: the same methods the other adapters' `TriggerMenu` controller carries. */
export interface InlineTriggerMenuApi {
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  focus(): void;
  /** Inserts text into the field at its caret. */
  insert(text: string): void;
}

/** What `bevelo-select` carries. */
export interface InlineTriggerMenuSelectDetail {
  readonly value: string;
  readonly trigger?: string | undefined;
  readonly arguments: Record<string, string>;
  readonly insert: (text: string) => void;
}

/** The element's events. */
export interface InlineTriggerMenuEventMap {
  "bevelo-query-change": CustomEvent<{ readonly query: string; readonly trigger?: string | undefined }>;
  "bevelo-select": CustomEvent<InlineTriggerMenuSelectDetail>;
  "bevelo-open-change": CustomEvent<{ readonly open: boolean }>;
}

function emit(host: HTMLElement, name: string, detail: unknown): void {
  host.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
}

export class UiInlineTriggerMenuElement extends elementBase() {
  static readonly tag = "bevelo-inline-trigger-menu";

  #triggers: readonly TriggerDefinition[] = [];
  #editor: TextEditorAdapter | undefined;
  #state: TriggerFieldState = initialTriggerFieldState(undefined);
  #renderItem: ((item: TriggerMenuDataItem) => Node | string) | undefined;
  #unbind: (() => void) | undefined;

  /** The trigger characters the menu opens on, and their items. */
  get triggers(): readonly TriggerDefinition[] {
    return this.#triggers;
  }
  set triggers(value: readonly TriggerDefinition[]) {
    this.#triggers = value;
    this.#state = { ...initialTriggerFieldState(value), open: this.#state.open };
    this.#rebind();
  }

  /** The text editor the menu reads; the `[data-part=input]` field when unset. */
  get editor(): TextEditorAdapter | undefined {
    return this.#editor;
  }
  set editor(value: TextEditorAdapter | undefined) {
    this.#editor = value;
    this.#rebind();
  }

  /** A row's content; the item's label when unset. */
  get renderItem(): ((item: TriggerMenuDataItem) => Node | string) | undefined {
    return this.#renderItem;
  }
  set renderItem(value: ((item: TriggerMenuDataItem) => Node | string) | undefined) {
    this.#renderItem = value;
    this.#render();
  }

  get api(): InlineTriggerMenuApi {
    return {
      open: () => this.#setOpen(true),
      close: () => this.#setOpen(false),
      toggle: () => this.#setOpen(!this.#state.open),
      isOpen: () => this.#state.open,
      focus: () => this.#target()?.focus(),
      insert: (text) => this.#insert(text),
    };
  }

  connectedCallback(): void {
    this.setAttribute("data-slot", "trigger-menu");
    this.addEventListener("click", this.#onClick);
    this.#rebind();
  }

  disconnectedCallback(): void {
    this.removeEventListener("click", this.#onClick);
    this.#unbind?.();
    this.#unbind = undefined;
  }

  #target(): TextEditorAdapter | undefined {
    if (this.#editor !== undefined) return this.#editor;
    const field = this.querySelector<HTMLInputElement | HTMLTextAreaElement>("[data-part='input']");
    return field === null ? undefined : textFieldAdapter(field);
  }

  #rebind(): void {
    this.#unbind?.();
    this.#unbind = undefined;
    if (!this.isConnected) return;
    const target = this.#target();
    if (target !== undefined && this.#triggers.length > 0) {
      this.#unbind = bindTriggerField(target, {
        triggers: this.#triggers,
        onState: (next) => this.#apply(next(this.#state)),
        onQueryChange: (query, details) => emit(this, "bevelo-query-change", { query, trigger: details.trigger }),
      });
    }
    this.#render();
  }

  #apply(next: TriggerFieldState): void {
    const opened = next.open !== this.#state.open;
    this.#state = next;
    this.#render();
    if (opened) emit(this, "bevelo-open-change", { open: next.open });
  }

  #setOpen(open: boolean): void {
    if (open !== this.#state.open) this.#apply({ ...this.#state, open });
  }

  #insert(text: string): void {
    const target = this.#target();
    if (target === undefined) return;
    target.insertText(text);
    target.focus();
  }

  #render(): void {
    if (!this.isConnected) return;
    const state = this.#state;
    for (const content of this.querySelectorAll<HTMLElement>("[data-slot='content']")) content.hidden = !state.open;
    const list = this.querySelector<HTMLElement>("[data-part='list']");
    if (list !== null) {
      list.setAttribute("role", "listbox");
      list.replaceChildren(
        ...state.items.map((item) => {
          const row = document.createElement("div");
          row.setAttribute("role", "option");
          row.dataset["part"] = "option";
          row.dataset["value"] = item.value;
          if (item.disabled === true) {
            row.setAttribute("aria-disabled", "true");
            row.setAttribute("data-disabled", "");
          }
          row.append(this.#renderItem?.(item) ?? item.label ?? item.value);
          return row;
        }),
      );
    }
    const empty = state.items.length === 0;
    for (const part of this.querySelectorAll<HTMLElement>("[data-part='empty'], [data-part='status']")) {
      part.dataset["status"] = state.status;
      part.dataset["count"] = String(state.items.length);
      part.dataset["query"] = state.query;
      part.toggleAttribute("data-loading", state.status === "loading");
      part.toggleAttribute("data-empty", empty);
      if (part.dataset["part"] === "status") part.setAttribute("role", "status");
      else part.hidden = !empty;
    }
  }

  readonly #onClick = (event: Event): void => {
    const row = (event.target as Element | null)?.closest<HTMLElement>("[data-part='option']");
    if (row === null || row === undefined || row.hasAttribute("data-disabled")) return;
    const item = this.#state.items.find((candidate) => candidate.value === row.dataset["value"]);
    if (item === undefined) return;
    const current = this.#state;
    const target = this.#target();
    if (target !== undefined) insertTriggerItem(target, current, item);
    this.#setOpen(false);
    emit(this, "bevelo-select", {
      value: item.value,
      trigger: current.trigger?.char,
      arguments: {},
      insert: (text: string) => this.#insert(text),
    } satisfies InlineTriggerMenuSelectDetail);
  };
}

registerElement(UiInlineTriggerMenuElement.tag, UiInlineTriggerMenuElement as unknown as CustomElementConstructor);

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-inline-trigger-menu": UiInlineTriggerMenuElement;
  }
}
