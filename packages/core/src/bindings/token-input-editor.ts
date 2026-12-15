// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// A token input's editor: its value, history, caret and the editing of a
// contenteditable element, as one object an adapter renders.
//
// Plain typing at a caret goes through natively, so spelling, autocorrect and
// input methods keep working, and the `input` event reads it back. Everything
// that would touch a token is cancelled in `beforeinput` and applied to the
// value instead: every deletion, new lines, paste, drop, cut and undo. One
// keystroke then removes one token in every engine, and the history is the
// editor's own.
//
// The value a change produced is the one later edits build on at once. A
// controlled owner passes it back as the same array, and the editor shows it
// then; an owner that keeps its own value gets it shown back a task later. A
// value the owner sets that differs is an undo step of its own.
//
// Internal module: not a public subpath.

import { announce } from "@bevelo/dom";
import { notifyListeners } from "@bevelo/runtime/store";
import { isApplePlatform } from "../kernel/input";
import { createUndoStack } from "../foundation/undo";
import { segmentsFromText, segmentsLabel, segmentsToText } from "../primitives/token-segments-logic";
import type { SegmentToken, TokenSegment, TokenSegmentCodec, TokenSegments } from "../primitives/token-segments-logic";
import {
  normalizeTokenValue,
  replaceTokenValue,
  sameTokenValue,
  sliceTokenValue,
  tokenValueAt,
  tokenValueDeletionEnd,
  tokenValueIdsIn,
  tokenValueLength,
  tokenValueText,
  withFreshTokenId,
} from "../primitives/token-input-model";
import type {
  TokenDeletion,
  TokenTextRange,
  TokenValueChangeDetails,
  TokenValueChangeReason,
} from "../primitives/token-input-model";
import { createTokenView, describeToken as describe } from "./token-input-view";
import type { TokenHost, TokenView } from "./token-input-view";

/** The host's props as the editor reads them on every edit. */
export interface TokenEditorProps {
  /** Controlled value; `undefined` leaves the value to the editor. */
  readonly value?: TokenSegments | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  /** How tokens become text for the clipboard and the form, and text becomes tokens on paste. */
  readonly codec?: TokenSegmentCodec | undefined;
  readonly tokenDeletion?: TokenDeletion | undefined;
  /** What plain text a copy writes: codec text, or the labels people read. */
  readonly copy?: "codec" | "label" | undefined;
  readonly submitShortcut?: "enter" | "mod+enter" | undefined;
  /** The id of the form the submit shortcut submits when there is no `onSubmit`. */
  readonly form?: string | undefined;
  readonly onChange?: ((value: TokenSegments, details: TokenValueChangeDetails) => void) | undefined;
  readonly onSubmit?: ((value: TokenSegments) => void) | undefined;
}

export interface TokenEditorOptions {
  readonly defaultValue?: TokenSegments | undefined;
  readonly read: () => TokenEditorProps;
  /** Whether a framework renders each token's content into its host. */
  readonly customContent?: (() => boolean) | undefined;
}

/** An edit or a caret move, as a follower such as a trigger menu reads it. */
export type TokenEditorChange =
  | {
      readonly type: "input";
      /** The value's offset text before and after the edit. */
      readonly before: string;
      readonly after: string;
      /** Whether a person typed, pasted, dropped or cut it. */
      readonly user: boolean;
    }
  | { readonly type: "selection" };

export interface TokenEditorInsertOptions {
  /** An offset, either end, or the caret. */
  readonly at?: "start" | "end" | "caret" | number | undefined;
  /** Marks the inserted token pending until it settles; a rejection removes it. */
  readonly resolve?: PromiseLike<unknown> | undefined;
}

export interface TokenEditor {
  /** The latest value, which a controlled owner may not have passed back yet. */
  value(): TokenSegments;
  /** Bumps on every change of the value or the selected tokens. */
  version(): number;
  editable(): boolean;
  /** The value as codec text; without a codec, tokens write their labels. */
  text(): string;
  label(): string;
  isSelected(id: string): boolean;
  /** Takes over an element's children and editing. Returns the unbind. */
  bind(element: HTMLElement): () => void;
  /** Takes a controlled value the owner set and shows the value. Call after each render. */
  sync(): void;
  element(): HTMLElement | null;
  hosts(): readonly TokenHost[];
  focused(): boolean;
  composing(): boolean;
  selection(): TokenTextRange | null;
  /** Up to `length` characters of offset text before the caret, and where they start. Null while unfocused. */
  textBefore(length: number): { readonly text: string; readonly offset: number } | null;
  rectAt(offset: number): { readonly x: number; readonly y: number; readonly height: number } | null;
  /** Replaces a range with text, a token (and a space unless one follows) or a value; the caret goes after it. */
  replace(
    range: TokenTextRange,
    content: string | SegmentToken | TokenSegments,
    options?: { readonly resolve?: PromiseLike<unknown> | undefined; readonly reason?: TokenValueChangeReason },
  ): boolean;
  insert(content: string | SegmentToken | TokenSegments, options?: TokenEditorInsertOptions): boolean;
  /** Patches a token everywhere, history included, without an undo step. */
  updateToken(id: string, patch: Partial<SegmentToken>): boolean;
  removeToken(id: string): boolean;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  clear(): boolean;
  focus(options?: { readonly at?: "start" | "end" }): void;
  /** `onSubmit` with the value, else a submit of the owner form. */
  submit(): void;
  subscribe(listener: () => void): () => void;
  onChange(listener: (change: TokenEditorChange) => void): () => void;
}

interface HistoryEntry {
  readonly value: TokenSegments;
  readonly selection: TokenTextRange | null;
}

interface Edit {
  readonly reason: TokenValueChangeReason;
  readonly selection?: TokenTextRange | undefined;
  /** Edits of one group join one undo step, like a run of typing. */
  readonly group?: string | undefined;
  /** Undo, redo and token updates move through history instead of adding to it. */
  readonly record?: boolean | undefined;
}

// Reasons a person caused, which a trigger menu follows.
const USER_REASONS: ReadonlySet<TokenValueChangeReason> = /* @__PURE__ */ new Set(["input-change", "paste", "drop", "cut"]);

const NO_VALUE: TokenSegments = [];
const isToken = (segment: TokenSegment | undefined): segment is SegmentToken =>
  typeof segment === "object" && segment !== null;
const caretAt = (offset: number): TokenTextRange => ({ start: offset, end: offset });


const escapeHtml = (text: string): string => text.replace(/[&<>"]/gu, (char) => `&#${char.charCodeAt(0)};`);
const unescapeHtml = (text: string): string =>
  text.replace(/&(#\d+|quot|amp|lt|gt);/gu, (_match, code: string) =>
    code.startsWith("#")
      ? String.fromCharCode(Number(code.slice(1)))
      : ({ quot: '"', amp: "&", lt: "<", gt: ">" } as Record<string, string>)[code]!,
  );

// A value passed back as the same array keeps its normalized form, so tokens keep their ids and hosts.
const normalized = /* @__PURE__ */ new WeakMap<TokenSegments, TokenSegments>();
function normalizedOnce(value: TokenSegments): TokenSegments {
  let result = normalized.get(value);
  if (result === undefined) {
    result = normalizeTokenValue(value);
    normalized.set(value, result);
    normalized.set(result, result);
  }
  return result;
}

// The form a control belongs to: the one `form` names, else the one it sits in.
function ownerForm(el: Element | null, formId: string | undefined): HTMLFormElement | null {
  if (el === null) return null;
  if (formId === undefined) return el.closest("form");
  const named = el.ownerDocument.getElementById(formId);
  return named?.localName === "form" ? (named as HTMLFormElement) : null;
}

export function createTokenEditor(options: TokenEditorOptions): TokenEditor {
  const read = options.read;
  let lastProp = read().value;
  let committed = normalizedOnce(lastProp ?? options.defaultValue ?? NO_VALUE);
  let shown: TokenSegments | undefined;
  let revision = 0;
  let selected: readonly string[] = [];
  let selection: TokenTextRange | null = null;
  let pendingSelection: TokenTextRange | undefined;
  let focused = false;
  let composing = false;
  let element: HTMLElement | null = null;
  let view: TokenView | undefined;
  const listeners = new Set<() => void>();
  const followers = new Set<(change: TokenEditorChange) => void>();
  const history = createUndoStack<HistoryEntry>({ limit: 100 });
  history.record({ value: committed, selection: null });
  // Bumped by a seal, so the next grouped edit cannot join the step before it.
  let groupEpoch = 0;
  let messages: string[] = [];

  const notify = (): void => {
    revision += 1;
    notifyListeners(listeners);
  };
  const emit = (change: TokenEditorChange): void => {
    notifyListeners(followers, change);
  };
  const seal = (): void => {
    groupEpoch += 1;
    history.seal();
  };
  const codec = (): TokenSegmentCodec | undefined => read().codec;
  const editable = (): boolean => {
    const props = read();
    return props.disabled !== true && props.readOnly !== true;
  };

  // Several messages in one task are one announcement.
  function say(message: string): void {
    messages.push(message);
    announce(messages.join(". "));
    queueMicrotask(() => {
      messages = [];
    });
  }

  // Takes a controlled value the owner set since the last look. A value this
  // editor committed comes back as the same array and changes nothing.
  function adopt(): TokenSegments {
    const prop = read().value;
    if (prop !== undefined && prop !== lastProp) {
      lastProp = prop;
      const next = normalizedOnce(prop);
      if (next !== committed) {
        if (!sameTokenValue(next, committed)) {
          history.record({ value: next, selection: null });
          seal();
        }
        committed = next;
      }
    }
    return committed;
  }

  function writeSelected(): boolean {
    const next = tokenValueIdsIn(committed, selection);
    if (next.length === selected.length && next.every((id, index) => id === selected[index])) return false;
    // Hosts say when their token is selected, for styling tokens without a framework part.
    for (const id of selected) view?.hostElement(id)?.removeAttribute("data-selected");
    for (const id of next) view?.hostElement(id)?.setAttribute("data-selected", "");
    selected = next;
    return true;
  }

  // What the editor shows: the owner's value while controlled, else the editor's own.
  const visible = (): TokenSegments => {
    const prop = read().value;
    return prop === undefined ? committed : normalizedOnce(prop);
  };

  // Shows the value, and the selection an edit left.
  function render(): void {
    if (view === undefined) return;
    shown = visible();
    view.render(shown);
    const length = tokenValueLength(shown);
    const target = pendingSelection ?? (focused ? selection : null);
    pendingSelection = undefined;
    if (target !== null && focused) {
      view.select({ start: Math.min(target.start, length), end: Math.min(target.end, length) });
    }
  }

  function commit(next: TokenSegments, edit: Edit): boolean {
    const before = adopt();
    const value = normalizeTokenValue(next);
    normalized.set(value, value);
    if (sameTokenValue(before, value)) {
      if (edit.selection !== undefined) setSelection(edit.selection);
      return false;
    }
    const kept = new Set<string>();
    for (const segment of value) if (isToken(segment) && segment.id !== undefined) kept.add(segment.id);
    const removed = before.filter((segment): segment is SegmentToken => isToken(segment) && !kept.has(segment.id!));
    committed = value;
    if (edit.selection !== undefined) {
      selection = edit.selection;
      pendingSelection = edit.selection;
    }
    if (edit.record !== false) {
      history.record(
        { value, selection: edit.selection ?? null },
        edit.group === undefined ? undefined : `${edit.group}:${groupEpoch}`,
      );
    }
    // A controlled value shows once the owner passes it back, in `sync`.
    if (read().value === undefined) render();
    writeSelected();
    notify();
    emit({ type: "input", before: tokenValueText(before), after: tokenValueText(value), user: USER_REASONS.has(edit.reason) });
    for (const token of removed) say(`Removed ${describe(token)} ${token.label}`);
    read().onChange?.(value, { reason: edit.reason, removed });
    // A controlled owner that did not take the value gets its own value shown back.
    if (read().value !== undefined) {
      setTimeout(() => {
        const prop = read().value;
        if (committed !== value || prop === undefined || normalizedOnce(prop) === value) return;
        lastProp = prop;
        committed = normalizedOnce(prop);
        render();
        notify();
      });
    }
    return true;
  }

  function setSelection(next: TokenTextRange | null): void {
    selection = next;
    if (next !== null && view !== undefined && focused) view.select(next);
    if (writeSelected()) notify();
    emit({ type: "selection" });
  }

  function replace(
    range: TokenTextRange,
    content: string | SegmentToken | TokenSegments,
    replaceOptions: { readonly resolve?: PromiseLike<unknown> | undefined; readonly reason?: TokenValueChangeReason } = {},
  ): boolean {
    const value = adopt();
    const pending = replaceOptions.resolve;
    let inserted: TokenSegment[];
    if (Array.isArray(content)) inserted = [...normalizeTokenValue(content as TokenSegments)];
    else if (typeof content === "string") inserted = [content];
    else inserted = [withFreshTokenId(value, pending === undefined ? (content as SegmentToken) : { ...(content as SegmentToken), status: "pending" })];
    const token = inserted.length === 1 && isToken(inserted[0]) ? inserted[0] : undefined;
    const following = tokenValueText(value)[range.end];
    if (token !== undefined && (following === undefined || !/\s/u.test(following))) inserted.push(" ");
    const end = range.start + tokenValueLength(inserted);
    seal();
    if (!commit(replaceTokenValue(value, range, inserted), { reason: replaceOptions.reason ?? "insert", selection: caretAt(end) })) {
      return false;
    }
    seal();
    if (token !== undefined) say(`Inserted ${describe(token)} ${token.label}`);
    if (token === undefined || pending === undefined) return true;
    const id = token.id!;
    pending.then(
      (result) => {
        const patch: Partial<SegmentToken> = { status: undefined };
        if (typeof result === "object" && result !== null) {
          const { label, data } = result as { label?: unknown; data?: unknown };
          if (typeof label === "string") Object.assign(patch, { label });
          if (typeof data === "object" && data !== null) Object.assign(patch, { data });
        }
        if (updateToken(id, patch)) say(`${patch.label ?? token.label} ready`);
      },
      () => {
        say(`Couldn't add ${token.label}`);
        removeToken(id, { reason: "remove", record: false });
      },
    );
    return true;
  }

  function updateToken(id: string, patch: Partial<SegmentToken>): boolean {
    const update = (value: TokenSegments): TokenSegments =>
      value.map((segment) => (isToken(segment) && segment.id === id ? { ...segment, ...patch, id } : segment));
    // History first: a token removed while it loads comes back settled on undo.
    history.map((entry) => ({ ...entry, value: update(entry.value) }));
    if (!adopt().some((segment) => isToken(segment) && segment.id === id)) return false;
    return commit(update(committed), { reason: "update", record: false });
  }

  function removeToken(id: string, { reason = "remove", record = true }: { reason?: TokenValueChangeReason; record?: boolean } = {}): boolean {
    const remove = (value: TokenSegments): TokenSegments =>
      value.filter((segment) => !(isToken(segment) && segment.id === id));
    if (!record) history.map((entry) => ({ ...entry, value: remove(entry.value) }));
    seal();
    return commit(remove(adopt()), { reason, record });
  }

  function step(entry: HistoryEntry | undefined, reason: "undo" | "redo"): boolean {
    seal();
    if (entry === undefined) return false;
    return commit(entry.value, { reason, selection: entry.selection ?? undefined, record: false });
  }
  const undo = (): boolean => editable() && step(history.undo(), "undo");
  const redo = (): boolean => editable() && step(history.redo(), "redo");

  function submit(): void {
    const onSubmit = read().onSubmit;
    if (onSubmit !== undefined) {
      onSubmit(adopt());
      return;
    }
    ownerForm(element, read().form)?.requestSubmit();
  }
  const canSubmit = (): boolean => read().onSubmit !== undefined || ownerForm(element, read().form) !== null;

  function bind(el: HTMLElement): () => void {
    element = el;
    const doc = el.ownerDocument;
    const local = createTokenView(el, {
      describe,
      customContent: () => options.customContent?.() ?? false,
      onHosts: notify,
    });
    view = local;
    render();
    // Where the last typing or deletion left the caret. An edit anywhere else starts a new undo step.
    let lastEnd = -1;
    let afterSpace = false;
    // The selection a drag started from inside the editor.
    let dragged: TokenTextRange | null = null;
    // The token the first Backspace selected, under `tokenDeletion: "select"`.
    let armed: string | null = null;

    function edit(
      next: TokenSegments,
      after: TokenTextRange,
      details: { reason: TokenValueChangeReason; group?: string; at?: number },
    ): void {
      if (details.group !== undefined && details.at !== undefined && details.at !== lastEnd) seal();
      commit(next, { reason: details.reason, selection: after, group: details.group });
      lastEnd = details.group === undefined ? -1 : after.end;
    }

    function insertText(text: string, range: TokenTextRange): void {
      // A new word starts a new undo step.
      if (afterSpace && /\S/u.test(text)) seal();
      afterSpace = /\s$/u.test(text);
      edit(replaceTokenValue(committed, range, [text]), caretAt(range.start + text.length), {
        reason: "input-change",
        group: "insert",
        at: range.start,
      });
    }

    // One keystroke on a token: removes it, selects it first, or turns it back into its text.
    function removeAt(token: SegmentToken, offset: number): void {
      const id = token.id!;
      const policy = read().tokenDeletion ?? "whole";
      const range = { start: offset, end: offset + 1 };
      if (policy === "select" && armed !== id) {
        armed = id;
        local.select(range);
        say(`${token.label}, ${describe(token)}, selected. Press Backspace again to remove it`);
        return;
      }
      armed = null;
      const trigger = token.data?.["trigger"];
      const text = policy === "revert" ? `${typeof trigger === "string" ? trigger : ""}${token.label}` : "";
      seal();
      edit(replaceTokenValue(committed, range, text === "" ? [] : [text]), caretAt(offset + text.length), {
        reason: "input-change",
      });
    }

    // Backspace, Delete and their word and line forms, applied to the value.
    function remove(type: string, range: TokenTextRange): void {
      if (range.start !== range.end) {
        armed = null;
        seal();
        edit(replaceTokenValue(committed, range, []), caretAt(range.start), {
          reason: type === "deleteByCut" ? "cut" : "input-change",
        });
        return;
      }
      const direction = type.includes("Backward") ? -1 : 1;
      const at = range.start;
      const neighbour = direction < 0 ? at - 1 : at;
      const token = tokenValueAt(committed, neighbour);
      if (token !== undefined && /^delete(Content|Word)/u.test(type)) {
        removeAt(token, neighbour);
        return;
      }
      armed = null;
      const target = tokenValueDeletionEnd(type, committed, at, direction);
      if (target === at) return;
      const start = Math.min(at, target);
      edit(replaceTokenValue(committed, { start, end: Math.max(at, target) }, []), caretAt(start), {
        reason: "input-change",
        group: "delete",
        at,
      });
    }

    // The range an input event replaces, like an autocorrected word, when it is not the selection.
    function targetRange(event: InputEvent): TokenTextRange | null {
      const [target] = event.getTargetRanges?.() ?? [];
      if (target === undefined) return null;
      return {
        start: local.offsetAt(target.startContainer, target.startOffset),
        end: local.offsetAt(target.endContainer, target.endOffset),
      };
    }

    function onBeforeInput(event: InputEvent): void {
      const type = event.inputType;
      if (!editable()) {
        event.preventDefault();
        return;
      }
      if (type === "historyUndo" || type === "historyRedo") {
        event.preventDefault();
        if (type === "historyUndo") undo();
        else redo();
        return;
      }
      // An input method owns its composition until it ends.
      if (type === "insertCompositionText" || composing) return;
      const range = local.selection();
      if (range === null) return;
      const anchor = doc.getSelection()?.anchorNode ?? null;
      if (type === "insertText" || type === "insertReplacementText") {
        const text = event.data ?? event.dataTransfer?.getData("text/plain") ?? "";
        const target = targetRange(event) ?? range;
        // Typing at a caret in text goes through, and the input event reads it.
        if (type === "insertText" && target.start === target.end && !local.inHost(anchor)) return;
        event.preventDefault();
        insertText(text, target);
        return;
      }
      event.preventDefault();
      if (type === "insertParagraph" || type === "insertLineBreak") insertText("\n", range);
      else if (type.startsWith("delete")) remove(type, range);
      else if (type === "insertFromYank") insertText(event.data ?? "", range);
      // Paste, drop and cut have events of their own; formatting stays out.
    }

    function reconcile(event?: InputEvent): void {
      // What an input method committed into a read-only editor comes back out.
      if (!editable()) {
        render();
        return;
      }
      const next = local.read();
      const after = local.selection() ?? caretAt(tokenValueLength(next));
      const text = event?.data ?? "";
      if (afterSpace && /\S/u.test(text)) seal();
      if (text !== "") afterSpace = /\s$/u.test(text);
      edit(next, after, {
        reason: "input-change",
        ...(event === undefined ? {} : { group: "insert" }),
        at: after.end - text.length,
      });
    }

    function onInput(event: Event): void {
      if (composing || (event as InputEvent).isComposing) return;
      reconcile(event as InputEvent);
    }

    // An arrow next to a token moves past it in one press. The anchors around a
    // host are caret stops of their own to the browser, which would cost one more.
    function crossToken(event: KeyboardEvent): void {
      const range = local.selection();
      if (range === null || range.start !== range.end) return;
      const rtl = getComputedStyle(el).direction === "rtl";
      const forward = (event.key === "ArrowRight") !== rtl;
      const target = forward ? range.end : range.start - 1;
      if (tokenValueAt(committed, target) === undefined) return;
      event.preventDefault();
      local.select(caretAt(forward ? target + 1 : target));
    }

    function onKeyDown(event: KeyboardEvent): void {
      if (event.defaultPrevented || event.isComposing || composing || event.keyCode === 229) return;
      const apple = isApplePlatform();
      const mod = apple ? event.metaKey : event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && !event.altKey && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (!apple && event.ctrlKey && key === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && !event.shiftKey && !mod && !event.altKey) {
        crossToken(event);
        return;
      }
      // Formatting has no place in plain text, and WebKit and Firefox send no beforeinput for it.
      if (mod && (key === "b" || key === "i" || key === "u")) {
        event.preventDefault();
        return;
      }
      if (event.key !== "Enter") return;
      const shortcut = read().submitShortcut ?? "enter";
      const submits = shortcut === "enter" ? !event.shiftKey && !mod && !event.altKey : mod && !event.shiftKey;
      // With nothing to submit, Enter is left to start a new line.
      if (!submits || !canSubmit()) return;
      event.preventDefault();
      submit();
    }

    function writeClipboard(data: DataTransfer | null, range: TokenTextRange): void {
      if (data === null) return;
      const part = sliceTokenValue(committed, range.start, range.end);
      const text = segmentsToText(part, codec() ?? "");
      const label = segmentsLabel(part);
      data.setData("text/plain", read().copy === "label" ? label : text);
      // The codec text rides in an attribute, so a paste into a token input gets the tokens back.
      data.setData("text/html", `<span data-ui-tokens="${escapeHtml(text)}">${escapeHtml(label)}</span>`);
    }

    function readClipboard(data: DataTransfer | null): TokenSegments {
      if (data === null) return NO_VALUE;
      const tokens = /data-ui-tokens="([^"]*)"/u.exec(data.getData("text/html"));
      const text = tokens === null ? data.getData("text/plain") : unescapeHtml(tokens[1]!);
      const format = codec();
      if (format === undefined) return text === "" ? NO_VALUE : [text];
      return segmentsFromText(text, format);
    }

    function onCopy(event: ClipboardEvent): void {
      const range = local.selection();
      if (range === null || range.start === range.end) return;
      event.preventDefault();
      writeClipboard(event.clipboardData, range);
    }

    function onCut(event: ClipboardEvent): void {
      const range = local.selection();
      if (range === null || range.start === range.end) return;
      event.preventDefault();
      if (!editable()) return;
      writeClipboard(event.clipboardData, range);
      seal();
      edit(replaceTokenValue(committed, range, []), caretAt(range.start), { reason: "cut" });
    }

    function onPaste(event: ClipboardEvent): void {
      if (event.defaultPrevented) return;
      event.preventDefault();
      const range = local.selection();
      if (range === null || !editable()) return;
      const content = readClipboard(event.clipboardData);
      // An image or a file has no text, and leaves the selection alone.
      if (content.length === 0) return;
      seal();
      edit(replaceTokenValue(committed, range, content), caretAt(range.start + tokenValueLength(content)), {
        reason: "paste",
      });
    }

    function onDragStart(event: DragEvent): void {
      const range = local.selection();
      if (range === null || range.start === range.end) return;
      dragged = range;
      writeClipboard(event.dataTransfer, range);
    }

    function onDragEnd(): void {
      dragged = null;
    }

    // The DOM point under the pointer, in whichever form the engine offers.
    function pointFrom(event: DragEvent): readonly [Node, number] | null {
      const position = (
        doc as Document & {
          caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
        }
      ).caretPositionFromPoint?.(event.clientX, event.clientY);
      if (position) return [position.offsetNode, position.offset];
      const range = doc.caretRangeFromPoint?.(event.clientX, event.clientY);
      return range ? [range.startContainer, range.startOffset] : null;
    }

    function onDrop(event: DragEvent): void {
      event.preventDefault();
      const source = dragged;
      dragged = null;
      if (!editable()) return;
      const point = pointFrom(event);
      let at = point === null ? tokenValueLength(committed) : local.offsetAt(point[0], point[1]);
      const content = readClipboard(event.dataTransfer);
      let current = committed;
      // A drag inside the editor moves the text, unless it is dropped onto itself.
      if (source !== null && !(event.ctrlKey || event.altKey)) {
        if (at > source.start && at < source.end) return;
        current = replaceTokenValue(current, source, []);
        if (at >= source.end) at -= source.end - source.start;
      }
      seal();
      edit(replaceTokenValue(current, caretAt(at), content), caretAt(at + tokenValueLength(content)), { reason: "drop" });
    }

    function onCompositionStart(): void {
      composing = true;
    }

    // The committed text is read back as one step of its own.
    function onCompositionEnd(): void {
      composing = false;
      seal();
      reconcile();
      seal();
    }

    // A caret inside a token's host moves to its edge, and a selection that
    // touches a token covers all of it.
    function onSelectionChange(): void {
      const current = doc.getSelection();
      if (current === null || current.rangeCount === 0 || !el.contains(current.anchorNode)) return;
      const range = local.selection();
      if (range === null) return;
      if (local.inHost(current.anchorNode) || local.inHost(current.focusNode)) local.select(range);
      if (armed !== null && !(range.end - range.start === 1 && tokenValueAt(committed, range.start)?.id === armed)) {
        armed = null;
      }
      setSelection(range);
    }

    function onFocus(): void {
      focused = true;
      setSelection(local.selection());
    }

    // A dropped compositionend cannot leave the editor stuck composing.
    function onBlur(): void {
      composing = false;
      focused = false;
      emit({ type: "selection" });
    }

    const bound: [EventTarget, string, EventListener][] = [
      [el, "beforeinput", onBeforeInput as EventListener],
      [el, "input", onInput],
      [el, "keydown", onKeyDown as EventListener],
      [el, "copy", onCopy as EventListener],
      [el, "cut", onCut as EventListener],
      [el, "paste", onPaste as EventListener],
      [el, "dragstart", onDragStart as EventListener],
      [el, "dragend", onDragEnd],
      [el, "drop", onDrop as EventListener],
      [el, "compositionstart", onCompositionStart],
      [el, "compositionend", onCompositionEnd],
      [el, "focus", onFocus],
      [el, "blur", onBlur],
      [doc, "selectionchange", onSelectionChange],
    ];
    for (const [target, type, listener] of bound) target.addEventListener(type, listener);
    if (doc.activeElement === el) onFocus();
    return () => {
      for (const [target, type, listener] of bound) target.removeEventListener(type, listener);
      if (view === local) {
        view = undefined;
        element = null;
        shown = undefined;
        focused = false;
      }
      local.destroy();
    };
  }

  const editor: TokenEditor = {
    value: adopt,
    version: () => revision,
    editable,
    text: () => segmentsToText(adopt(), codec() ?? ""),
    label: () => segmentsLabel(adopt()),
    isSelected: (id) => selected.includes(id),
    bind,
    sync() {
      adopt();
      if (view !== undefined && shown !== visible()) {
        render();
        writeSelected();
      }
    },
    element: () => element,
    hosts: () => view?.hosts() ?? [],
    focused: () => focused,
    composing: () => composing,
    selection: () => selection,
    textBefore(length) {
      if (!focused || selection === null) return null;
      const caret = selection.end;
      const offset = Math.max(0, caret - length);
      return { text: tokenValueText(committed).slice(offset, caret), offset };
    },
    rectAt: (offset) => view?.rectAt(offset) ?? null,
    replace(range, content, replaceOptions) {
      if (!editable()) return false;
      return replace(range, content, replaceOptions);
    },
    insert(content, { at = "caret", resolve } = {}) {
      if (!editable()) return false;
      const length = tokenValueLength(adopt());
      let range: TokenTextRange;
      if (at === "start") range = caretAt(0);
      else if (typeof at === "number") range = caretAt(Math.max(0, Math.min(length, Math.trunc(at))));
      else if (at === "end" || selection === null) range = caretAt(length);
      else range = selection;
      return replace(range, content, resolve === undefined ? {} : { resolve });
    },
    updateToken,
    removeToken: (id) => editable() && removeToken(id),
    undo,
    redo,
    canUndo: () => history.canUndo(),
    canRedo: () => history.canRedo(),
    clear: () => editable() && (seal(), commit(NO_VALUE, { reason: "clear", selection: caretAt(0) })),
    focus({ at = "end" } = {}) {
      if (element === null) return;
      element.focus({ preventScroll: true });
      focused = true;
      setSelection(caretAt(at === "start" ? 0 : tokenValueLength(adopt())));
    },
    submit,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onChange(follower) {
      followers.add(follower);
      return () => {
        followers.delete(follower);
      };
    },
  };
  return editor;
}
