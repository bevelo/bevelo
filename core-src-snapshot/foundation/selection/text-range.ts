// Caret arithmetic over a token list: which word the caret is in, which line it
// is on, and which tokens a span covers. A token input, a mention field and a
// rich-text editor all ask this, and all of them ask it about tokens rather than
// about a string, because the units the user sees (a chip, a word, a line) are
// not the units the string has.
//
// Offsets are UTF-16 code units, the units `selectionStart` reports and
// `String.length` counts, because the caret's offset comes from the field and
// has to go back to it unchanged. Subdividing text into code points, words and
// graphemes is the tokeniser's job; this module takes the tokens it is given.
//
// The rejected alternative is asking the browser: `window.getSelection()` and
// `InputEvent.getTargetRanges()` answer for one browser's editing host, not for
// a token list a component renders, and they cannot answer at all before the
// tokens are in the document.

/**
 * What a token is, as far as a word or line boundary cares.
 * @experimental
 */
export type TextTokenKind =
  /** A run of text: adjacent word tokens form one word. */
  | "word"
  /** Whitespace: adjacent space tokens form one run, which a double-click selects. */
  | "space"
  /** One indivisible unit, like a chip: never split, and always its own word. */
  | "atomic"
  /** A hard break, which ends a line and belongs to neither side of it. */
  | "break";

/**
 * One token and the text it holds.
 * @experimental
 */
export interface TextToken {
  /** The token's key. */
  readonly id: string;
  /** The text it contributes to the field's value, which decides its span. */
  readonly text: string;
  /** What it is. Defaults to `"word"`. */
  readonly kind?: TextTokenKind;
}

/**
 * A token's half-open span `[start, end)` in the field's value.
 * @experimental
 */
export interface TokenSpan {
  /** The token's key. */
  readonly id: string;
  /** First code unit belonging to the token. */
  readonly start: number;
  /** One past its last code unit; equal to `start` for an empty token. */
  readonly end: number;
  /** What the token is. */
  readonly kind: TextTokenKind;
}

/**
 * A half-open span of the field's value.
 * @experimental
 */
export interface TextSpan {
  /** First code unit of the span. */
  readonly start: number;
  /** One past its last code unit. */
  readonly end: number;
}

/**
 * Where every token sits in the field's value.
 *
 * Offsets accumulate over the tokens' own text, so a token list and the string a
 * field holds agree by construction; a caller that renders separators between
 * tokens includes them as space tokens, which is also what makes the caret land
 * where the user sees it.
 * @experimental
 */
export function tokenSpans(tokens: readonly TextToken[]): TokenSpan[] {
  const spans: TokenSpan[] = [];
  let at = 0;
  for (const token of tokens) {
    const end = at + token.text.length;
    spans.push({ id: token.id, start: at, end, kind: token.kind ?? "word" });
    at = end;
  }
  return spans;
}

/**
 * The token the caret sits in, or undefined at the very end of the value.
 *
 * Spans are half-open, so a caret exactly on a boundary belongs to the token
 * after it — which is where typing puts the character, and therefore where the
 * user thinks the caret is.
 * @experimental
 */
export function tokenAt(spans: readonly TokenSpan[], offset: number): TokenSpan | undefined {
  if (!Number.isFinite(offset)) {
    return undefined;
  }
  return spans.find((span) => span.start <= offset && offset < span.end);
}

/**
 * The span of the word the caret is in: adjacent word tokens merge into one
 * word, a run of spaces is its own word (a double-click on whitespace selects
 * the run, as browsers do), an atomic token is never split, and a break is a
 * unit of its own.
 *
 * Undefined when the caret is past the last token: there is nothing there to
 * select, and returning the last word instead would select text the user is not
 * on.
 * @experimental
 */
export function wordRangeAt(spans: readonly TokenSpan[], offset: number): TextSpan | undefined {
  const at = tokenAt(spans, offset);
  if (at === undefined) {
    return undefined;
  }
  const merges = at.kind === "word" || at.kind === "space";
  let start = at.start;
  let end = at.end;
  if (merges) {
    let index = spans.indexOf(at);
    while (index > 0) {
      const previous = spans[index - 1];
      if (previous === undefined || previous.kind !== at.kind) {
        break;
      }
      start = previous.start;
      index -= 1;
    }
    index = spans.indexOf(at);
    while (index < spans.length - 1) {
      const next = spans[index + 1];
      if (next === undefined || next.kind !== at.kind) {
        break;
      }
      end = next.end;
      index += 1;
    }
  }
  return { start, end };
}

/**
 * The span of the line the caret is on, or undefined for an empty token list.
 *
 * A hard break ends a line without being part of it, so selecting a line never
 * drags the break into the copy — the same choice a browser makes when you
 * triple-click a paragraph. Two breaks in a row are an empty line, whose span is
 * zero-width at that point; the caret still lands on it, so it has to exist.
 *
 * One walk is enough, because a line's end is the next break's start: the caret
 * is on the first line whose break it has not reached yet, and past every break
 * it is on the last line.
 * @experimental
 */
export function lineRangeAt(spans: readonly TokenSpan[], offset: number): TextSpan | undefined {
  const last = spans[spans.length - 1];
  if (last === undefined) {
    return undefined;
  }
  const at = Number.isFinite(offset) ? Math.max(0, Math.min(last.end, offset)) : 0;
  let start = 0;
  for (const span of spans) {
    if (span.kind !== "break") {
      continue;
    }
    if (at < span.end) {
      return { start, end: span.start };
    }
    start = span.end;
  }
  return { start, end: last.end };
}

/**
 * The tokens a span covers, by any positive overlap.
 *
 * A zero-width token — an empty break, an empty chip — is never covered: it has
 * no area to select, and a selection that reports an invisible token as selected
 * makes the field's copy include text the user never saw.
 * @experimental
 */
export function tokensInSpan(spans: readonly TokenSpan[], span: TextSpan): string[] {
  const from = Math.min(span.start, span.end);
  const to = Math.max(span.start, span.end);
  return spans
    .filter((token) => token.end > token.start && token.end > from && token.start < to)
    .map((token) => token.id);
}