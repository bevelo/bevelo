// Inline editing as a DOM binding. The reducer in foundation/lists decides
// when a session starts, what a key means, whether a save may close and what a
// refusal does; this module owns what the reducer cannot — the input listeners,
// focus and caret, the commit callback, and the settle answer the reducer waits
// for. The host still owns the markup: it renders an editor element while
// `editing()` names its row, and the binding fills, focuses and wires that element.
//
// Internal module: not a public subpath.

import {
  IDLE_INLINE_EDIT,
  editingId,
  inlineEditInputKeydown,
  inlineEditKeydown,
  inlineEditNavigationReason,
  inlineEditStep,
} from "../foundation/lists/inline-edit";
import type {
  InlineEditAction,
  InlineEditEndReason,
  InlineEditNavigationReason,
  InlineEditPhase,
  InlineEditStartReason,
} from "../foundation/lists/inline-edit";

/** What the host is told when a save is requested. */
export interface InlineEditCommitDetails {
  readonly reason: InlineEditEndReason;
  readonly event?: Event;
}

/** What the host is told when a directional key asks it to move selection. */
export interface InlineEditNavigationDetails {
  readonly reason: InlineEditNavigationReason;
  readonly event?: Event;
}

/** What an imperative or event-driven start may carry. */
export interface InlineEditStartDetails {
  readonly reason?: InlineEditStartReason;
  readonly event?: Event;
  /** Replacement text, as a typed character supplies. */
  readonly text?: string;
}

/** Session actions an element adapter may request from inside an active editor. */
export type InlineEditElementAction = Extract<
  InlineEditAction,
  { readonly kind: "change" | "save" | "cancel" }
>;

/** Element text and selection operations for an editor element. */
export interface InlineEditElementAdapter {
  /** Whether this adapter owns the element. */
  readonly claim: (element: HTMLElement) => boolean;
  /** Reads the element's plain text. */
  readonly text: (element: HTMLElement) => string;
  /** Replaces the element's plain text. */
  readonly write: (element: HTMLElement, text: string) => void;
  /** Selects initial text or places the first typed caret. */
  readonly selectInitial: (element: HTMLElement, typed: boolean) => void;
  /** Makes the element readonly while a save is pending. */
  readonly setBusy: (element: HTMLElement, busy: boolean) => void;
  /** Whether Shift+Enter belongs to the element as a newline instead of saving. */
  readonly multiline?: boolean;
  /** Maps element-specific keys to session actions and owns their default prevention and DOM edits. */
  readonly keydown?: (
    event: KeyboardEvent,
    element: HTMLElement,
    phase: Extract<InlineEditPhase, { readonly kind: "editing" }>,
  ) => InlineEditElementAction | undefined;
}

/** Options for {@link plaintextEditAdapter}. */
export interface PlaintextEditAdapterOptions {
  readonly draftUndo?: boolean;
  readonly arrowNavigation?: boolean;
}

function plaintextRange(element: HTMLElement): Range | undefined {
  const document = element.ownerDocument;
  const selection = document.getSelection();
  if (selection === null) return undefined;
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);
  return range;
}

function plaintextCaretProbe(element: HTMLElement, end: boolean): boolean {
  const selection = element.ownerDocument.getSelection();
  if (selection === null || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  const container = end ? range.endContainer : range.startContainer;
  if (!element.contains(container)) return false;
  const probe = range.cloneRange();
  probe.selectNodeContents(element);
  if (end) {
    probe.setStart(range.endContainer, range.endOffset);
  } else {
    probe.setEnd(range.startContainer, range.startOffset);
  }
  return probe.toString().length === 0;
}

function plaintextArrowEndReason(element: HTMLElement, key: string): InlineEditEndReason | undefined {
  if (key === "ArrowUp") return "arrow-up-key";
  if (key === "ArrowDown") return "arrow-down-key";
  if (key === "ArrowLeft" && plaintextCaretProbe(element, false)) return "arrow-left-key";
  if (key === "ArrowRight" && plaintextCaretProbe(element, true)) return "arrow-right-key";
  return undefined;
}

/**
 * Text and DOM selection behavior for a plaintext-only contenteditable element.
 * Keeping this behind an adapter lets input-only consumers tree-shake DOM Range code.
 */
export function plaintextEditAdapter(options: PlaintextEditAdapterOptions = {}): InlineEditElementAdapter {
  const write = (element: HTMLElement, text: string): void => {
    element.textContent = text;
  };
  const caretEnd = (element: HTMLElement): void => {
    plaintextRange(element)?.collapse(false);
  };
  return {
    claim: (element) => element.getAttribute("contenteditable")?.toLowerCase() === "plaintext-only",
    text: (element) => element.textContent ?? "",
    write,
    selectInitial: (element, typed) => {
      const range = plaintextRange(element);
      if (range !== undefined && typed) range.collapse(false);
    },
    setBusy: (element, busy) => {
      element.setAttribute("contenteditable", busy ? "false" : "plaintext-only");
    },
    multiline: true,
    keydown: (event, element, phase) => {
      if (
        options.draftUndo === true &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "z" &&
        !event.shiftKey &&
        phase.saving === null &&
        phase.draft !== phase.initial
      ) {
        event.preventDefault();
        event.stopPropagation();
        write(element, phase.initial);
        caretEnd(element);
        return { kind: "change", text: phase.initial };
      }
      if (
        options.arrowNavigation === true &&
        !event.shiftKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        const reason = plaintextArrowEndReason(element, event.key);
        if (reason !== undefined) {
          event.preventDefault();
          return { kind: "save", reason };
        }
      }
      return undefined;
    },
  };
}

/** Options for {@link createInlineEdit}. */
export interface InlineEditOptions {
  /** The text an id shows now. Read when editing starts. */
  readonly value: (id: string) => string;
  /**
   * Persists a changed draft. Return or resolve false to refuse it; refusal
   * keeps the editor open and marks the phase rejected. A rejected promise is a refusal.
   */
  readonly commit: (
    id: string,
    text: string,
    details: InlineEditCommitDetails,
  ) => boolean | Promise<boolean>;
  /** Whether an id cannot be edited. */
  readonly disabled?: (id: string) => boolean;
  /** What Escape does inside the editor. Defaults to `cancel`. */
  readonly escape?: "cancel" | "save";
  /** Element text and selection behavior for a non-input editor, such as plaintext-only contenteditable. */
  readonly adapter?: InlineEditElementAdapter;
  /** Moves host selection and landing focus for Tab and arrow end reasons, even when the text did not change. */
  readonly navigate?: (id: string, details: InlineEditNavigationDetails) => void;
  /** Whether a close reason may move focus back where editing started. Directional closes skip this when `navigate` owns the landing focus. */
  readonly restoreFocus?: (reason: InlineEditEndReason) => boolean;
  /** Called after the phase value changes. The host renders from it. */
  readonly onChange?: (phase: InlineEditPhase) => void;
}

/** The inline-edit behavior object. */
export interface InlineEditBinding {
  /** The reducer's current phase. */
  phase(): InlineEditPhase;
  /** The id being edited, or null. */
  editing(): string | null;
  /** Starts editing from code, a button or a menu item. */
  start(id: string, details?: InlineEditStartDetails): boolean;
  /** Handles a key pressed where the value shows. */
  keydown(event: KeyboardEvent, id: string): boolean;
  /** Starts editing on a double press. */
  dblclick(event: MouseEvent, id: string): boolean;
  /**
   * Wires the editor element the host rendered for the editing row. The binding fills it,
   * focuses it, tracks the draft, owns Enter/Tab/Escape/focus-out, and returns
   * the listener cleanup.
   */
  bindInput(element: HTMLElement): () => void;
  /** Asks to save the current draft. */
  end(reason?: InlineEditEndReason, event?: Event): void;
  /** Closes without saving. */
  cancel(): void;
  /** Tears down listeners and ignores a commit that settles later. */
  dispose(): void;
}

type StartAction = Extract<InlineEditAction, { readonly kind: "start" }>;

// The fallback when the element that started editing is gone: the nearest
// focusable ancestor of the editor, usually the row or cell it was rendered in.
const FOCUSABLE_ANCESTOR = [
  "a[href]",
  "button",
  "input:not([type='hidden'])",
  "select",
  "textarea",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]",
].join(",");

function activeElementFor(event: Event | undefined): HTMLElement | undefined {
  const target = event?.target;
  const owner = target instanceof Element ? target.ownerDocument : undefined;
  const document = owner ??
    (typeof globalThis.document === "undefined" ? undefined : globalThis.document);
  const active = document?.activeElement;
  return active instanceof HTMLElement ? active : undefined;
}

function isTextField(element: HTMLElement): element is HTMLInputElement | HTMLTextAreaElement {
  return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
}

type BoundEditorAdapter = Omit<InlineEditElementAdapter, "claim">;

interface BoundEditor {
  readonly element: HTMLElement;
  readonly adapter: BoundEditorAdapter;
}

function textFieldEditor(element: HTMLInputElement | HTMLTextAreaElement): BoundEditorAdapter {
  return {
    text: () => element.value,
    write: (_element, text) => {
      element.value = text;
    },
    selectInitial: (_element, typed) => {
      if (typed) {
        element.setSelectionRange(element.value.length, element.value.length);
      } else {
        element.select();
      }
    },
    setBusy: (_element, busy) => {
      element.readOnly = busy;
    },
  };
}

function editorAdapter(
  element: HTMLElement,
  adapter: InlineEditElementAdapter | undefined,
): BoundEditorAdapter | undefined {
  if (isTextField(element)) return textFieldEditor(element);
  if (adapter?.claim(element) === true) return adapter;
  return undefined;
}

/**
 * Creates one inline-editing session behavior. DOM-free until `start` and
 * `bindInput` run, so creating it during a server render installs nothing.
 */
export function createInlineEdit(options: InlineEditOptions): InlineEditBinding {
  let phase: InlineEditPhase = IDLE_INLINE_EDIT;
  let editor: BoundEditor | undefined;
  let releaseInput: (() => void) | undefined;
  let origin: HTMLElement | undefined;
  let inputHolder: HTMLElement | null = null;
  let saveCount = 0;
  let pendingSave: { readonly attempt: number } | undefined;
  let pendingNavigationEvent: Event | undefined;
  let disposed = false;

  function invalidateSave(): void {
    pendingSave = undefined;
    pendingNavigationEvent = undefined;
  }

  function restoreFocus(): void {
    const targets = [origin, inputHolder];
    origin = undefined;
    inputHolder = null;
    queueMicrotask(() => {
      const back = targets.find((element) => element?.isConnected === true);
      if (back === undefined || back === null) return;
      const active = back.ownerDocument.activeElement;
      if (active === null || active === back.ownerDocument.body || !active.isConnected) {
        back.focus();
      }
    });
  }

  function close(reason: InlineEditEndReason): void {
    invalidateSave();
    releaseInput?.();
    releaseInput = undefined;
    editor = undefined;
    const navigated = inlineEditNavigationReason(reason) !== undefined && options.navigate !== undefined;
    if (reason === "focus-out" || navigated || options.restoreFocus?.(reason) === false) {
      origin = undefined;
      inputHolder = null;
      return;
    }
    restoreFocus();
  }

  function settleSave(attempt: number, accepted: boolean): void {
    const pending = pendingSave;
    if (disposed || pending === undefined || attempt !== pending.attempt) return;
    const reason = phase.kind === "editing" && phase.saving !== null ? phase.saving : undefined;
    pendingSave = undefined;
    apply({ kind: "settle", accepted });
    if (!accepted) {
      pendingNavigationEvent = undefined;
    }
    if (!accepted && reason !== "focus-out" && editor !== undefined) {
      editor.element.focus();
    }
  }

  function requestSave(
    id: string,
    text: string,
    reason: InlineEditEndReason,
    event: Event | undefined,
  ): void {
    const attempt = ++saveCount;
    pendingSave = { attempt };
    const details: InlineEditCommitDetails = {
      reason,
      ...(event === undefined ? {} : { event }),
    };
    pendingNavigationEvent = inlineEditNavigationReason(reason) === undefined ? undefined : event;
    let result: boolean | Promise<boolean>;
    try {
      result = options.commit(id, text, details);
    } catch (error) {
      settleSave(attempt, false);
      throw error;
    }
    if (typeof result === "boolean") {
      settleSave(attempt, result);
      return;
    }
    void result.then(
      (accepted) => settleSave(attempt, accepted),
      () => settleSave(attempt, false),
    );
  }

  function apply(action: InlineEditAction, event?: Event): void {
    const step = inlineEditStep(phase, action);
    if (step.phase !== phase) {
      phase = step.phase;
      options.onChange?.(phase);
    }
    syncInput();
    if (step.intent === undefined) return;
    if (step.intent.kind === "close") {
      const reason = inlineEditNavigationReason(step.intent.reason);
      if (reason !== undefined) {
        const navigationEvent = pendingNavigationEvent ?? event;
        options.navigate?.(step.intent.id, {
          reason,
          ...(navigationEvent === undefined ? {} : { event: navigationEvent }),
        });
      }
      close(step.intent.reason);
      return;
    }
    requestSave(step.intent.id, step.intent.text, step.intent.reason, event);
  }

  function syncInput(): void {
    if (editor !== undefined) {
      editor.adapter.setBusy(editor.element, phase.kind === "editing" && phase.saving !== null);
    }
  }

  function begin(action: StartAction, event: Event | undefined): boolean {
    if (disposed || phase.kind === "editing" || options.disabled?.(action.id) === true) {
      return false;
    }
    origin = activeElementFor(event);
    apply(action, event);
    return true;
  }

  return {
    phase: () => phase,
    editing: () => editingId(phase),
    start(id, details = {}) {
      const action: StartAction = {
        kind: "start",
        id,
        value: options.value(id),
        ...(details.reason === undefined ? {} : { reason: details.reason }),
        ...(details.text === undefined ? {} : { text: details.text }),
      };
      return begin(action, details.event);
    },
    keydown(event, id) {
      if (disposed || event.defaultPrevented || event.isComposing || options.disabled?.(id) === true) {
        return false;
      }
      if (phase.kind === "editing") {
        if (
          phase.id === id &&
          phase.saving === null &&
          editor === undefined &&
          event.ctrlKey !== true &&
          event.metaKey !== true &&
          event.altKey !== true &&
          [...event.key].length === 1 &&
          event.key !== " "
        ) {
          apply({ kind: "change", text: phase.draft + event.key, typed: true }, event);
          event.preventDefault();
          return true;
        }
        return false;
      }
      const action = inlineEditKeydown(event, id, options.value(id));
      if (action?.kind !== "start") return false;
      if (!begin(action, event)) return false;
      event.preventDefault();
      return true;
    },
    dblclick(event, id) {
      if (event.defaultPrevented || options.disabled?.(id) === true) {
        return false;
      }
      return begin({ kind: "start", id, value: options.value(id), reason: "double-click" }, event);
    },
    bindInput(element) {
      if (disposed || phase.kind !== "editing") {
        return () => {};
      }
      const adapter = editorAdapter(element, options.adapter);
      if (adapter === undefined) {
        throw new TypeError("bindInput requires an input, textarea, or an element claimed by its adapter");
      }
      releaseInput?.();
      const bound: BoundEditor = { element, adapter };
      editor = bound;
      inputHolder = element.parentElement?.closest<HTMLElement>(FOCUSABLE_ANCESTOR) ?? null;
      adapter.write(element, phase.draft);
      syncInput();
      element.focus();
      adapter.selectInitial(element, phase.typed);

      const onInput = (): void => {
        if (editor === bound) {
          apply({ kind: "change", text: adapter.text(element) });
        }
      };
      const onKeyDown: EventListener = (event) => {
        if (!(event instanceof KeyboardEvent) || event.defaultPrevented || event.isComposing) return;
        if (phase.kind !== "editing") return;
        const adapterAction = bound.adapter?.keydown?.(event, element, phase);
        if (adapterAction !== undefined) {
          apply(adapterAction, event);
          return;
        }
        if ((element.localName === "textarea" || bound.adapter?.multiline === true) && event.key === "Enter" && event.shiftKey) return;
        let action = inlineEditInputKeydown(event);
        if (action?.kind === "cancel" && options.escape === "save") {
          action = { kind: "save", reason: "escape-key" };
        }
        if (action === undefined) return;
        event.preventDefault();
        if (action.kind === "cancel") {
          event.stopPropagation();
        }
        apply(action, event);
      };
      const onFocusOut: EventListener = (event) => {
        apply({ kind: "save", reason: "focus-out" }, event);
      };

      element.addEventListener("input", onInput);
      element.addEventListener("keydown", onKeyDown);
      element.addEventListener("focusout", onFocusOut);
      const cleanup = (): void => {
        element.removeEventListener("input", onInput);
        element.removeEventListener("keydown", onKeyDown);
        element.removeEventListener("focusout", onFocusOut);
        if (editor === bound) {
          editor = undefined;
        }
        if (releaseInput === cleanup) {
          releaseInput = undefined;
        }
      };
      releaseInput = cleanup;
      return cleanup;
    },
    end(reason = "imperative", event) {
      if (!disposed) {
        apply({ kind: "save", reason }, event);
      }
    },
    cancel() {
      if (!disposed) {
        apply({ kind: "cancel" });
      }
    },
    dispose() {
      disposed = true;
      invalidateSave();
      const current = editor;
      releaseInput?.();
      releaseInput = undefined;
      if (current !== undefined) current.adapter.setBusy(current.element, false);
      editor = undefined;
      origin = undefined;
      inputHolder = null;
    },
  };
}
