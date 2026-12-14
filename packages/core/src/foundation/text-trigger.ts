// Where a trigger menu's match begins and ends, as arithmetic over plain text.
//
// One question is asked over and over while someone types: given the text
// before the caret, is a trigger like "@" or "/" active, and what is the query
// after it? The answer scans back from the caret so the nearest trigger wins,
// and stops at the first character no query may contain, which bounds the work
// per keystroke.
//
// A match a person dismissed is remembered as a range, and every edit moves
// that range: an edit before it shifts it, an edit inside it grows or shrinks
// it, and an edit that touches the trigger itself forgets it, because the
// trigger was deleted or retyped.
//
// Internal module: not a public subpath.

/** A range of text offsets, start inclusive and end exclusive. */
export interface TextOffsetRange {
  readonly start: number;
  readonly end: number;
}

/** What matching needs to know about one trigger. */
export interface TriggerRule {
  readonly char: string;
  readonly boundary?: "any" | "word" | "start" | undefined;
  /** How many spaces the query may contain before the trigger stops matching. */
  readonly spaces?: number | undefined;
  readonly maxLength?: number | undefined;
  readonly pattern?: RegExp | undefined;
}

/** One argument a command asks for, as the hints read it. */
export interface TriggerHintArgument {
  readonly name: string;
  readonly hint?: string | undefined;
}

/** A trigger and the text after it, up to the caret. */
export interface TriggerTextMatch<Rule extends TriggerRule = TriggerRule> {
  /** The trigger's position in the host's list. */
  readonly rule: number;
  readonly trigger: Rule;
  /** Where the trigger's character sits. */
  readonly start: number;
  /** Where the query ends, which is the caret. */
  readonly end: number;
  /** The text between the trigger and the caret. */
  readonly query: string;
}

/** A match someone dismissed, which later edits move along. */
export interface DismissedMatch {
  readonly char: string;
  readonly start: number;
  readonly end: number;
}

const DEFAULT_PATTERN = /[\p{L}\p{N}\p{M}_\-.]/u;
const DEFAULT_MAX_LENGTH = 50;

// Full-width forms an input method commits, like a Japanese keyboard's ＠. Each
// is one UTF-16 unit, like its ASCII form, so offsets do not move.
const FULL_WIDTH: Record<string, string> = {
  "＠": "@",
  "＃": "#",
  "／": "/",
  "＋": "+",
  "：": ":",
  "［": "[",
};
const FULL_WIDTH_PATTERN = /[＠＃／＋：［]/g;

/** The text with full-width trigger characters read as their ASCII forms. */
export function normalizeTriggerText(text: string): string {
  return text.replace(FULL_WIDTH_PATTERN, (char) => FULL_WIDTH[char] ?? char);
}

// Characters after which a "word" trigger may start: the brackets and quotes
// that open a phrase.
const OPENERS = /* @__PURE__ */ new Set(["(", "[", "{", '"', "'"]);

// A copy without the global or sticky flag, so testing one character never
// depends on the last test's position.
const stateless = /* @__PURE__ */ new WeakMap<RegExp, RegExp>();
function characterPattern(pattern: RegExp): RegExp {
  if (!pattern.global && !pattern.sticky) {
    return pattern;
  }
  let copy = stateless.get(pattern);
  if (copy === undefined) {
    copy = new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, ""));
    stateless.set(pattern, copy);
  }
  return copy;
}

/**
 * Whether the text after a trigger is a query it still accepts: short enough,
 * no line break, no leading space, every character in the trigger's pattern,
 * and no more spaces than it allows.
 */
export function isValidTriggerQuery(query: string, trigger: TriggerRule): boolean {
  if (query.length > (trigger.maxLength ?? DEFAULT_MAX_LENGTH)) {
    return false;
  }
  // A trigger followed by whitespace is just text, like "@ home".
  if (/^\s/u.test(query) || query.includes("\n")) {
    return false;
  }
  const pattern = characterPattern(trigger.pattern ?? DEFAULT_PATTERN);
  const allowed = trigger.spaces ?? 0;
  let spaces = 0;
  let previous = "";
  for (const char of query) {
    if (char === " ") {
      // Two spaces in a row end a phrase.
      if (previous === " ") {
        return false;
      }
      spaces += 1;
      if (spaces > allowed) {
        return false;
      }
    } else if (!pattern.test(char)) {
      return false;
    }
    previous = char;
  }
  return true;
}

/**
 * Whether a trigger at `index` of `text`, which itself starts at `offset` in
 * the field, sits where its boundary allows.
 */
export function isAtTriggerBoundary(
  text: string,
  index: number,
  offset: number,
  boundary: TriggerRule["boundary"],
): boolean {
  const absolute = offset + index;
  if (boundary === "any" || absolute === 0) {
    return true;
  }
  if (boundary === "start") {
    return false;
  }
  // The character before is outside the text the caller read, so it is unknown.
  if (index === 0) {
    return false;
  }
  const before = text[index - 1] ?? "";
  return /\s/u.test(before) || OPENERS.has(before);
}

/**
 * How many characters before the caret a match may need: the longest query and
 * trigger, plus one for the character a boundary looks at.
 */
export function triggerLookBehind(triggers: readonly TriggerRule[]): number {
  let longest = 0;
  for (const trigger of triggers) {
    longest = Math.max(longest, (trigger.maxLength ?? DEFAULT_MAX_LENGTH) + trigger.char.length);
  }
  return longest + 1;
}

/**
 * The match that ends at the caret, if any. `text` is what comes before the
 * caret and `offset` where that text starts in the field. The scan runs back
 * from the caret, so the nearest trigger wins.
 */
export function findTriggerMatch<Rule extends TriggerRule>(
  text: string,
  offset: number,
  triggers: readonly Rule[],
): TriggerTextMatch<Rule> | undefined {
  if (triggers.length === 0) {
    return undefined;
  }
  const source = normalizeTriggerText(text);
  const caret = source.length;
  const limit = triggerLookBehind(triggers);
  for (let index = caret - 1; index >= 0 && caret - index <= limit; index -= 1) {
    for (let rule = 0; rule < triggers.length; rule += 1) {
      const trigger = triggers[rule]!;
      if (trigger.char === "" || !source.startsWith(trigger.char, index)) {
        continue;
      }
      const query = text.slice(index + trigger.char.length);
      if (
        isValidTriggerQuery(normalizeTriggerText(query), trigger) &&
        isAtTriggerBoundary(source, index, offset, trigger.boundary ?? "word")
      ) {
        return { rule, trigger, start: offset + index, end: offset + caret, query };
      }
    }
    const char = source[index] ?? "";
    const continues = triggers.some(
      (trigger) =>
        trigger.char.includes(char) ||
        (char === " " && (trigger.spaces ?? 0) > 0) ||
        characterPattern(trigger.pattern ?? DEFAULT_PATTERN).test(char),
    );
    if (!continues) {
      break;
    }
  }
  return undefined;
}

/**
 * Moves a dismissed match along with an edit that replaced `range` with
 * `inserted` characters. An edit that touches the trigger itself forgets the
 * match, which is how deleting or retyping the trigger opens it again.
 */
export function mapDismissedMatch(
  dismissed: DismissedMatch,
  range: TextOffsetRange,
  inserted: number,
): DismissedMatch | undefined {
  const delta = inserted - (range.end - range.start);
  const triggerEnd = dismissed.start + dismissed.char.length;
  if (range.end <= dismissed.start) {
    return { ...dismissed, start: dismissed.start + delta, end: dismissed.end + delta };
  }
  if (range.start < triggerEnd) {
    return undefined;
  }
  if (range.start <= dismissed.end) {
    return { ...dismissed, end: Math.max(triggerEnd, dismissed.end + delta) };
  }
  return dismissed;
}

/** Where two texts differ: the range of `before` that was replaced, and what replaced it. */
export function diffText(before: string, after: string): { readonly range: TextOffsetRange; readonly inserted: string } {
  let start = 0;
  const shortest = Math.min(before.length, after.length);
  while (start < shortest && before[start] === after[start]) {
    start += 1;
  }
  let end = 0;
  while (end < shortest - start && before[before.length - 1 - end] === after[after.length - 1 - end]) {
    end += 1;
  }
  return {
    range: { start, end: before.length - end },
    inserted: after.slice(start, after.length - end),
  };
}

/**
 * The hints for the arguments still to type, like `"<model> <effort>"`. The one
 * being typed drops out of the list once its text has started.
 */
export function triggerArgumentHints(
  list: readonly TriggerHintArgument[] | undefined,
  index: number,
  started: boolean,
): string {
  if (list === undefined) {
    return "";
  }
  return list
    .slice(started ? index + 1 : index)
    .map((argument) => argument.hint ?? `<${argument.name}>`)
    .join(" ");
}
