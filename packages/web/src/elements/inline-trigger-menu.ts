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
// trigger session owns matching, arguments, dismissal, loading order and
// replacement; this element owns DOM composition, rows, ARIA and panel wiring.
//
// Events: `bevelo-query-change` ({ query, trigger, argument }), `bevelo-select`
// ({ value, trigger, arguments, insert }), `bevelo-open-change` ({ open, reason }).
//
// @stable — follows semver.

import type { TextEditorAdapter, TriggerDefinition, TriggerMenuDataItem } from "@bevelo/core";
import {
  closedTriggerSession,
  createTriggerFieldEditor,
  createTriggerPanel,
  createTriggerSession,
} from "@bevelo/core/trigger-session";
import type {
  TriggerFieldElement,
  TriggerLoadStatus,
  TriggerOpenReason,
  TriggerPanel,
  TriggerSelectDetails,
  TriggerSession,
  TriggerSessionEditor,
  TriggerSessionState,
} from "@bevelo/core/trigger-session";
import { elementBase, registerElement } from "../runtime/index";
import { emitHostEvent as emit } from "../strict/element";

/** The element's `api`: the same methods the other adapters' `TriggerMenu` controller carries. */
export interface InlineTriggerMenuApi {
  open(options?: { readonly trigger?: string | undefined }): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  focus(): void;
  /** Inserts text into the field at its caret. */
  insert(text: string): void;
}

/** What `bevelo-select` carries. */
export type InlineTriggerMenuSelectDetail = TriggerSelectDetails & { readonly value: string };

/** The list state mirrored onto the status and empty parts. */
export interface InlineTriggerMenuListState {
  readonly empty: boolean;
  readonly loading: boolean;
  readonly query: string;
  readonly count: number;
  readonly status: TriggerLoadStatus;
}

/** The element's events. */
export interface InlineTriggerMenuEventMap {
  "bevelo-query-change": CustomEvent<{
    readonly query: string;
    readonly trigger?: string | undefined;
    readonly argument?: string | undefined;
  }>;
  "bevelo-select": CustomEvent<InlineTriggerMenuSelectDetail>;
  "bevelo-open-change": CustomEvent<{ readonly open: boolean; readonly reason?: TriggerOpenReason | undefined }>;
}

let triggerMenuCount = 0;

const idPart = (value: string): string => value.replace(/[^A-Za-z0-9_-]+/gu, "-");

function resolveField(node: Element | null): TriggerFieldElement | null {
  if (node === null) return null;
  if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) return node;
  return node.querySelector<TriggerFieldElement>("input, textarea");
}

function listNaming(field: HTMLElement, id: string): Record<string, string> {
  const labelledBy = field.getAttribute("aria-labelledby");
  if (labelledBy !== null) return { "aria-labelledby": labelledBy };
  const labels = Array.from((field as { labels?: NodeListOf<HTMLLabelElement> | null }).labels ?? []);
  if (labels.length > 0) {
    return {
      "aria-labelledby": labels.map((label, index) => (label.id ||= `${id}-label-${index}`)).join(" "),
    };
  }
  const label = field.getAttribute("aria-label");
  return label === null ? {} : { "aria-label": label };
}

function isSessionEditor(editor: TextEditorAdapter | TriggerSessionEditor): editor is TriggerSessionEditor {
  const candidate = editor as Partial<TriggerSessionEditor>;
  return (
    typeof candidate.textBefore === "function" &&
    typeof candidate.caret === "function" &&
    typeof candidate.rectAt === "function" &&
    typeof candidate.replace === "function" &&
    typeof candidate.subscribe === "function" &&
    typeof candidate.composing === "function"
  );
}

export class UiInlineTriggerMenuElement extends elementBase() {
  static readonly tag = "bevelo-inline-trigger-menu";
  static get observedAttributes(): readonly string[] {
    return ["open"];
  }

  readonly #id = `bevelo-trigger-menu-${++triggerMenuCount}`;
  readonly #session: TriggerSession;
  #triggers: readonly TriggerDefinition[] = [];
  #editor: TextEditorAdapter | TriggerSessionEditor | undefined;
  #renderItem: ((item: TriggerMenuDataItem) => Node | string) | undefined;
  #state: TriggerSessionState = closedTriggerSession;
  #statusText = "";
  #controlledOpen: boolean | undefined;
  #editorReference: TriggerSessionEditor | undefined;
  #fieldReference: HTMLElement | null = null;
  #ariaField: HTMLElement | null = null;
  #panelApi: TriggerPanel | undefined;
  #detachSession: (() => void) | undefined;
  #observer: MutationObserver | undefined;

  constructor() {
    super();
    this.#session = createTriggerSession({
      triggers: () => this.#triggers,
      editor: () => this.#editorReference,
      autoHighlight: () => this.autoHighlight,
      onState: (next) => {
        this.#state = next;
        this.#render();
      },
      onOpenChange: (open, details) => emit(this, "bevelo-open-change", { open, reason: details.reason }),
      onQueryChange: (query, details) => emit(this, "bevelo-query-change", { query, trigger: details.trigger, argument: details.argument }),
      onSelect: (value, details) =>
        emit(this, "bevelo-select", { value, trigger: details.trigger, arguments: details.arguments, insert: details.insert }),
      onStatus: (message) => {
        this.#statusText = message;
        this.#renderListState();
      },
    });
  }

  /** The trigger characters the menu opens on, and their items. */
  get triggers(): readonly TriggerDefinition[] {
    return this.#triggers;
  }
  set triggers(value: readonly TriggerDefinition[]) {
    this.#triggers = value;
    this.#render();
  }

  /** The text editor the menu reads; the `[data-part=input]` field when unset. */
  get editor(): TextEditorAdapter | TriggerSessionEditor | undefined {
    return this.#editor;
  }
  set editor(value: TextEditorAdapter | TriggerSessionEditor | undefined) {
    this.#editor = value;
    this.#attach();
    this.#render();
  }

  /** Whether the first match is highlighted as the query changes. */
  autoHighlight = true;

  /** A controlled open value; undefined leaves the session uncontrolled. */
  get open(): boolean | undefined {
    return this.#controlledOpen;
  }
  set open(value: boolean | undefined) {
    this.#controlledOpen = value;
    this.#render();
  }

  /** A row's content; the item's label when unset. */
  get renderItem(): ((item: TriggerMenuDataItem) => Node | string) | undefined {
    return this.#renderItem;
  }
  set renderItem(value: ((item: TriggerMenuDataItem) => Node | string) | undefined) {
    this.#renderItem = value;
    this.#render();
  }

  /** The live list state mirrored onto the markup. */
  get listState(): InlineTriggerMenuListState {
    const count = this.#state.items.length;
    const loading = this.#state.status === "loading";
    return {
      empty: count === 0 && !loading,
      loading,
      query: this.#state.query,
      count,
      status: this.#state.status,
    };
  }

  get api(): InlineTriggerMenuApi {
    return {
      open: (options) => {
        this.#session.openAt(options?.trigger);
      },
      close: () => this.#session.close(),
      toggle: () => {
        if (this.#open()) this.#session.close();
        else this.#session.openAt();
      },
      isOpen: () => this.#open(),
      focus: () => this.#fieldReference?.focus(),
      insert: (text) => this.#session.insert(text),
    };
  }

  connectedCallback(): void {
    this.setAttribute("data-slot", "trigger-menu");
    this.addEventListener("click", this.#onClick);
    this.addEventListener("pointermove", this.#onPointerMove);
    this.addEventListener("pointerdown", this.#onPointerDown);
    this.#observer = new MutationObserver((mutations) => {
      const generated = (target: Node): boolean =>
        target instanceof HTMLElement && target.closest("[data-part='list'], [data-part='status'], [data-part='hint']") !== null;
      if (mutations.every((mutation) => generated(mutation.target))) return;
      this.#attach();
      this.#render();
    });
    this.#observer.observe(this, { childList: true, subtree: true });
    this.#attach();
    this.#render();
  }

  disconnectedCallback(): void {
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("pointermove", this.#onPointerMove);
    this.removeEventListener("pointerdown", this.#onPointerDown);
    this.#observer?.disconnect();
    this.#observer = undefined;
    this.#detach();
    this.#panelApi?.dispose();
    this.#panelApi = undefined;
    this.#session.dispose();
    this.#clearAria();
  }

  attributeChangedCallback(name: string): void {
    if (name === "open") {
      this.#controlledOpen = this.hasAttribute("open");
      this.#render();
    }
  }

  #open(): boolean {
    return this.#controlledOpen ?? this.#state.open;
  }

  #target(): HTMLElement | null {
    const supplied = this.#editor?.element ?? null;
    if (supplied !== null) return supplied;
    return resolveField(this.querySelector("[data-part='input']"));
  }

  #attach(): void {
    this.#detach();
    if (!this.isConnected) return;
    const node = this.#target();
    if (node === null) return;
    this.#fieldReference = node;
    const supplied = this.#editor;
    const richEditor = supplied !== undefined && isSessionEditor(supplied) ? supplied : undefined;
    this.#editorReference = richEditor ?? createTriggerFieldEditor(node as TriggerFieldElement);
    const stop = this.#session.attach();
    const document = node.ownerDocument;
    const onKeyDown = (event: KeyboardEvent): void => {
      const targetNode = event.target;
      if (targetNode instanceof Node && node.contains(targetNode)) this.#session.onKeyDown(event);
    };
    document.addEventListener("keydown", onKeyDown, true);
    this.#detachSession = () => {
      document.removeEventListener("keydown", onKeyDown, true);
      stop();
    };
  }

  #detach(): void {
    this.#detachSession?.();
    this.#detachSession = undefined;
    this.#editorReference = undefined;
    this.#fieldReference = null;
  }

  #clearAria(): void {
    const node = this.#ariaField;
    if (node === null) return;
    node.removeAttribute("aria-autocomplete");
    node.removeAttribute("aria-haspopup");
    node.removeAttribute("aria-controls");
    node.removeAttribute("aria-activedescendant");
    if (node.localName === "input") {
      node.removeAttribute("role");
      node.removeAttribute("aria-expanded");
    }
    this.#ariaField = null;
  }

  #syncAria(): void {
    const node = this.#fieldReference;
    if (node === null) {
      this.#clearAria();
      return;
    }
    if (this.#ariaField !== node) {
      this.#clearAria();
      this.#ariaField = node;
      const combobox = node.localName === "input";
      node.setAttribute("aria-autocomplete", "list");
      node.setAttribute("aria-haspopup", "listbox");
      if (combobox) node.setAttribute("role", "combobox");
    }
    const open = this.#open();
    if (node.localName === "input") node.setAttribute("aria-expanded", String(open));
    if (open) node.setAttribute("aria-controls", `${this.#id}-list`);
    else node.removeAttribute("aria-controls");
    const active =
      open && this.#state.navigated && this.#state.highlighted !== null
        ? `${this.#id}-option-${idPart(this.#state.highlighted)}`
        : null;
    if (active === null) node.removeAttribute("aria-activedescendant");
    else node.setAttribute("aria-activedescendant", active);
  }

  #syncPanel(content: HTMLElement | null): void {
    this.#panelApi ??= createTriggerPanel({
      isOpen: () => this.#open(),
      anchorOffset: () => this.#session.anchorOffset(),
      field: () => this.#fieldReference,
      rectAt: (offset) => this.#editorReference?.rectAt(offset) ?? null,
      dismiss: (reason, event) => this.#session.close(reason as TriggerOpenReason, event),
    });
    this.#panelApi.sync(this.#open() ? content : null);
  }

  #renderListState(): void {
    const state = this.listState;
    for (const hint of this.querySelectorAll<HTMLElement>("[data-part='hint']")) {
      hint.textContent = this.#state.hint;
      hint.hidden = this.#state.hint === "";
    }
    for (const part of this.querySelectorAll<HTMLElement>("[data-part='empty'], [data-part='status']")) {
      part.dataset["status"] = state.status;
      part.dataset["count"] = String(state.count);
      part.dataset["query"] = state.query;
      part.toggleAttribute("data-loading", state.loading);
      part.toggleAttribute("data-empty", state.empty);
      if (part.dataset["part"] === "status") {
        part.setAttribute("role", "status");
        part.setAttribute("aria-live", "polite");
        part.setAttribute("aria-atomic", "true");
        part.textContent = this.#statusText;
      } else {
        part.hidden = !state.empty;
      }
    }
  }

  #render(): void {
    if (!this.isConnected) return;
    const open = this.#open();
    const state = this.#state;
    const content = this.querySelector<HTMLElement>("[data-slot='content']");
    if (content !== null) {
      content.hidden = !open;
      content.id ||= `${this.#id}-content`;
    }
    const list = this.querySelector<HTMLElement>("[data-part='list']");
    if (list !== null) {
      list.id = `${this.#id}-list`;
      list.setAttribute("role", "listbox");
      list.removeAttribute("aria-label");
      list.removeAttribute("aria-labelledby");
      if (this.#fieldReference !== null) {
        for (const [name, value] of Object.entries(listNaming(this.#fieldReference, this.#id))) list.setAttribute(name, value);
      }
      list.replaceChildren(
        ...state.items.map((item) => {
          const row = this.ownerDocument.createElement("div");
          row.id = `${this.#id}-option-${idPart(item.value)}`;
          row.setAttribute("role", "option");
          row.dataset["part"] = "option";
          row.dataset["value"] = item.value;
          row.setAttribute("aria-selected", state.highlighted === item.value ? "true" : "false");
          row.toggleAttribute("data-highlighted", state.highlighted === item.value);
          row.tabIndex = -1;
          if (item.disabled === true) {
            row.setAttribute("aria-disabled", "true");
            row.setAttribute("data-disabled", "");
          }
          row.append(this.#renderItem?.(item) ?? item.label ?? item.value);
          return row;
        }),
      );
    }
    if (this.querySelector("[data-part='empty']") !== null) this.#session.notifyEmptyPart();
    this.#renderListState();
    this.#syncAria();
    this.#syncPanel(content);
  }

  readonly #onClick = (event: Event): void => {
    const row = (event.target as Element | null)?.closest<HTMLElement>("[data-part='option']");
    if (row === null || row === undefined || row.hasAttribute("data-disabled")) return;
    const value = row.dataset["value"];
    if (value !== undefined) this.#session.choose(value, event);
  };

  readonly #onPointerMove = (event: Event): void => {
    const row = (event.target as Element | null)?.closest<HTMLElement>("[data-part='option']");
    if (row === null || row === undefined || row.hasAttribute("data-disabled")) return;
    const value = row.dataset["value"];
    if (value !== undefined) this.#session.highlight(value);
  };

  readonly #onPointerDown = (event: Event): void => {
    const content = (event.target as Element | null)?.closest<HTMLElement>("[data-slot='content']");
    if (content instanceof HTMLElement && this.contains(content)) event.preventDefault();
  };
}

registerElement(UiInlineTriggerMenuElement.tag, UiInlineTriggerMenuElement as unknown as CustomElementConstructor);

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-inline-trigger-menu": UiInlineTriggerMenuElement;
  }
}
