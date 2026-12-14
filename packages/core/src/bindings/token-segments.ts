// The composed token input's segment state as one object every adapter shares:
// the value (the host's when controlled, its own otherwise), the undo stack,
// and the edits a controller or the keyboard makes. The adapter renders
// `value()` and re-renders when a subscriber fires.
//
// Every edit goes through one commit: it refuses while disabled or read-only,
// keeps an uncontrolled value and records the previous one for undo (token
// updates excepted), and reports the next value with its reason and the tokens
// it removed. A controlled value is the host's, history included, so undo
// does nothing while one is set.
//
// The editor is read through `editor()`, structurally: an input element fits.
// Inserting at the caret writes the text left after the caret back to it.
//
// Internal module: not a public subpath.

import { notifyListeners } from "@bevelo/runtime/store";
import {
  insertSegment,
  pushSegmentsHistory,
  removedSegmentTokens,
  removeSegmentToken,
  segmentKeyAction,
  segmentsLabel,
  segmentsWithDraft,
  updateSegmentToken,
  withSegmentIds,
} from "../primitives/token-segments-logic";
import type {
  SegmentToken,
  TokenSegment,
  TokenSegmentKey,
  TokenSegmentKeyAction,
  TokenSegmentPosition,
  TokenSegments,
  TokenSegmentsChangeDetails,
  TokenSegmentsChangeReason,
  TokenSegmentsEditorState,
} from "../primitives/token-segments-logic";

/** The host's props as the segment store reads them on every edit. */
export interface TokenSegmentsProps {
  /** Controlled segments; `undefined` leaves the value to the store. */
  readonly value?: TokenSegments | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly onChange?: ((value: TokenSegments, details: TokenSegmentsChangeDetails) => void) | undefined;
}

/** The editor the store reads and, after an insertion at the caret, writes. */
export interface TokenSegmentsEditor extends TokenSegmentsEditorState {
  value: string;
}

export interface TokenSegmentsOptions {
  /** Where an uncontrolled value starts. */
  readonly defaultValue?: TokenSegments | undefined;
  readonly read: () => TokenSegmentsProps;
  /** The editor element, while it is mounted. */
  readonly editor?: (() => TokenSegmentsEditor | null | undefined) | undefined;
}

export interface TokenSegmentsInsertOptions {
  readonly at?: TokenSegmentPosition | undefined;
  /** Marks the inserted token `status: "pending"` until it settles, `"error"` when it rejects. */
  readonly resolve?: Promise<unknown> | undefined;
}

/** The segment state and its edits. */
export interface TokenSegmentsStore {
  value(): TokenSegments;
  /** Bumps on every change, for adapters that re-render on a counter. */
  version(): number;
  editable(): boolean;
  canUndo(): boolean;
  /** The value with the editor's text after it: what Enter submits and a form posts. */
  submitValue(): TokenSegments;
  /** The value and the editor's text as a reader sees them. */
  label(): string;
  insert(segment: SegmentToken | string, options?: TokenSegmentsInsertOptions): void;
  /** Patches a token without adding an undo step. */
  updateToken(id: string, patch: Partial<SegmentToken>): void;
  removeToken(id: string): void;
  undo(): void;
  clear(): void;
  /** Runs what a key in the editor means and returns it; the adapter prevents the default when one ran and submits on `submit`. */
  key(event: TokenSegmentKey): TokenSegmentKeyAction | undefined;
  subscribe(listener: () => void): () => void;
}

const NO_SEGMENTS: TokenSegments = [];

export function createTokenSegments(options: TokenSegmentsOptions): TokenSegmentsStore {
  let own = withSegmentIds(options.defaultValue ?? NO_SEGMENTS);
  let history: readonly TokenSegments[] = [];
  let revision = 0;
  let controlledIn: TokenSegments | undefined;
  let controlledOut: TokenSegments = NO_SEGMENTS;
  const listeners = new Set<() => void>();

  const notify = (): void => {
    revision += 1;
    notifyListeners(listeners);
  };

  const value = (): TokenSegments => {
    const controlled = options.read().value;
    if (controlled === undefined) return own;
    if (controlled !== controlledIn) {
      controlledIn = controlled;
      controlledOut = withSegmentIds(controlled);
    }
    return controlledOut;
  };

  const editable = (): boolean => {
    const props = options.read();
    return props.disabled !== true && props.readOnly !== true;
  };

  const editorState = (): TokenSegmentsEditorState => {
    const editor = options.editor?.();
    return editor ?? { value: "", selectionStart: null, selectionEnd: null };
  };

  const commit = (next: TokenSegments, reason: TokenSegmentsChangeReason, record: boolean): void => {
    if (!editable()) return;
    const previous = value();
    const props = options.read();
    if (props.value === undefined) {
      if (record) history = pushSegmentsHistory(history, previous);
      own = next;
    }
    notify();
    props.onChange?.(next, { reason, removed: removedSegmentTokens(previous, next) });
  };

  const store: TokenSegmentsStore = {
    value,
    version: () => revision,
    editable,
    canUndo: () => history.length > 0,
    submitValue: () => segmentsWithDraft(value(), editorState().value),
    label: () => segmentsLabel(segmentsWithDraft(value(), editorState().value)),
    insert(segment: TokenSegment, insertOptions?: TokenSegmentsInsertOptions) {
      if (!editable()) return;
      const editor = options.editor?.() ?? undefined;
      let next: TokenSegment = segment;
      if (insertOptions?.resolve !== undefined && typeof segment !== "string") next = { ...segment, status: "pending" };
      const insertion = insertSegment(value(), next, insertOptions?.at ?? "caret", editor);
      if (editor !== undefined && editor.value !== insertion.draft) editor.value = insertion.draft;
      commit(insertion.value, "insert", true);
      const id = insertion.token?.id;
      if (insertOptions?.resolve === undefined || id === undefined) return;
      const settle = (status: string | undefined): void => {
        if (value().some((entry) => typeof entry !== "string" && entry.id === id)) store.updateToken(id, { status });
      };
      insertOptions.resolve.then(
        () => settle(undefined),
        () => settle("error"),
      );
    },
    updateToken(id, patch) {
      commit(updateSegmentToken(value(), id, patch), "update", false);
    },
    removeToken(id) {
      commit(removeSegmentToken(value(), id), "remove", true);
    },
    undo() {
      const previous = history[history.length - 1];
      if (previous === undefined || !editable()) return;
      history = history.slice(0, -1);
      commit(previous, "undo", false);
    },
    clear() {
      commit(NO_SEGMENTS, "clear", true);
    },
    key(event) {
      const action = segmentKeyAction(event, editorState(), value(), { editable: editable(), canUndo: history.length > 0 });
      if (action?.type === "remove") store.removeToken(action.id);
      if (action?.type === "undo") store.undo();
      return action;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return store;
}
