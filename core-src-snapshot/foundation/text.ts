// Text is a foundation module: the small formatting decisions every component
// makes — initials, truncation, byte counts, plurals — live here instead of in
// the avatar or the file list that first needed them.
//
// Intl does the language-specific work: plural rules and list separators differ
// per locale, and hand-written English rules are a bug in every other language.
// The few functions that cannot use Intl are total, so a missing or odd value
// renders something sensible rather than throwing inside a view.
//
// @stable — follows semver: components already ship on this module and a host
// may import it directly.

/**
 * The initials a name falls back to.
 *
 * The default keeps the avatar's rule: the first letter of the first word and
 * of the last word, so "Ada Lovelace" is "AL" and a single word keeps one
 * letter — a second letter from the same word reads like a typo rather than an
 * abbreviation. `max` widens that to middle words when a host has room, and
 * shortens it to one letter when it does not.
 */
export function initials(name: string, max = 2): string {
  const limit = Number.isFinite(max) ? Math.max(0, Math.floor(max)) : 2;
  if (limit === 0) {
    return "";
  }
  const words = name.trim().split(/\s+/u).filter((word) => word !== "");
  const first = words[0];
  if (first === undefined) {
    return "";
  }
  const letters = words.map((word) => Array.from(word)[0] ?? "");
  if (letters.length <= limit) {
    return letters.join("").toUpperCase();
  }
  if (limit === 1) {
    return (letters[0] ?? "").toUpperCase();
  }
  // More words than letters allowed: keep both ends, because the last word is
  // the family name, and spend what is left on the middle in reading order.
  const middle = letters.slice(1, -1).slice(0, limit - 2);
  return [letters[0], ...middle, letters[letters.length - 1]].join("").toUpperCase();
}

/**
 * Cuts text to `chars` characters, appending an ellipsis only when something
 * was actually cut. The count is in code points, not UTF-16 units, so an emoji
 * or an astral character is never split in half; `chars` counts the kept
 * characters, not the ellipsis.
 */
export function truncate(text: string, chars: number, ellipsis = "\u2026"): string {
  const limit = Number.isFinite(chars) ? Math.max(0, Math.floor(chars)) : 0;
  const points = Array.from(text);
  if (points.length <= limit) {
    return text;
  }
  return points.slice(0, limit).join("") + ellipsis;
}

/**
 * Human-readable byte count with binary units, matching what a file picker
 * shows: 512 -> "512 B", 1536 -> "1.5 KB", 2048 -> "2 KB".
 *
 * Binary (1024) rather than decimal (1000) because that is what a file manager
 * reports for the same file, and one decimal because whole kilobytes lose the
 * difference between a 1.2 MB and a 1.9 MB image. Non-positive and non-finite
 * sizes are "0 B" rather than "-512 B" or "NaN B".
 */
export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size <= 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB", "TB"] as const;
  let value = size;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  if (unit === 0) {
    return `${Math.round(value)} B`;
  }
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text} ${units[unit]}`;
}

/**
 * The singular or plural form of a noun for a count. Only exactly one is
 * singular: "0 items", "1 item", "2 items", and "-1 items" is the same
 * English rule the platform uses.
 *
 * The irregular plural is passed in rather than guessed: an English-only
 * "add s" rule would be wrong for "children", "people" and every other
 * language.
 */
export function pluralise(count: number, singular: string, plural?: string): string {
  if (count === 1) {
    return singular;
  }
  return plural ?? `${singular}s`;
}

/**
 * Joins items the way the locale writes a list: "a, b, and c" in English.
 *
 * Intl.ListFormat supplies the conjunction and the serial comma, which differ
 * per locale; hand-joining with ", " is the one thing that is wrong in most of
 * them. The style is Intl's ("long", "short" or "narrow"), and the locale is
 * explicit so a server-rendered page and a test agree on the text.
 *
 * An empty list is an empty string — a list of nothing has no separator to
 * insert, and returning ", " would be a phantom item.
 */
export function formatList(
  items: readonly string[],
  style: Intl.ListFormatStyle = "long",
  locale?: string | string[],
): string {
  const values = [...items];
  if (values.length === 0) {
    return "";
  }
  // A runtime without Intl.ListFormat (older embedded engines) still renders a
  // readable list instead of throwing on the first plural.
  if (typeof Intl.ListFormat !== "function") {
    return values.join(", ");
  }
  return new Intl.ListFormat(locale, { type: "conjunction", style }).format(values);
}

// ---------------------------------------------------------------------------
// Tokens: what a string is made of
// ---------------------------------------------------------------------------

// Building a segmenter is the expensive part and it holds no state, so one per
// granularity lasts the module's life. `null` records a runtime without
// `Intl.Segmenter`, so the fallback is not rediscovered on every call.
const segmenters = new Map<"grapheme" | "word", Intl.Segmenter | null>();

function segmenterFor(granularity: "grapheme" | "word"): Intl.Segmenter | null {
  const cached = segmenters.get(granularity);
  if (cached !== undefined) {
    return cached;
  }
  let made: Intl.Segmenter | null = null;
  if (typeof Intl.Segmenter === "function") {
    try {
      made = new Intl.Segmenter(undefined, { granularity });
    } catch {
      // A runtime that has the constructor but not this granularity is possible
      // in embedded engines; the fallback below is what it gets.
      made = null;
    }
  }
  segmenters.set(granularity, made);
  return made;
}

/**
 * The user-perceived characters of a string.
 *
 * A grapheme, not a code point: "é" written as e + combining accent, an emoji
 * with a skin-tone modifier, and a family emoji joined by zero-width joiners are
 * each one thing a person sees, and cutting between their parts renders a broken
 * half. The fallback for a runtime without `Intl.Segmenter` splits by code
 * point, which is still whole surrogate pairs — worse with combined marks, never
 * a broken character.
 */
export function graphemes(text: string): string[] {
  if (text === "") {
    return [];
  }
  const segmenter = segmenterFor("grapheme");
  if (segmenter === null) {
    return Array.from(text);
  }
  return Array.from(segmenter.segment(text), (part) => part.segment);
}

/**
 * The words in a string: letters, digits and the marks inside them, with the
 * punctuation and spaces between them dropped.
 *
 * `Intl.Segmenter` decides what a word is, which is why "don't" is one word in
 * English and a sentence in Thai is not a single word. The fallback keeps runs of
 * letters, digits and combining marks, which is close enough for counting and
 * never splits a surrogate pair.
 */
export function words(text: string): string[] {
  const segmenter = segmenterFor("word");
  if (segmenter === null) {
    return text.match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
  }
  const found: string[] = [];
  for (const part of segmenter.segment(text)) {
    if (part.isWordLike === true) {
      found.push(part.segment);
    }
  }
  return found;
}

/**
 * The paragraphs of a string: the runs between line breaks, with a blank line
 * kept as an empty paragraph.
 *
 * The blank line is kept rather than collapsed because it is information — a
 * textarea's height, a diff's context and a paste's structure all depend on it —
 * and a caller that does not want empty paragraphs can filter them. A single
 * trailing newline is a paragraph break with nothing after it, which is why
 * "a\n" is one paragraph and not two.
 */
export function paragraphs(text: string): string[] {
  if (text === "") {
    return [];
  }
  const lines = text.split(/\r\n|[\n\r\u2028\u2029]/u);
  if (lines.length > 1 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Casing
// ---------------------------------------------------------------------------

/** The short words a title leaves lowercase unless they start or end it. */
const SMALL_WORDS: ReadonlySet<string> = new Set([
  "a", "an", "and", "as", "at", "but", "by", "for", "in", "into", "nor", "of",
  "off", "on", "onto", "or", "over", "per", "the", "to", "up", "via", "vs", "with",
]);

export interface TitleCaseOptions {
  /** A BCP 47 tag; casing is locale-sensitive ("i" uppercases to "İ" in Turkish). */
  readonly locale?: string;
  /** What counts as a small word; replaces the built-in English list. */
  readonly smallWords?: readonly string[];
}

/**
 * A heading in title case: "The Quick Brown Fox Jumps over the Lazy Dog".
 *
 * The small-word rule is the whole difficulty of title case: articles,
 * conjunctions and short prepositions stay lowercase inside the title and are
 * capitalised at its ends, because English writes "A Tale of Two Cities" and not
 * "A Tale Of Two Cities". A word that already carries a capital is left exactly
 * as it is — "API", "iPhone" and "McDonald" are a stronger signal than any rule
 * about shouting, and lowercasing them breaks a name. Hyphenated compounds are
 * cased on both sides, which is where "State-of-the-Art" comes from.
 *
 * Whitespace runs collapse to one space: this is for labels and headings, where
 * the spacing is the layout's job. A caller that needs to keep it should case
 * word by word with `words` and rebuild.
 */
export function titleCase(text: string, options: TitleCaseOptions = {}): string {
  const locale = options.locale;
  const small =
    options.smallWords === undefined
      ? SMALL_WORDS
      : new Set(options.smallWords.map((word) => word.toLocaleLowerCase(locale)));
  const parts = text.trim().split(/\s+/u).filter((part) => part !== "");
  if (parts.length === 0) {
    return "";
  }
  return parts
    .map((word, index) =>
      word
        .split(/([-\u2013\u2014/])/u)
        .map((piece, pieceIndex) => {
          // The separators themselves come back from the split and are left alone.
          if (pieceIndex % 2 === 1) {
            return piece;
          }
          const opensTitle = index === 0 && pieceIndex === 0;
          const closesTitle = index === parts.length - 1;
          return caseWord(piece, opensTitle || closesTitle, small, locale);
        })
        .join(""),
    )
    .join(" ");
}

function caseWord(
  word: string,
  atEdge: boolean,
  small: ReadonlySet<string>,
  locale: string | undefined,
): string {
  if (word === "") {
    return word;
  }
  if (/\p{Lu}/u.test(word)) {
    return word;
  }
  const lower = word.toLocaleLowerCase(locale);
  if (!atEdge && small.has(lower)) {
    return lower;
  }
  const marks = graphemes(lower);
  const first = marks[0];
  return first === undefined ? "" : first.toLocaleUpperCase(locale) + marks.slice(1).join("");
}

// ---------------------------------------------------------------------------
// Width-aware text: truncation, wrapping and measurement
// ---------------------------------------------------------------------------

/** What fits in a width. */
export interface FittedText {
  readonly text: string;
  /** Whether any characters were dropped. */
  readonly truncated: boolean;
}

/** A width measurer: the rendered width of one string. Identical strings must
 * measure the same, which is what makes the caches below honest. */
export type MeasureText = (text: string) => number;

export interface TruncateToWidthOptions {
  /** What marks the cut; an ellipsis by default. */
  readonly ellipsis?: string;
  /**
   * Prefer a whole word before the ellipsis, dropping the partial last word.
   * Off by default: a browser's own `text-overflow` fills the line and cuts the
   * word through, and a label that keeps whole words can waste half its width on
   * one long word.
   */
  readonly wholeWords?: boolean;
}

/**
 * Cuts text so the result fits `maxWidth`, as measured by `measure`, and marks
 * the cut with an ellipsis.
 *
 * The decision that makes this more than a binary search: the ellipsis is part of
 * the width budget, so the cut happens earlier to leave room for it, and the cut
 * lands between graphemes so a character is never split. The last word is cut
 * through by default, as a browser's own `text-overflow` does — `wholeWords`
 * switches to dropping the partial word instead, which reads better on a heading
 * and can waste half the line on one long word. When the text is one long word
 * with no space to fall back to, it is always cut through, because dropping it
 * entirely would leave an empty element. And when even the ellipsis is wider than
 * the budget, the answer is empty text: an ellipsis alone is a promise the box
 * cannot keep.
 *
 * A measure function is injected rather than reading the DOM: text width depends
 * on a font the foundation does not know, and a test can measure in characters.
 */
export function truncateToWidth(
  text: string,
  maxWidth: number,
  measure: MeasureText,
  options: TruncateToWidthOptions = {},
): FittedText {
  if (text === "") {
    return { text: "", truncated: false };
  }
  // Before the width is validated, because an infinite width means "no limit" and
  // would otherwise take the same branch as a width of nothing.
  if (measure(text) <= maxWidth) {
    return { text, truncated: false };
  }
  if (!Number.isFinite(maxWidth) || maxWidth <= 0) {
    return { text: "", truncated: true };
  }
  const ellipsis = options.ellipsis ?? "\u2026";
  const marks = graphemes(text);
  // The longest prefix that still fits with the ellipsis after it. Binary search
  // because the measurer is the only cost here and it is monotone in length.
  let fits = 0;
  let low = 0;
  let high = marks.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (measure(marks.slice(0, middle).join("") + ellipsis) <= maxWidth) {
      fits = middle;
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  if (fits === 0) {
    // Nothing fits, not even the ellipsis: a box that narrow cannot show the mark
    // that says something was cut, and an ellipsis alone would promise a cut it
    // cannot describe.
    return { text: "", truncated: true };
  }
  let kept = marks.slice(0, fits).join("");
  const next = marks[fits];
  const insideWord =
    options.wholeWords === true &&
    next !== undefined &&
    !/\s/u.test(next) &&
    !/\s$/u.test(kept);
  if (insideWord) {
    const space = kept.search(/\s\S*$/u);
    if (space > 0) {
      // Dropping the partial word also drops the space before it, so the result
      // is "a whole phrase…" and not "a whole phrase …".
      kept = kept.slice(0, space);
    }
  }
  // A cut that lands just after a space would write "hello …"; the space is part
  // of what was dropped, not part of what was kept.
  return { text: kept.trimEnd() + ellipsis, truncated: true };
}

/**
 * Breaks text into lines no wider than `maxWidth`, greedy from the left.
 *
 * Greedy is deliberate: it is the rule a browser's own wrapping follows, so a
 * measurement that says "three lines" matches what the element will paint. A word
 * too long for a line by itself is broken between graphemes — an unbreakable URL
 * would otherwise overflow silently. A whitespace-only paragraph becomes one empty
 * line, keeping the vertical space the person typed.
 */
export function breakLines(
  text: string,
  maxWidth: number,
  measure: MeasureText,
): string[] {
  if (text === "") {
    return [];
  }
  // An infinite width is a width nothing exceeds; only NaN and a width of nothing
  // mean "break at every character", which is the only way a line can still be
  // produced without a loop.
  const width = Number.isNaN(maxWidth) || maxWidth <= 0 ? 0 : maxWidth;
  const lines: string[] = [];
  for (const paragraph of paragraphs(text)) {
    const runs = paragraph.split(/\s+/u).filter((run) => run !== "");
    if (runs.length === 0) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const run of runs) {
      const candidate = line === "" ? run : `${line} ${run}`;
      if (measure(candidate) <= width) {
        line = candidate;
        continue;
      }
      if (line !== "") {
        lines.push(line);
        line = "";
      }
      if (measure(run) <= width) {
        line = run;
        continue;
      }
      // One word wider than any line: break it between graphemes.
      let chunk = "";
      for (const mark of graphemes(run)) {
        if (chunk !== "" && measure(chunk + mark) > width) {
          lines.push(chunk);
          chunk = "";
        }
        chunk += mark;
      }
      line = chunk;
    }
    if (line !== "") {
      lines.push(line);
    }
  }
  return lines;
}

/** A measuring function that remembers what it has been asked. */
export interface TextMeasure {
  /** The width of `text` in `font`, from the cache when it is there. */
  width(font: string, text: string): number;
  /** How many widths are remembered. */
  readonly size: number;
  /** Forgets everything, for a font that loaded and changed every measurement. */
  clear(): void;
}

export interface TextMeasureOptions {
  /** How many widths to remember; 500 when absent. */
  readonly limit?: number;
}

/**
 * Wraps a measurer in a cache keyed by the font and the content.
 *
 * Measuring text is the expensive part of every truncation and every wrap, and a
 * list re-measures the same strings on every scroll frame. The font is part of the
 * key because the same string is a different width in a different font — a cache
 * keyed by content alone returns another column's width, which is the kind of bug
 * that only shows up after a font loads.
 *
 * Bounded and least-recently-used on read: an unbounded cache in a page that
 * renders user content is a memory leak that only appears in production. A hit
 * refreshes recency, so a string on screen stays cached while the endless scroll
 * passes through.
 */
export function createTextMeasure(
  measure: (text: string, font: string) => number,
  options: TextMeasureOptions = {},
): TextMeasure {
  const limit = options.limit === undefined || !Number.isFinite(options.limit)
    ? 500
    : Math.max(1, Math.floor(options.limit));
  const widths = new Map<string, number>();
  return {
    width(font: string, text: string): number {
      const key = `${font}\u0000${text}`;
      const cached = widths.get(key);
      if (cached !== undefined) {
        widths.delete(key);
        widths.set(key, cached);
        return cached;
      }
      const width = measure(text, font);
      widths.set(key, width);
      if (widths.size > limit) {
        const oldest = widths.keys().next().value;
        if (oldest !== undefined) {
          widths.delete(oldest);
        }
      }
      return width;
    },
    get size(): number {
      return widths.size;
    },
    clear(): void {
      widths.clear();
    },
  };
}// ---------------------------------------------------------------------------
// The four text capabilities the reference kit keeps under foundation/text
// ---------------------------------------------------------------------------
//
// They live in sibling modules, one per subject, because each is a different
// question — where a caret may go, how well a label matches a query, what a field
// remembered, what an element is called — and folding them into this file would make
// one import pull in the scoring loop for a host that only wanted to initialise an
// avatar. They are re-exported here so a host has one import path, and every one of
// them is @experimental in its own module: the shape may change in a minor release,
// which is why this file's own surface — the part a component already ships on —
// stays @stable and does not claim them.
export {
  deleteWordSpan,
  isWordChar,
  lineColumnAt,
  lineSpanAt,
  lineStarts,
  moveCaretByWord,
  offsetAtLineColumn,
  replaceableSpan,
  selectAllSpan,
  snapToGrapheme,
  wordSpanAt,
} from "./text-caret";
export type {
  CaretDirection,
  CompositionState,
  LineColumn,
  WordMoveOptions,
  WordSpanOptions,
} from "./text-caret";
export { fuzzyMatch, fuzzyScore, rankFuzzy } from "./text-fuzzy";
export type { FuzzyHit, FuzzyMatch, FuzzyRankOptions } from "./text-fuzzy";
export { createInputHistory } from "./text-history";
export type { HistoryStep, InputHistory, InputHistoryOptions } from "./text-history";
export { accessibleNameOf } from "./text-name";
export type { DescribedElement, NameScope } from "./text-name";

