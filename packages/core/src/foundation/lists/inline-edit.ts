// Inline editing is a foundation module: changing a value where it is shown — a
// table cell, a card's title, a file name — is one small state machine that every
// grid and tree needs. The machine is here
// as a reducer with no input element and no focus: a phase in, an action in, the
// next phase plus the intent the host should carry out.
//
// Splitting the intent from the phase is what keeps the machine pure. "Save" is a
// request — the host validates the text and may refuse it — so the phase stays
// editing and frozen until the host settles it, which is why a rejected value
// leaves the input open with the text the reader typed rather than closing on them.
//
// The key mapping is here too, because "Enter or F2 edits, a printable character
// edits and replaces, Enter or Tab saves, Escape cancels" is behaviour the domain
// owns; a component that re-derived it would drift on the first variant.
//
// Internal module: not a public subpath.

import type { KeyStroke } from "./keyboard";

/**
 * Why editing started, reported to the host so it can tell a keyboard edit from a
 * double-click without inspecting an event.
 */
export type InlineEditStartReason = "edit-key" | "type" | "double-click" | "imperative";

/**
 * Why editing ended.
 */
export type InlineEditEndReason =
  | "enter-key"
  | "tab-key"
  | "arrow-up-key"
  | "arrow-down-key"
  | "arrow-left-key"
  | "arrow-right-key"
  | "focus-out"
  | "escape-key"
  | "imperative";

/** End reasons that ask the host to move selection after the editor closes. */
export type InlineEditNavigationReason =
  | "tab-key"
  | "arrow-up-key"
  | "arrow-down-key"
  | "arrow-left-key"
  | "arrow-right-key";

/**
 * Where the machine is: nothing being edited, or one row being edited.
 */
export type InlineEditPhase =
  | { readonly kind: "idle" }
  | {
      readonly kind: "editing";
      /** The id being edited. */
      readonly id: string;
      /** What the input holds now. */
      readonly draft: string;
      /** What the row showed before editing, to fall back to and to compare
       * against: a save that changes nothing closes without a request. */
      readonly initial: string;
      readonly reason: InlineEditStartReason;
      /** Whether the draft came from a typed character, which means the caret goes
       * after it rather than the whole text being selected. */
      readonly typed: boolean;
      /** Why the pending save was requested, or null when none is. While one is,
       * the draft is frozen: closing with newer text the save never saw would lose it. */
      readonly saving: InlineEditEndReason | null;
      /** Whether the host refused the last save; the input stays open and the
       * reader's text stays in it. */
      readonly rejected: boolean;
    };

/**
 * What happened to the machine.
 */
export type InlineEditAction =
  | {
      readonly kind: "start";
      readonly id: string;
      /** The text the row shows now, put in the input. */
      readonly value: string;
      readonly reason?: InlineEditStartReason;
      /** Text to start with instead of `value`, as a typed character does. */
      readonly text?: string;
    }
  | { readonly kind: "change"; readonly text: string; readonly typed?: boolean }
  | { readonly kind: "save"; readonly reason?: InlineEditEndReason }
  | { readonly kind: "cancel" }
  | { readonly kind: "settle"; readonly accepted: boolean };

/**
 * What the host has to do next. "save" asks it to persist the text and answer with
 * {@link InlineEditAction} `settle`; "close" tells it to stop rendering the input
 * and put focus back where editing started.
 */
export type InlineEditIntent =
  | {
      readonly kind: "save";
      readonly id: string;
      readonly text: string;
      readonly reason: InlineEditEndReason;
    }
  | { readonly kind: "close"; readonly id: string; readonly reason: InlineEditEndReason };

/**
 * One transition: the phase to render and, when something is owed to the host, the
 * intent to act on.
 */
export interface InlineEditStep {
  readonly phase: InlineEditPhase;
  readonly intent?: InlineEditIntent;
}

/**
 * Nothing being edited: the initial phase, and the value a component compares
 * against before it mounts an input.
 */
export const IDLE_INLINE_EDIT: InlineEditPhase = { kind: "idle" };

/** The editing phase with one field changed, so a transition stays a value. */
function editing(
  phase: Extract<InlineEditPhase, { readonly kind: "editing" }>,
  patch: Partial<{
    readonly draft: string;
    readonly typed: boolean;
    readonly rejected: boolean;
    readonly saving: InlineEditEndReason | null;
  }>,
): InlineEditPhase {
  return { ...phase, ...patch };
}

/**
 * The machine.
 *
 * The second `start` while something is being edited is ignored: a row's own
 * click after focus landed there, or a host re-rendering its handler, must not
 * restart the edit and throw away what was typed. A save whose draft equals the
 * initial text closes at once with no request, because writing the same value back
 * is not a change the host should have to see. A cancel asks for a close, never a
 * save, and keeps no draft: Escape means the reader changed their mind.
 */
export function inlineEditStep(
  phase: InlineEditPhase,
  action: InlineEditAction,
): InlineEditStep {
  switch (action.kind) {
    case "start": {
      if (phase.kind === "editing") {
        return { phase };
      }
      const text = action.text;
      return {
        phase: {
          kind: "editing",
          id: action.id,
          draft: text ?? action.value,
          initial: action.value,
          reason: action.reason ?? "imperative",
          typed: text !== undefined,
          saving: null,
          rejected: false,
        },
      };
    }
    case "change": {
      if (phase.kind === "idle" || phase.saving !== null || phase.draft === action.text) {
        return { phase };
      }
      return { phase: editing(phase, { draft: action.text, rejected: false, typed: action.typed ?? phase.typed }) };
    }
    case "save": {
      if (phase.kind === "idle") {
        return { phase };
      }
      const reason = action.reason ?? "imperative";
      if (phase.saving !== null) {
        return { phase };
      }
      if (phase.draft === phase.initial) {
        return { phase: IDLE_INLINE_EDIT, intent: { kind: "close", id: phase.id, reason } };
      }
      return {
        // Stays editing: the host may refuse, and a refused value must not close
        // the input. The rejected mark clears because this is a new request.
        phase: editing(phase, { rejected: false, saving: reason }),
        intent: { kind: "save", id: phase.id, text: phase.draft, reason },
      };
    }
    case "settle": {
      if (phase.kind === "idle" || phase.saving === null) {
        return { phase };
      }
      if (action.accepted) {
        return {
          phase: IDLE_INLINE_EDIT,
          // The close keeps the save's reason: a focus-out save must not pull
          // focus back, while Enter and Escape owe focus to where editing started.
          intent: { kind: "close", id: phase.id, reason: phase.saving },
        };
      }
      return { phase: editing(phase, { rejected: true, saving: null }) };
    }
    case "cancel": {
      if (phase.kind === "idle") {
        return { phase };
      }
      return {
        phase: IDLE_INLINE_EDIT,
        intent: { kind: "close", id: phase.id, reason: "escape-key" },
      };
    }
  }
}

/**
 * The id being edited, or null, for the markup that decides whether to render an
 * input at all.
 */
export function editingId(phase: InlineEditPhase): string | null {
  return phase.kind === "editing" ? phase.id : null;
}

/** The navigation reason for an end reason, or undefined when the key only closes. */
export function inlineEditNavigationReason(reason: InlineEditEndReason): InlineEditNavigationReason | undefined {
  return reason === "tab-key" ||
    reason === "arrow-up-key" ||
    reason === "arrow-down-key" ||
    reason === "arrow-left-key" ||
    reason === "arrow-right-key"
    ? reason
    : undefined;
}

/**
 * The action a key pressed on a row asks for: Enter or F2 starts editing with the
 * text the row shows, a printable character starts with that character instead, and
 * anything else is not this machine's key.
 *
 * A space is not a printable character here. A list's space chooses the row, and
 * starting an edit on the row a reader just selected is the wrong surprise.
 */
export function inlineEditKeydown(
  stroke: KeyStroke,
  id: string,
  value: string,
): InlineEditAction | undefined {
  if (stroke.ctrlKey === true || stroke.metaKey === true || stroke.altKey === true) {
    return undefined;
  }
  if (stroke.key === "Enter" || stroke.key === "F2") {
    return { kind: "start", id, value, reason: "edit-key" };
  }
  if ([...stroke.key].length === 1 && stroke.key !== " ") {
    return { kind: "start", id, value, reason: "type", text: stroke.key };
  }
  return undefined;
}

/**
 * The action a key pressed inside the editor asks for: Enter and Tab save, Escape
 * cancels. A textarea's Shift+Enter is the caller's to keep — it is a newline
 * there, not a save.
 */
export function inlineEditInputKeydown(stroke: KeyStroke): InlineEditAction | undefined {
  if (stroke.key === "Enter") {
    return { kind: "save", reason: "enter-key" };
  }
  if (stroke.key === "Escape") {
    return { kind: "cancel" };
  }
  if (stroke.key === "Tab") {
    return { kind: "save", reason: "tab-key" };
  }
  return undefined;
}
