// The value of a composed token input: plain text and tokens in reading order,
// and the edits a person or a controller makes to it.
//
// The editor is one text field after the committed segments. Its text is the
// draft: it joins the value when a token is inserted at the caret (the text
// before the caret becomes a text segment, the text after it stays in the
// editor) and when the value is submitted. Every function here is pure; the
// segment store in bindings/token-segments.ts holds the state an adapter
// renders.
//
// Internal module: not a public subpath.

/** One token inside a segment value. `id` names it for updates and removal. */
export interface SegmentToken {
  readonly id?: string | undefined;
  readonly type: string;
  readonly value: string;
  readonly label: string;
  readonly data?: Record<string, unknown> | undefined;
  /** `"pending"` while an inserted token's data loads, `"error"` when it failed. */
  readonly status?: string | undefined;
}

/** Plain text or a token. */
export type TokenSegment = string | SegmentToken;
/** Mixed text and token segments, in reading order. */
export type TokenSegments = readonly TokenSegment[];

/** A serializer/parser pair converting tokens to and from plain text. */
export interface TokenSegmentCodec<Value = SegmentToken> {
  parse(text: string): (string | Value)[];
  format(token: Value): string;
}

/** Why a segment value changed. */
export type TokenSegmentsChangeReason = "insert" | "update" | "remove" | "clear" | "undo";

/** What every segment change reports next to the value. */
export interface TokenSegmentsChangeDetails {
  readonly reason: TokenSegmentsChangeReason;
  /** The tokens the change took out of the value. */
  readonly removed: readonly SegmentToken[];
}

/** Where an inserted segment goes: an index into the segments, either end, or the editor's caret. */
export type TokenSegmentPosition = "start" | "end" | "caret" | number;

/** The editor as the segment model reads it: its text and its selection. */
export interface TokenSegmentsEditorState {
  readonly value: string;
  readonly selectionStart: number | null;
  readonly selectionEnd: number | null;
}

/** The parts of a keyboard event the segment keys read. */
export interface TokenSegmentKey {
  readonly key: string;
  readonly shiftKey?: boolean | undefined;
  readonly metaKey?: boolean | undefined;
  readonly ctrlKey?: boolean | undefined;
  readonly altKey?: boolean | undefined;
  readonly isComposing?: boolean | undefined;
}

/** What a key in the editor means for the segments. */
export type TokenSegmentKeyAction =
  | { readonly type: "submit" }
  | { readonly type: "remove"; readonly id: string }
  | { readonly type: "undo" };

const isToken = (segment: TokenSegment): segment is SegmentToken => typeof segment !== "string";

/** The tokens of a segment value, in order. */
export function segmentTokens(value: TokenSegments): SegmentToken[] {
  return value.filter(isToken);
}

function uniqueId(used: Set<string>, token: SegmentToken): string {
  const base = `${token.type}-${token.value}`;
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

/**
 * Gives every token without an id one derived from its type and value, unique
 * within the value. Returns the same array when every token already has one.
 */
export function withSegmentIds(value: TokenSegments): TokenSegments {
  if (value.every((segment) => !isToken(segment) || segment.id !== undefined)) return value;
  const used = new Set(segmentTokens(value).flatMap((token) => (token.id === undefined ? [] : [token.id])));
  return value.map((segment) =>
    !isToken(segment) || segment.id !== undefined ? segment : { ...segment, id: uniqueId(used, segment) },
  );
}

/** Merges neighbouring text segments and drops empty ones. */
export function joinSegmentText(value: TokenSegments): TokenSegments {
  const out: TokenSegment[] = [];
  for (const segment of value) {
    if (segment === "") continue;
    const last = out[out.length - 1];
    if (typeof segment === "string" && typeof last === "string") out[out.length - 1] = last + segment;
    else out.push(segment);
  }
  return out;
}

/** The value followed by the editor's draft text, as submitted. */
export function segmentsWithDraft(value: TokenSegments, draft: string): TokenSegments {
  return draft === "" ? value : joinSegmentText([...value, draft]);
}

/**
 * Parses text into segments. A codec decides the tokens; a separator splits
 * the text into one token per trimmed, non-empty piece.
 */
export function segmentsFromText(text: string, separatorOrCodec: string | TokenSegmentCodec = ","): TokenSegments {
  if (typeof separatorOrCodec === "object") return withSegmentIds(joinSegmentText(separatorOrCodec.parse(text)));
  return text
    .split(separatorOrCodec)
    .map((piece) => piece.trim())
    .filter(Boolean)
    .map((label, index) => ({ id: `${label}-${index}`, type: "token", value: label, label }));
}

/** Writes segments as text: a codec formats each token, otherwise each token is its label. */
export function segmentsToText(
  value: TokenSegments | readonly { readonly label: string }[],
  separatorOrCodec: string | TokenSegmentCodec = "",
): string {
  const segments = value as readonly (string | { readonly label: string })[];
  if (typeof separatorOrCodec === "object") {
    return segments
      .map((segment) => (typeof segment === "string" ? segment : separatorOrCodec.format(segment as SegmentToken)))
      .join("");
  }
  return segments.map((segment) => (typeof segment === "string" ? segment : segment.label)).join(separatorOrCodec);
}

/** The text a reader sees: text segments as they are, tokens as their labels. */
export function segmentsLabel(value: TokenSegments | readonly { readonly label: string }[] | string): string {
  return typeof value === "string" ? value : segmentsToText(value, "");
}

/** The result of an insertion: the next value, the editor's next text, and the inserted token. */
export interface TokenSegmentInsertion {
  readonly value: TokenSegments;
  readonly draft: string;
  readonly token: SegmentToken | undefined;
}

/**
 * Inserts text or a token. At the caret, the draft before the caret joins the
 * value ahead of the segment and the draft after it stays in the editor; an
 * index counts segments. A token without an id gets one.
 */
export function insertSegment(
  value: TokenSegments,
  segment: TokenSegment,
  at: TokenSegmentPosition = "caret",
  editor?: TokenSegmentsEditorState,
): TokenSegmentInsertion {
  let inserted: TokenSegment = segment;
  if (isToken(segment) && segment.id === undefined) {
    const used = new Set(segmentTokens(value).flatMap((token) => (token.id === undefined ? [] : [token.id])));
    inserted = { ...segment, id: uniqueId(used, segment) };
  }
  const token = isToken(inserted) ? inserted : undefined;
  const draft = editor?.value ?? "";
  if (at === "start") return { value: joinSegmentText([inserted, ...value]), draft, token };
  if (typeof at === "number") {
    const index = Math.max(0, Math.min(value.length, Math.trunc(at)));
    return { value: joinSegmentText([...value.slice(0, index), inserted, ...value.slice(index)]), draft, token };
  }
  if (at === "caret" && editor !== undefined) {
    const caret = Math.max(0, Math.min(draft.length, editor.selectionStart ?? draft.length));
    const end = Math.max(caret, Math.min(draft.length, editor.selectionEnd ?? caret));
    return {
      value: joinSegmentText([...value, draft.slice(0, caret), inserted]),
      draft: draft.slice(end),
      token,
    };
  }
  return { value: joinSegmentText([...value, inserted]), draft, token };
}

/** Patches one token; its id stays. */
export function updateSegmentToken(value: TokenSegments, id: string, patch: Partial<SegmentToken>): TokenSegments {
  return value.map((segment) => (isToken(segment) && segment.id === id ? { ...segment, ...patch, id } : segment));
}

/** Takes one token out; the text around it joins. */
export function removeSegmentToken(value: TokenSegments, id: string): TokenSegments {
  return joinSegmentText(value.filter((segment) => !isToken(segment) || segment.id !== id));
}

/** The tokens in `previous` that `next` no longer has. */
export function removedSegmentTokens(previous: TokenSegments, next: TokenSegments): SegmentToken[] {
  const kept = new Set(segmentTokens(next).map((token) => token.id));
  return segmentTokens(previous).filter((token) => !kept.has(token.id));
}

/** The undo stack after recording `value`, holding at most `limit` steps. */
export function pushSegmentsHistory(
  history: readonly TokenSegments[],
  value: TokenSegments,
  limit = 50,
): readonly TokenSegments[] {
  return [...history.slice(Math.max(0, history.length - limit + 1)), value];
}

/**
 * What a key pressed in the editor does: Enter submits (Shift+Enter and an
 * active composition do not); Backspace with the caret at the editor's start
 * removes the token just before it; Command/Control+Z in an empty editor undoes
 * the last segment step, leaving the editor's own undo to its text otherwise.
 */
export function segmentKeyAction(
  event: TokenSegmentKey,
  editor: TokenSegmentsEditorState,
  value: TokenSegments,
  state: { readonly editable: boolean; readonly canUndo: boolean },
): TokenSegmentKeyAction | undefined {
  if (event.isComposing === true) return undefined;
  if (event.key === "Enter" && event.shiftKey !== true) return { type: "submit" };
  if (!state.editable) return undefined;
  if (event.key === "Backspace" && editor.selectionStart === 0 && (editor.selectionEnd ?? 0) === 0) {
    const last = value[value.length - 1];
    return last !== undefined && isToken(last) && last.id !== undefined ? { type: "remove", id: last.id } : undefined;
  }
  const mod = event.metaKey === true || event.ctrlKey === true;
  if (mod && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "z" && editor.value === "" && state.canUndo) {
    return { type: "undo" };
  }
  return undefined;
}
