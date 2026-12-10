// The editor mode of `TriggerMenu` on Svelte: with children, the menu opens
// from a text field (an `editor` adapter, or the `<TriggerMenuInput>` inside
// it) when a trigger character is typed, and the host composes the panel from
// the parts.
//
// core's trigger session owns matching, arguments, dismissal, loading order and
// replacement; this scope owns Svelte reactivity, composition and DOM wiring.
//
// Internal: not exported from any public subpath.

import { createContextScope } from "./headless.svelte.js";
import type { ChangeDetails, TextEditorAdapter, TriggerDefinition, TriggerMenuDataItem } from "@bevelo/core";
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
export type TriggerMenuSelectDetails = TriggerSelectDetails;

/** What `<TriggerMenuEmpty>` and `<TriggerMenuStatus>` snippets receive. */
export interface TriggerMenuListState {
  readonly empty: boolean;
  readonly loading: boolean;
  readonly query: string;
  readonly count: number;
  readonly status: TriggerLoadStatus;
}

/** What a `<TriggerMenuList>` snippet receives. */
export interface TriggerMenuItemsState extends TriggerMenuListState {
  readonly items: readonly TriggerMenuDataItem[];
  readonly open: boolean;
  readonly trigger: string | null;
  readonly argument: string | null;
}

/** The props the scope reads, through a getter so they stay live. */
export interface TriggerMenuEditorOptions {
  readonly open?: boolean | undefined;
  readonly editor?: TextEditorAdapter | TriggerSessionEditor | undefined;
  readonly triggers?: readonly TriggerDefinition[] | undefined;
  readonly autoHighlight?: boolean | undefined;
  readonly onSelect?: ((value: string, details: TriggerMenuSelectDetails) => unknown) | undefined;
  readonly onQueryChange?:
    | ((query: string, details: { readonly trigger?: string | undefined; readonly argument?: string | undefined }) => void)
    | undefined;
  readonly onOpenChange?: ((open: boolean, details?: ChangeDetails<TriggerOpenReason>) => void) | undefined;
}

const EMPTY_TRIGGERS: readonly TriggerDefinition[] = [];

/** An item value as an id fragment, so every option's id is a valid attribute. */
export const triggerMenuIdPart = (value: string): string => value.replace(/[^A-Za-z0-9_-]+/gu, "-");

/** The field's own element, which may sit inside whatever composition produced it. */
function resolveField(node: Element | null): TriggerFieldElement | null {
  if (node === null) return null;
  if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) return node;
  return node.querySelector<TriggerFieldElement>("input, textarea");
}

/** How the list is named: like the field, by its labels or its own `aria-label`. */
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

/** The editor mode's state and the operations its parts call. */
export class TriggerMenuEditorScope {
  #options: () => TriggerMenuEditorOptions;
  #editorReference: TriggerSessionEditor | undefined;
  #fieldReference: HTMLElement | null = null;
  #panelApi: TriggerPanel | undefined;

  readonly id: string;
  sessionState = $state.raw<TriggerSessionState>(closedTriggerSession);
  input = $state.raw<Element | null>(null);
  panel = $state.raw<HTMLElement | null>(null);
  statusText = $state("");
  naming = $state<Record<string, string>>({});
  readonly session: TriggerSession;

  constructor(options: () => TriggerMenuEditorOptions, id: string) {
    this.#options = options;
    this.id = id;
    this.session = createTriggerSession({
      triggers: () => this.#options().triggers ?? EMPTY_TRIGGERS,
      editor: () => this.#editorReference,
      autoHighlight: () => this.#options().autoHighlight ?? true,
      onState: (next) => {
        this.sessionState = next;
      },
      onOpenChange: (next, details) => this.#options().onOpenChange?.(next, details),
      onQueryChange: (query, details) => this.#options().onQueryChange?.(query, details),
      onSelect: (value, details) => this.#options().onSelect?.(value, details),
      onStatus: (message) => {
        this.statusText = message;
      },
    });
  }

  readonly target = $derived.by<HTMLElement | null>(() => {
    const supplied = this.#options().editor?.element ?? null;
    if (supplied !== null) return supplied;
    return resolveField(this.input);
  });
  readonly open = $derived.by(() => this.#options().open ?? this.sessionState.open);
  readonly state = $derived.by<TriggerSessionState>(() => {
    const current = this.sessionState;
    const visible = this.open;
    return current.open === visible ? current : { ...current, open: visible };
  });
  readonly listState: TriggerMenuListState = $derived.by(() => {
    const current = this.state;
    const count = current.items.length;
    const loading = current.status === "loading";
    return {
      empty: count === 0 && !loading,
      loading,
      query: current.query,
      count,
      status: current.status,
    };
  });
  readonly itemsState: TriggerMenuItemsState = $derived.by(() => ({
    ...this.listState,
    items: this.state.items,
    open: this.state.open,
    trigger: this.state.char,
    argument: this.state.argument,
  }));

  /** Attaches the session while a field exists; call inside `$effect`. */
  attach(): (() => void) | undefined {
    const node = this.target;
    if (node === null) {
      this.#editorReference = undefined;
      this.#fieldReference = null;
      return undefined;
    }
    this.#fieldReference = node;
    const supplied = this.#options().editor;
    const richEditor = supplied !== undefined && isSessionEditor(supplied) ? supplied : undefined;
    this.#editorReference = richEditor ?? createTriggerFieldEditor(node as TriggerFieldElement);
    const stop = this.session.attach();
    const document = node.ownerDocument;
    const onKeyDown = (event: KeyboardEvent): void => {
      const targetNode = event.target;
      if (targetNode instanceof Node && node.contains(targetNode)) this.session.onKeyDown(event);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      stop();
      this.#editorReference = undefined;
      this.#fieldReference = null;
    };
  }

  /** The field's fixed ARIA; call inside `$effect`. */
  fixedAria(): (() => void) | undefined {
    const node = this.target;
    if (node === null) return undefined;
    const combobox = node.localName === "input";
    node.setAttribute("aria-autocomplete", "list");
    node.setAttribute("aria-haspopup", "listbox");
    if (combobox) node.setAttribute("role", "combobox");
    this.naming = listNaming(node, this.id);
    return () => {
      node.removeAttribute("aria-autocomplete");
      node.removeAttribute("aria-haspopup");
      if (combobox) node.removeAttribute("role");
      this.naming = {};
    };
  }

  /** The field's live ARIA; call inside `$effect`. */
  liveAria(): (() => void) | undefined {
    const node = this.target;
    if (node === null) return undefined;
    const visible = this.open;
    const current = this.state;
    if (node.localName === "input") node.setAttribute("aria-expanded", String(visible));
    if (visible) node.setAttribute("aria-controls", `${this.id}-list`);
    else node.removeAttribute("aria-controls");
    const active =
      visible && current.navigated && current.highlighted !== null
        ? `${this.id}-option-${triggerMenuIdPart(current.highlighted)}`
        : null;
    if (active === null) node.removeAttribute("aria-activedescendant");
    else node.setAttribute("aria-activedescendant", active);
    return () => {
      node.removeAttribute("aria-controls");
      node.removeAttribute("aria-activedescendant");
      if (node.localName === "input") node.removeAttribute("aria-expanded");
    };
  }

  /** Keeps the floating panel aligned and its outside dismissal live; call inside `$effect`. */
  syncPanel(): void {
    this.#panelApi ??= createTriggerPanel({
      isOpen: () => this.open,
      anchorOffset: () => this.session.anchorOffset(),
      field: () => this.#fieldReference,
      rectAt: (offset) => this.#editorReference?.rectAt(offset) ?? null,
      dismiss: (reason, event) => this.session.close(reason as TriggerOpenReason, event),
    });
    this.#panelApi.sync(this.open ? this.panel : null);
  }

  dispose(): void {
    this.#panelApi?.dispose();
    this.#panelApi = undefined;
    this.session.dispose();
  }

  readonly api: TriggerMenuApi = {
    open: (options) => {
      this.session.openAt(options?.trigger);
    },
    close: () => this.session.close(),
    toggle: () => {
      if (this.open) this.session.close();
      else this.session.openAt();
    },
    isOpen: () => this.open,
    focus: () => this.#fieldReference?.focus(),
    insert: (text) => this.session.insert(text),
  };
}

export const [provideTriggerMenuEditor, triggerMenuEditor] =
  createContextScope<TriggerMenuEditorScope>("trigger-menu-editor");
