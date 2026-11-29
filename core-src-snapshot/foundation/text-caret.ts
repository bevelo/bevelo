// Caret arithmetic over the string a field actually holds: which line and column
// an offset is, where the word under the caret starts and ends, and which offsets
// a word-wise key should stop at. The reference kit answers this inside its
// <input> adapter, where the answer can only be read in a browser; here it is a
// function of the value, so a textarea, a token field's shadow value and a test
// share one answer without a mounted element.
//
// Offsets are UTF-16 code units, the units `selectionStart` reports and
// `String.length` counts, so an offset goes back to the field unchanged. Every
// boundary is built from `graphemes`, so no answer lands inside a cluster: a
// caret between the halves of an emoji is a position the browser cannot paint, and
// a word-wise delete that cut one in two would leave the field with a lone
// surrogate.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { graphemes } from "./text";
import type { TextSpan } from "./selection/text-range";

/**
 * A caret position as a reader counts it: lines from the top, columns from the
 * line's first character, both zero-based.
 *
 * The column is in code units, not clusters, because it is the inverse of an
 * offset and has to round-trip one exactly. A caller that wants the visual column
 * counts clusters itself; a caller that asks for the offset's column and gets one
 * it cannot address back is the bug this refuses.
 */
export interface LineColumn {
  /** Zero-based line number. */
  readonly line: number;
  /** Zero-based column, in UTF-16 code units. */
  readonly column: number;
}

/** Which way a caret key moves. */
export type CaretDirection = "left" | "right";

/** What a punctuation run means to the word under the caret. */
export interface WordSpanOptions {
  /**
   * `"internal"` (the default) keeps punctuation that joins two word runs, so
   * "don't" and "state-of-the-art" are one word — which is what a double-click
   * selects in every browser. `"separate"` keeps only the word characters, for a
   * host that wants "don't" to be "don" and "t".
   */
  readonly punctuation?: "internal" | "separate";
}

/** What a punctuation run means to a caret moving by word. */
export interface WordMoveOptions {
  /**
   * `"skip"` (the default) treats punctuation as a separator the caret crosses
   * without stopping, which is Chromium's Ctrl+Arrow on Windows and Linux.
   * `"attach"` makes a punctuation run that touches a word part of it, so the caret
   * stops after the comma in "foo," — the macOS Option+Arrow reading of the same
   * key. Two platforms, one function: a component passes the policy the host asked
   * for instead of writing its own table.
   */
  readonly punctuation?: "skip" | "attach";
}

/**
 * The range an input method currently owns in a field's value.
 *
 * The adapter computes it — `compositionstart` records where the composing text
 * began and the value's growth gives the end — because only the DOM knows. Passing
 * it as data is what lets the rule below be tested without a composing IME.
 */
export interface CompositionState {
  /** Offset where the composing text starts, in the value's code units. */
  readonly start: number;
  /** Offset one past the composing text. */
  readonly end: number;
}

/** A line break, in the order of alternation so CRLF counts once. Kept in step
 * with `paragraphs` in text.ts: a line is what those breaks divide. */
const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/gu;

interface LineTable {
  readonly starts: readonly number[];
  /** Where each line ends, excluding its break: the span a line selection takes. */
  readonly ends: readonly number[];
}

/**
 * The starts and ends of every line, one walk over the breaks.
 *
 * The end is before the break rather than after it, because selecting a line must
 * not drag the newline into the copy — the same choice a browser makes on a
 * triple-click. A trailing break leaves a final empty line: "a\n" has two lines,
 * the second empty, which is where the caret goes when the reader presses End then
 * Down.
 */
function lineTable(text: string): LineTable {
  const starts: number[] = [0];
  const ends: number[] = [];
  for (const match of text.matchAll(LINE_BREAK)) {
    const at = match.index;
    ends.push(at);
    starts.push(at + match[0].length);
  }
  ends.push(text.length);
  return { starts, ends };
}

/** An offset a caret can actually hold: an integer in [0, length]. A NaN from an
 * unset selection is the start of the value, not a crash. */
function clampOffset(text: string, offset: number): number {
  if (!Number.isFinite(offset)) {
    return 0;
  }
  return Math.min(Math.max(0, Math.trunc(offset)), text.length);
}

/** The last line start at or before `at`, by binary search so a long value costs
 * a log of its line count rather than a walk. */
function lineIndexOf(starts: readonly number[], at: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((starts[middle] ?? 0) <= at) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return low;
}

/**
 * Where every line starts, in ascending order. A value with no break has one line.
 * Exported because a caller that maps every line (a gutter, a comment tracker)
 * should not derive the breaks a second time.
 */
export function lineStarts(text: string): readonly number[] {
  return lineTable(text).starts;
}

/**
 * The line and column an offset sits at. An offset past the end is the end's
 * position, a negative one is the start's, and a fractional one is truncated: a
 * caret cannot sit between two code units.
 */
export function lineColumnAt(text: string, offset: number): LineColumn {
  const at = clampOffset(text, offset);
  const { starts, ends } = lineTable(text);
  const line = lineIndexOf(starts, at);
  const start = starts[line] ?? 0;
  // An offset strictly inside a CRLF pair is not a caret position the browser can
  // paint, so it reports the line's end. That is what makes the round trip total:
  // every offset that is addressable comes back as itself, and the one that is not
  // comes back as the nearest one that is.
  return { line, column: Math.min(at - start, (ends[line] ?? text.length) - start) };
}

/**
 * The offset a line and column name, clamped to the line: a column past its end is
 * the end of the line, not the start of the next one. That clamp is the whole
 * point — End then a Down key that overshoots must not land on another line.
 *
 * The column is code units and is *not* snapped to a cluster boundary: this is the
 * inverse of `lineColumnAt` and has to round-trip. A caller that derived the column
 * from a visual measurement passes it through `snapToGrapheme` first.
 */
export function offsetAtLineColumn(text: string, line: number, column: number): number {
  const table = lineTable(text);
  const last = table.starts.length - 1;
  const index = Number.isFinite(line) ? Math.min(Math.max(0, Math.trunc(line)), last) : 0;
  const start = table.starts[index] ?? 0;
  const end = table.ends[index] ?? text.length;
  const within = Number.isFinite(column) ? Math.min(Math.max(0, Math.trunc(column)), end - start) : 0;
  return start + within;
}

/**
 * The line the caret is on, without its break. An empty value has one empty line,
 * so the answer is a zero-width span at 0 rather than undefined: a caret in an
 * empty field is still on a line, and a caller that has to special-case it will
 * forget to.
 */
export function lineSpanAt(text: string, offset: number): TextSpan {
  const { starts, ends } = lineTable(text);
  const line = lineIndexOf(starts, clampOffset(text, offset));
  return { start: starts[line] ?? 0, end: ends[line] ?? text.length };
}

/**
 * Whether a grapheme counts as a word character: a letter, a digit, a combining
 * mark, or a connector such as the underscore.
 *
 * The underscore is here because Unicode's word rules call it a connector, which
 * is why `foo_bar` is one word to a double-click; the caret and the fuzzy scorer
 * both ask this function so "next word" and "word-start bonus" cannot drift.
 */
export function isWordChar(char: string): boolean {
  return /[\p{L}\p{N}\p{M}\p{Pc}]/u.test(char);
}

type RunKind = "word" | "space" | "punct";

interface Run {
  readonly kind: RunKind;
  readonly start: number;
  readonly end: number;
}

/**
 * The value split into maximal runs of one kind, with offsets taken from the
 * clusters they are built from.
 *
 * Runs rather than a boundary list because both questions the caller asks — "where
 * does this word end" and "what does this key cross" — are answered by walking
 * runs, and a boundary list would have to be turned back into runs by each caller.
 */
function runsOf(text: string): Run[] {
  const runs: Run[] = [];
  let at = 0;
  for (const cluster of graphemes(text)) {
    const kind: RunKind = /^\s+$/u.test(cluster)
      ? "space"
      : isWordChar(cluster)
        ? "word"
        : "punct";
    const end = at + cluster.length;
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === kind) {
      runs[runs.length - 1] = { kind, start: last.start, end };
    } else {
      runs.push({ kind, start: at, end });
    }
    at = end;
  }
  return runs;
}

/** The run the offset is in, or the last one when the offset is the value's end. */
function runIndexAt(runs: readonly Run[], at: number): number {
  for (let index = runs.length - 1; index >= 0; index -= 1) {
    const run = runs[index];
    if (run !== undefined && run.start <= at) {
      return index;
    }
  }
  return 0;
}

/** The word runs joined by the punctuation runs between them. */
function mergeWordSpan(runs: readonly Run[], index: number): TextSpan {
  const hit = runs[index];
  if (hit === undefined) {
    return { start: 0, end: 0 };
  }
  let start = hit.start;
  let end = hit.end;
  let cursor = index;
  while (cursor + 2 < runs.length) {
    const join = runs[cursor + 1];
    const next = runs[cursor + 2];
    if (join === undefined || next === undefined) {
      break;
    }
    if (join.kind !== "punct" || next.kind !== "word") {
      break;
    }
    end = next.end;
    cursor += 2;
  }
  cursor = index;
  while (cursor - 2 >= 0) {
    const join = runs[cursor - 1];
    const previous = runs[cursor - 2];
    if (join === undefined || previous === undefined) {
      break;
    }
    if (join.kind !== "punct" || previous.kind !== "word") {
      break;
    }
    start = previous.start;
    cursor -= 2;
  }
  return { start, end };
}

/**
 * The word under the caret, for a double-click or a "select word" command.
 *
 * A word run joined to its neighbours by punctuation is one word, so "don't" and
 * "3.14" select whole; a punctuation run that stands alone is selected as itself,
 * which is what a browser does when the double-click lands on a dash; a run of
 * spaces is selected as the run, because selecting one space in a gap of four is a
 * selection the reader cannot see. A caret exactly at a run boundary belongs to
 * the run after it, except that a punctuation run touching a word gives that word:
 * the caret at the end of "foo," is still on "foo".
 */
export function wordSpanAt(
  text: string,
  offset: number,
  options: WordSpanOptions = {},
): TextSpan {
  const runs = runsOf(text);
  if (runs.length === 0) {
    return { start: 0, end: 0 };
  }
  const at = clampOffset(text, offset);
  const index = runIndexAt(runs, at);
  const hit = runs[index];
  if (hit === undefined) {
    return { start: 0, end: 0 };
  }
  if (hit.kind === "word") {
    return options.punctuation === "separate"
      ? { start: hit.start, end: hit.end }
      : mergeWordSpan(runs, index);
  }
  const previous = runs[index - 1];
  if (hit.kind === "punct" && at === hit.start && previous !== undefined && previous.kind === "word") {
    return options.punctuation === "separate"
      ? { start: previous.start, end: previous.end }
      : mergeWordSpan(runs, index - 1);
  }
  return { start: hit.start, end: hit.end };
}

/**
 * The stop points of a word-wise key.
 *
 * Under "skip" a unit is a word with the punctuation that joins it to another word
 * folded in, so "don't" is one stop; that is Unicode's word rule and it is why
 * Ctrl+Arrow does not stop inside a contraction. A punctuation run that stands
 * alone stays its own stop under "attach" but not under "skip", where it is a
 * separator like the space beside it.
 *
 * Under "attach" a unit is the whole run between spaces, so the caret stops after
 * the comma in "foo," and before it in "foo , bar" — a stop the reader can see.
 */
function unitsOf(text: string, options: WordMoveOptions): Run[] {
  const runs = runsOf(text);
  const units: Run[] = [];
  let index = 0;
  while (index < runs.length) {
    const run = runs[index];
    if (run === undefined) {
      break;
    }
    if (run.kind === "space") {
      index += 1;
      continue;
    }
    let end = run.end;
    let cursor = index + 1;
    if (options.punctuation === "attach") {
      while (cursor < runs.length) {
        const next = runs[cursor];
        if (next === undefined || next.kind === "space") {
          break;
        }
        end = next.end;
        cursor += 1;
      }
    } else if (run.kind === "punct") {
      // Under "skip" a punctuation run is a separator like the space beside it, so
      // it never becomes a stop of its own; it either joined a word above or it is
      // crossed.
      index += 1;
      continue;
    } else {
      while (cursor + 1 < runs.length) {
        const join = runs[cursor];
        const next = runs[cursor + 1];
        if (join === undefined || next === undefined) {
          break;
        }
        if (join.kind !== "punct" || next.kind !== "word") {
          break;
        }
        end = next.end;
        cursor += 2;
      }
    }
    units.push({ kind: run.kind, start: run.start, end });
    index = cursor;
  }
  return units;
}

/**
 * Where a word-wise key moves the caret. Right lands on the end of the next word,
 * left on the start of the one before — the asymmetry is the platform's, not an
 * accident: Option+Right in a macOS field and Ctrl+Right on Linux both leave the
 * caret at the end of the word to the right, and both go to the *start* of the
 * word to the left. A caret already at the value's end stays there, so a repeated
 * key settles instead of wrapping.
 */
export function moveCaretByWord(
  text: string,
  offset: number,
  direction: CaretDirection,
  options: WordMoveOptions = {},
): number {
  const at = clampOffset(text, offset);
  const units = unitsOf(text, options);
  if (direction === "right") {
    for (const unit of units) {
      if (unit.end > at) {
        return unit.end;
      }
    }
    return text.length;
  }
  for (let index = units.length - 1; index >= 0; index -= 1) {
    const unit = units[index];
    if (unit !== undefined && unit.start < at) {
      return unit.start;
    }
  }
  return 0;
}

/**
 * The span a word-wise delete removes: from the caret to where that key would have
 * moved it. A key at the value's edge removes nothing, so the answer is an empty
 * span at the caret rather than undefined — the caller replaces a span, and an
 * empty one is a no-op edit it already handles.
 */
export function deleteWordSpan(
  text: string,
  offset: number,
  direction: CaretDirection,
  options: WordMoveOptions = {},
): TextSpan {
  const at = clampOffset(text, offset);
  const to = moveCaretByWord(text, at, direction, options);
  return direction === "right" ? { start: at, end: to } : { start: to, end: at };
}

/**
 * The range a select-all command selects: the whole value, with no trimming and no
 * line-break special case. An empty value selects the empty span, because a
 * selection of nothing is still a selection.
 */
export function selectAllSpan(text: string): TextSpan {
  return { start: 0, end: text.length };
}

/**
 * The nearest offset a caret can hold, in the direction asked for.
 *
 * "before" is the cluster's start and "after" its end, which is what turns a
 * measured x position or an offset copied from another value into a caret the
 * browser can paint. A value with no clusters has one offset, zero.
 */
export function snapToGrapheme(
  text: string,
  offset: number,
  bias: "before" | "after" = "before",
): number {
  const at = clampOffset(text, offset);
  let previous = 0;
  for (const cluster of graphemes(text)) {
    const end = previous + cluster.length;
    if (at <= previous) {
      return previous;
    }
    if (at < end) {
      return bias === "before" ? previous : end;
    }
    previous = end;
  }
  return text.length;
}

/**
 * The span an edit may actually replace: never part of a cluster, and never half
 * of the range an input method owns.
 *
 * Both halves are the same failure. Replacing from the middle of "e" + combining
 * accent leaves a stray mark; replacing half of a composing region leaves the IME
 * holding text the value no longer has, and its next update re-inserts a mangled
 * version of it. Editing the *edge* of a composition is allowed — a caret sitting
 * on the boundary is not inside it — because a reader can legitimately commit text
 * and then type before it.
 */
export function replaceableSpan(
  text: string,
  span: TextSpan,
  composition?: CompositionState,
): TextSpan {
  const low = Math.min(span.start, span.end);
  const high = Math.max(span.start, span.end);
  const start = snapToGrapheme(text, low, "before");
  const end = snapToGrapheme(text, high, "after");
  if (composition === undefined) {
    return { start, end };
  }
  const composingStart = snapToGrapheme(text, composition.start, "before");
  const composingEnd = snapToGrapheme(text, composition.end, "after");
  const overlaps = start < composingEnd && end > composingStart;
  const inside = start === end && start > composingStart && start < composingEnd;
  if (!overlaps && !inside) {
    return { start, end };
  }
  return { start: Math.min(start, composingStart), end: Math.max(end, composingEnd) };
}
