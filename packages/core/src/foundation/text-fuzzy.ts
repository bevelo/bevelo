// Fuzzy matching for a list that is filtered as the reader types: a command
// palette, a mention picker, a settings search. lists/filter's bands answer "does
// this label contain the query" and cannot answer "did the reader type the
// initials of two words" — "sd" finds nothing under a substring filter, and so does
// "usr st", while both name a command that exists.
//
// The scorer is a subsequence alignment with bonuses for a word start, a camel hump
// and a run, which is how one function answers the substring cases and the initials
// case at once. Case and accents fold through foldSearchText, the kit's one fold, so
// the scorer and the filter cannot disagree about "Café"; the fold is applied per
// grapheme so a matched position maps back to an offset in the text the reader sees,
// which is what makes highlighting possible at all.
//
// The score is a band, not a percentage: exact, prefix, word start, substring, then
// subsequence, with the subsequence band capped below the substring band so an
// initials match never outranks a literal one. Callers compare scores; a printed
// "87% match" would promise a precision this model does not have.
//
// Internal module: not a public subpath.

import { foldSearchText, type TextOf } from "./lists/filter";
import { graphemes } from "./text";
import { isWordChar } from "./text-caret";
import type { TextSpan } from "./selection/text-range";

/**
 * A candidate broken the way the scorer compares it, with every folded character
 * remembering which grapheme of the original it came from.
 *
 * The map is the whole reason this is not just foldSearchText: a highlighted range
 * has to point at the text the element renders, and folding changes both the length
 * of a grapheme ("e" + combining accent folds to one code unit) and the length of
 * the text (a run of spaces folds to one). Reading the mapping is what lets
 * `ranges` address the original, not the fold.
 */
interface Folded {
  readonly text: string;
  /** Original offset where each folded character starts. */
  readonly starts: readonly number[];
  /** Original offset one past each folded character. */
  readonly ends: readonly number[];
  /** Whether the original grapheme started with an uppercase letter. */
  readonly upper: readonly boolean[];
}

/** A matched piece: how well it scored, and where. */
export interface FuzzyMatch {
  /** From 0 (no match) to 1 (the query is the whole text). */
  readonly score: number;
  /** The matched spans of the original text, ascending and merged, for highlighting. */
  readonly ranges: readonly TextSpan[];
}

/** One ranked item: the host's value, its score and the ranges to paint. */
export interface FuzzyHit<T> {
  readonly item: T;
  /** The best piece's score. */
  readonly score: number;
  /** The matched spans of the piece that scored best, in that piece's offsets. */
  readonly ranges: readonly TextSpan[];
}

/** What `rankFuzzy` keeps. */
export interface FuzzyRankOptions {
  /** How many hits to return at most; every hit when absent. */
  readonly limit?: number;
}

/**
 * Folds one string, character by character, keeping the offsets.
 *
 * The rule is foldSearchText's — lowercase, NFD, combining marks dropped — applied
 * per grapheme instead of to the whole string, because the whole-string version
 * trims and collapses whitespace and would lose the word boundaries the bonuses are
 * computed from. The two agree on what "Café" and "CAFÉ" are; they differ only on
 * the spaces, which this function keeps and the filter's fold normalises.
 */
const NFD_M = /\p{M}/gu;

function foldAscii(text: string): Folded | null {
  const n = text.length;
  for (let i = 0; i < n; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 32 || code > 126) return null;
  }
  const starts = new Array<number>(n);
  const ends = new Array<number>(n);
  const upper = new Array<boolean>(n);
  let folded = "";
  let chunkStart = 0;
  for (let i = 0; i < n; i += 1) {
    const code = text.charCodeAt(i);
    starts[i] = i;
    ends[i] = i + 1;
    if (code >= 65 && code <= 90) {
      upper[i] = true;
      if (i > chunkStart) folded += text.slice(chunkStart, i);
      folded += String.fromCharCode(code + 32);
      chunkStart = i + 1;
    } else {
      upper[i] = false;
    }
  }
  if (chunkStart === 0) folded = text;
  else if (chunkStart < n) folded += text.slice(chunkStart);
  return { text: folded, starts, ends, upper };
}

function foldWithMap(text: string): Folded {
  const ascii = foldAscii(text);
  if (ascii !== null) return ascii;
  let folded = "";
  const starts: number[] = [];
  const ends: number[] = [];
  const upper: boolean[] = [];
  let at = 0;
  for (const cluster of graphemes(text)) {
    const end = at + cluster.length;
    let piece = cluster.toLowerCase();
    try {
      piece = piece.normalize("NFD").replace(NFD_M, "");
    } catch {
      // An engine without normalisation keeps the accented text; it matches itself,
      // which is the same total answer foldSearchText gives there.
    }
    const isUpper = /^\p{Lu}/u.test(cluster);
    // One entry per UTF-16 code unit, not per folded character: every index below
    // indexes a string, and an astral character is two units there. Mapping both
    // halves to the same grapheme is what points an emoji highlight at the whole
    // cluster instead of half a surrogate pair.
    for (let unit = 0; unit < piece.length; unit += 1) {
      folded += piece[unit] ?? "";
      starts.push(at);
      ends.push(end);
      upper.push(isUpper);
    }
    at = end;
  }
  return { text: folded, starts, ends, upper };
}

/** Whether a folded position starts a word: a word character with a non-word
 * character before it. The caret module owns "what is a word", so the
 * word-start bonus and the word jump cannot drift. */
function isWordStart(text: string, index: number): boolean {
  const char = text[index];
  if (char === undefined || !isWordChar(char)) {
    return false;
  }
  const previous = text[index - 1];
  return previous === undefined || !isWordChar(previous);
}

/** What matching one character is worth, given the position matched before it. */
function charBonus(folded: Folded, index: number, previous: number): number {
  let bonus = 0;
  if (isWordStart(folded.text, index)) {
    bonus += 1;
  }
  if (folded.upper[index] === true && folded.upper[index - 1] !== true) {
    bonus += 0.4;
  }
  if (previous < 0) {
    return bonus;
  }
  if (index === previous + 1) {
    return bonus + 0.6;
  }
  // A skipped character is a character the reader did not type, so a gap costs a
  // little; capped at three so one long gap does not make a match unreachable.
  return bonus - 0.1 * Math.min(index - previous - 1, 3);
}

interface Alignment {
  readonly score: number;
  readonly positions: readonly number[];
}

/**
 * The best alignment of one token over the folded text, from `from` on.
 *
 * A dynamic program, not a greedy scan: the greedy answer for "sd" in "saddest" is
 * s@0 then d@3, while the alignment that scores best is s@0 then d@2 (the hump of
 * "SadDest" style capitalisation scores nothing here — it is the word-start bonus
 * that decides), and the difference between those two is the difference between a
 * palette that ranks the right command and one that does not. O(n * m) with a
 * backpointer per cell, which is what a label of a few dozen characters costs.
 */
const dpNone = Number.NEGATIVE_INFINITY;
let dpVals = new Float64Array(1024);
let dpBack = new Int32Array(1024);

function ensureDpCapacity(cells: number): void {
  if (cells <= dpVals.length) return;
  let size = dpVals.length;
  while (size < cells) size *= 2;
  dpVals = new Float64Array(size);
  dpBack = new Int32Array(size);
}

function alignToken(folded: Folded, token: string, from: number): Alignment | undefined {
  const text = folded.text;
  const n = text.length;
  const m = token.length;
  if (m === 0 || n === 0 || from >= n) {
    return undefined;
  }
  ensureDpCapacity(m * n);
  const vals = dpVals;
  const backArr = dpBack;
  const none = dpNone;

  vals.fill(none, 0, n);
  backArr.fill(-1, 0, n);
  const firstChar = token[0];
  for (let index = from; index < n; index += 1) {
    if (text[index] === firstChar) {
      vals[index] = charBonus(folded, index, -1);
    }
  }
  for (let position = 1; position < m; position += 1) {
    const prevBase = (position - 1) * n;
    const rowBase = position * n;
    vals.fill(none, rowBase, rowBase + n);
    backArr.fill(-1, rowBase, rowBase + n);
    let farBest = none;
    let farAt = -1;
    const targetChar = token[position];
    for (let index = 0; index < n; index += 1) {
      const entered = index - 4;
      if (entered >= 0) {
        const value = vals[prevBase + entered]!;
        if (value !== none && value > farBest) {
          farBest = value;
          farAt = entered;
        }
      }
      if (text[index] !== targetChar) {
        continue;
      }
      let best = none;
      let bestFrom = -1;
      if (index > 0) {
        const adjacent = vals[prevBase + index - 1]!;
        if (adjacent !== none) {
          best = adjacent;
          bestFrom = index - 1;
        }
      }
      for (let gap = 1; gap <= 3; gap += 1) {
        const source = index - 1 - gap;
        if (source < 0) continue;
        const value = vals[prevBase + source]! - 0.1 * gap;
        if (value > best) {
          best = value;
          bestFrom = source;
        }
      }
      if (farAt >= 0 && farBest - 0.3 > best) {
        best = farBest - 0.3;
        bestFrom = farAt;
      }
      if (bestFrom < 0) {
        continue;
      }
      vals[rowBase + index] = best + charBonus(folded, index, bestFrom);
      backArr[rowBase + index] = bestFrom;
    }
  }
  const lastBase = (m - 1) * n;
  let end = -1;
  let top = none;
  for (let index = 0; index < n; index += 1) {
    const value = vals[lastBase + index]!;
    if (value > top) {
      top = value;
      end = index;
    }
  }
  if (end < 0) {
    return undefined;
  }
  const positions = new Array<number>(m);
  let cursor = end;
  for (let position = m - 1; position >= 0; position -= 1) {
    positions[position] = cursor;
    if (position > 0) {
      const prev = backArr[position * n + cursor]!;
      if (prev < 0) {
        return undefined;
      }
      cursor = prev;
    }
  }
  const start = positions[0] ?? 0;
  let contiguous = true;
  for (let i = 1; i < positions.length; i += 1) {
    if (positions[i] !== positions[i - 1]! + 1) {
      contiguous = false;
      break;
    }
  }
  const coverage = (0.09 * m) / n;
  if (contiguous) {
    if (start === 0 && m === n) {
      return { score: 1, positions };
    }
    if (start === 0) {
      return { score: Math.min(0.99, 0.9 + coverage), positions };
    }
    if (isWordStart(text, start)) {
      return { score: Math.min(0.84, 0.75 + coverage), positions };
    }
    return { score: Math.min(0.69, 0.6 + coverage), positions };
  }
  const quality = Math.max(0, Math.min(1, top / (2 * m)));
  return { score: Math.min(0.59, 0.1 + 0.4 * quality + coverage), positions };
}

/** Every token of the query, in order, each starting after the one before. A query
 * typed in a different order than the label is not a match: "st usr" does not name
 * "User Settings", and pretending it does would put a command the reader cannot
 * explain at the top of the list. */
function alignTokens(
  folded: Folded,
  tokens: readonly string[],
): { readonly score: number; readonly positions: readonly number[] } | undefined {
  let from = 0;
  let total = 0;
  const positions: number[] = [];
  for (const token of tokens) {
    const match = alignToken(folded, token, from);
    if (match === undefined) {
      return undefined;
    }
    total += match.score;
    for (const position of match.positions) {
      positions.push(position);
    }
    const last = match.positions[match.positions.length - 1];
    from = last === undefined ? from : last + 1;
  }
  return { score: total / tokens.length, positions };
}

/** The original spans of a set of folded positions, merged when they touch so a
 * highlight is one rectangle per word rather than one per letter. */
function rangesOf(folded: Folded, positions: readonly number[], originalLength: number): TextSpan[] {
  const ranges: TextSpan[] = [];
  for (const position of positions) {
    const start = folded.starts[position];
    const end = folded.ends[position];
    if (start === undefined || end === undefined) {
      continue;
    }
    const last = ranges[ranges.length - 1];
    if (last !== undefined && start <= last.end) {
      if (end > last.end) {
        ranges[ranges.length - 1] = { start: last.start, end };
      }
      continue;
    }
    ranges.push({ start, end });
  }
  if (ranges.length === 0) {
    return originalLength === 0 ? [] : [{ start: 0, end: originalLength }];
  }
  return ranges;
}

/** The span of the whole text with the spaces at its ends left out, which is what
 * an exact match highlights: the words, not the padding around them. */
function collapsedSpan(folded: Folded, originalLength: number): TextSpan {
  let first = -1;
  let last = -1;
  for (let index = 0; index < folded.text.length; index += 1) {
    if (/\s/u.test(folded.text[index] ?? "")) {
      continue;
    }
    if (first < 0) {
      first = index;
    }
    last = index;
  }
  if (first < 0 || last < 0) {
    return { start: 0, end: originalLength };
  }
  return {
    start: folded.starts[first] ?? 0,
    end: folded.ends[last] ?? originalLength,
  };
}

/** The query's folded tokens, or an empty list for a query that is only space. */
function queryTokens(query: string): string[] {
  const folded = foldSearchText(query);
  return folded === "" ? [] : folded.split(" ");
}

/**
 * How well `text` matches `query`, and which parts of `text` matched.
 *
 * An empty query scores 1 with no ranges: every candidate matches equally, and a
 * highlight of nothing is what "the reader has typed nothing" should paint.
 */
function hasSubsequenceTokens(text: string, tokens: readonly string[]): boolean {
  let cursor = 0;
  const n = text.length;
  for (let t = 0; t < tokens.length; t += 1) {
    const token = tokens[t]!;
    for (let j = 0; j < token.length; j += 1) {
      const idx = text.indexOf(token[j]!, cursor);
      if (idx < 0 || idx >= n) return false;
      cursor = idx + 1;
    }
  }
  return true;
}

function collapseSpaces(text: string): string {
  const n = text.length;
  if (n > 0 && text.charCodeAt(0) > 32 && text.charCodeAt(n - 1) > 32 && !text.includes("  ")) {
    let asciiClean = true;
    for (let i = 0; i < n; i += 1) {
      const code = text.charCodeAt(i);
      if ((code < 32 || code > 126) || (code === 32 && text.charCodeAt(i + 1) === 32)) {
        asciiClean = false;
        break;
      }
    }
    if (asciiClean) return text;
  }
  return text.replace(/\s+/gu, " ").trim();
}

function fuzzyMatchTokens(text: string, tokens: readonly string[], collapsedQuery: string): FuzzyMatch {
  const folded = foldWithMap(text);
  if (folded.text.length === 0) {
    return { score: 0, ranges: [] };
  }
  // A query that is the text, spaces normalised, is the strongest answer there is
  // and needs no alignment: it also keeps "user settings" from scoring below a
  // shorter query that happens to hit a prefix.
  if (collapseSpaces(folded.text) === collapsedQuery) {
    return { score: 1, ranges: [collapsedSpan(folded, text.length)] };
  }
  if (!hasSubsequenceTokens(folded.text, tokens)) {
    return { score: 0, ranges: [] };
  }
  const aligned = alignTokens(folded, tokens);
  if (aligned === undefined) {
    return { score: 0, ranges: [] };
  }
  return { score: aligned.score, ranges: rangesOf(folded, aligned.positions, text.length) };
}

export function fuzzyMatch(text: string, query: string): FuzzyMatch {
  const tokens = queryTokens(query);
  if (tokens.length === 0) {
    return { score: 1, ranges: [] };
  }
  return fuzzyMatchTokens(text, tokens, tokens.join(" "));
}

/**
 * How well `text` matches `query`, from 0 to 1. The score's bands are described on
 * the module; a caller should compare scores rather than read one as a percentage.
 */
export function fuzzyScore(text: string, query: string): number {
  return fuzzyMatch(text, query).score;
}

/**
 * Where `query` occurs in `text` as one run, in the original text's offsets, or
 * undefined when it does not.
 *
 * Both sides fold first, so "áus" finds the "Aus" of "Australia" and the span
 * still addresses the text the element renders. This is the "contains" filter's
 * own comparison, which is why the two cannot disagree about what matched.
 */
export function containsSpan(text: string, query: string): TextSpan | undefined {
  const needle = foldSearchText(query);
  if (needle === "") {
    return undefined;
  }
  const folded = foldWithMap(text);
  // The filter's fold collapses runs of whitespace where this one keeps them, so
  // a needle whose own spaces were collapsed is compared against the kept text.
  const at = folded.text.indexOf(needle);
  if (at === -1) {
    return undefined;
  }
  const start = folded.starts[at];
  const end = folded.ends[at + needle.length - 1];
  return start === undefined || end === undefined ? undefined : { start, end };
}

/** A run of a text, marked when the query matched it. */
export interface TextMatchSegment {
  readonly text: string;
  readonly match: boolean;
}

/**
 * A text split at `ranges`, each piece marked when it lies inside one.
 *
 * The ranges address `text` itself, so the pieces joined back together are the
 * text unchanged however the match was folded.
 */
export function textMatchSegments(text: string, ranges: readonly TextSpan[]): readonly TextMatchSegment[] {
  if (ranges.length === 0) {
    return [{ text, match: false }];
  }
  const segments: TextMatchSegment[] = [];
  let at = 0;
  for (const { start, end } of ranges) {
    if (start > at) {
      segments.push({ text: text.slice(at, start), match: false });
    }
    if (end > start) {
      segments.push({ text: text.slice(Math.max(at, start), end), match: true });
    }
    at = Math.max(at, end);
  }
  if (at < text.length) {
    segments.push({ text: text.slice(at), match: false });
  }
  return segments;
}

/** A text split around the one run a "contains" query matched. */
export function containsSegments(text: string, query: string): readonly TextMatchSegment[] {
  const span = containsSpan(text, query);
  return textMatchSegments(text, span === undefined ? [] : [span]);
}

/** A text split at every run a fuzzy match found: the query's letters in order, neighbours joined. */
export function fuzzySegments(text: string, query: string): readonly TextMatchSegment[] {
  if (foldSearchText(query) === "") {
    return [{ text, match: false }];
  }
  const { score, ranges } = fuzzyMatch(text, query);
  return textMatchSegments(text, score > 0 ? ranges : []);
}

/**
 * The items a query leaves, best first, with the ranges to highlight.
 *
 * Ties keep their original order, because a palette whose first row depends on the
 * engine's sort is a palette whose Enter key does something different on every
 * machine. An empty query returns every item at score 1 in its own order: before
 * the reader types, the list is a list, not a ranking of nothing.
 */
export function rankFuzzy<T>(
  items: readonly T[],
  query: string,
  textOf: TextOf<T>,
  options: FuzzyRankOptions = {},
): FuzzyHit<T>[] {
  const tokens = queryTokens(query);
  const empty = tokens.length === 0;
  const collapsedQuery = empty ? "" : tokens.join(" ");
  const hits: (FuzzyHit<T> & { readonly order: number })[] = [];
  for (let order = 0; order < items.length; order += 1) {
    const item = items[order]!;
    if (empty) {
      hits.push({ item, score: 1, ranges: [], order });
      continue;
    }
    const piece = textOf(item);
    if (typeof piece === "string") {
      const match = fuzzyMatchTokens(piece, tokens, collapsedQuery);
      if (match.score > 0) {
        hits.push({ item, score: match.score, ranges: match.ranges, order });
      }
    } else {
      let best: FuzzyMatch = { score: 0, ranges: [] };
      for (let i = 0; i < piece.length; i += 1) {
        const match = fuzzyMatchTokens(piece[i]!, tokens, collapsedQuery);
        if (match.score > best.score) {
          best = match;
        }
      }
      if (best.score > 0) {
        hits.push({ item, score: best.score, ranges: best.ranges, order });
      }
    }
  }
  hits.sort((a, b) => b.score - a.score || a.order - b.order);
  const limit = options.limit;
  const kept =
    limit === undefined || !Number.isFinite(limit) ? hits : hits.slice(0, Math.max(0, Math.floor(limit)));
  return kept.map((hit) => ({ item: hit.item, score: hit.score, ranges: hit.ranges }));
}
