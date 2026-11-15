// Text is a foundation module: the small formatting decisions every component
// makes — initials, truncation, byte counts, plurals — live here instead of in
// the avatar or the file list that first needed them.
//
// Intl does the language-specific work: plural rules and list separators differ
// per locale, and hand-written English rules are a bug in every other language.
// The few functions that cannot use Intl are total, so a missing or odd value
// renders something sensible rather than throwing inside a view.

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
