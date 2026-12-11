// Inline editing as a DOM binding. The reducer in foundation/lists decides
// when a session starts, what a key means, whether a save may close and what a
// refusal does; this module owns what the reducer cannot — the input listeners,
// focus and caret, the commit callback, and the settle answer the reducer waits
// for. The host still owns the markup: it renders an input while `editing()` names
// its row, and the binding fills, focuses and wires that input.
//
// Internal module: not a public subpath.

import {
  IDLE_INLINE_EDIT,
  editingId,
  inlineEditInputKeydown,
  inlineEditKeydown,
  inlineEditStep,
} from "../foundation/lists/inline-edit";
import type {
  InlineEditAction,
  InlineEditEndReason,
  InlineEditPhase,
  InlineEditStartReason,
} from "../foundation/lists/inline-edit";

/** What the host is told when a save is requested. */
export interface InlineEditCommitDetails {
  readonly reason: InlineEditEndReason;
  readonly event?: Event;
}

/** What an imperative or event-driven start may carry. */
export interface InlineEditStartDetails {
  readonly reason?: InlineEditStartReason;
  readonly event?: Event;
  /** Replacement text, as a typed character supplies. */
  readonly text?: string;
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
  /** Whether a close reason may move focus back where editing started. */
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
   * Wires the input the host rendered for the editing row. The binding fills it,
   * focuses it, tracks the draft, owns Enter/Tab/Escape/focus-out, and returns
   * the listener cleanup.
   */
  bindInput(element: HTMLInputElement | HTMLTextAreaElement): () => void;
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

/**
 * Creates one inline-editing session behavior. DOM-free until `start` and
 * `bindInput` run, so creating it during a server render installs nothing.
 */
export function createInlineEdit(options: InlineEditOptions): InlineEditBinding {
  let phase: InlineEditPhase = IDLE_INLINE_EDIT;
  let input: HTMLInputElement | HTMLTextAreaElement | undefined;
  let releaseInput: (() => void) | undefined;
  let origin: HTMLElement | undefined;
  let inputHolder: HTMLElement | null = null;
  let saveCount = 0;
  let pendingSave: { readonly attempt: number } | undefined;
  let disposed = false;

  function invalidateSave(): void {
    pendingSave = undefined;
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
    input = undefined;
    if (reason === "focus-out" || options.restoreFocus?.(reason) === false) {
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
    if (!accepted && reason !== "focus-out" && input !== undefined) {
      input.focus();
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
      close(step.intent.reason);
      return;
    }
    requestSave(step.intent.id, step.intent.text, step.intent.reason, event);
  }

  function syncInput(): void {
    if (input !== undefined) {
      input.readOnly = phase.kind === "editing" && phase.saving !== null;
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
          input === undefined &&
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
      releaseInput?.();
      input = element;
      inputHolder = element.parentElement?.closest<HTMLElement>(FOCUSABLE_ANCESTOR) ?? null;
      element.value = phase.draft;
      syncInput();
      element.focus();
      if (phase.typed) {
        element.setSelectionRange(element.value.length, element.value.length);
      } else {
        element.select();
      }

      const onInput = (): void => {
        if (input === element) {
          apply({ kind: "change", text: element.value });
        }
      };
      const onKeyDown: EventListener = (event) => {
        if (!(event instanceof KeyboardEvent) || event.defaultPrevented || event.isComposing) return;
        if (element.localName === "textarea" && event.key === "Enter" && event.shiftKey) return;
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
        if (input === element) {
          input = undefined;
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
      releaseInput?.();
      releaseInput = undefined;
      if (input !== undefined) {
        input.readOnly = false;
      }
      input = undefined;
      origin = undefined;
      inputHolder = null;
    },
  };
}
