// The pure logic of the `mention-menu` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import type { Child, Description } from "../description";

// A mention menu: a text field where typing "@" or "/" at a word boundary opens
// a suggestion list anchored to the caret.
//
// Decisions worth naming:
//
// - The match is derived from the field, never remembered as the truth. Every
//   input, caret move and focus re-reads the text before the caret, so the menu
//   cannot stay open over a word that is no longer there: a space or the caret
//   leaving the word closes it because the derivation finds nothing, not because
//   some listener remembered to close.
// - The panel is anchored to a zero-size marker kept at the caret's viewport
//   position, and positioned by the engine against it. A textarea has no caret
//   element, so the alternatives were duplicating the engine's flip and clamp
//   maths or inventing a second positioning policy; a mirror (an off-screen copy
//   of the field's text, measured) is how the caret's box is found at all.
// - Focus never leaves the field: the highlighted suggestion is published with
//   aria-activedescendant, and a press on the panel is prevented from moving
//   focus, so the click that follows cannot be preceded by a blur that closes it.
// - A controlled text prop is applied when it changes, not after every keystroke.
//   input and textarea snap a rejected value back inside the input event; a
//   caret-anchored menu cannot pay that, because rewriting the field from a stale
//   prop moves the caret to the end, which both re-anchors the menu and loses the
//   user's place. A host that rejects a change sets the prop back and the field
//   follows on that commit.
// - Escape dismisses this occurrence, tracked by the trigger's own offset and
//   shifted by later edits, so typing on after Escape does not reopen it while
//   deleting the trigger does.
// - Group headings, the rule between two groups and the empty line are this
//   component's own parts, painted under the reference's data-slot names. The
//   reference's separator is host markup with no data equivalent, so the rule
//   marks the boundary between two groups - which is where its own example puts
//   one. No enter/exit animation is rendered: the panel is absent while closed,
//   so data-starting-style/data-ending-style have nothing to describe.
// - Measurement is one path only. Chromium's live value ranges would measure the
//   caret without a mirror, but a fast path only one engine runs is code no test
//   in this repository can execute; the mirror is what every environment gets.
//
// @stable — follows semver.


/** One suggestion. */
export interface MentionItem {
  /** Identity, and what onSelect reports the item by. Unique within the list. */
  readonly id: string;
  /** Visible text, and what the default insertion writes after the trigger. */
  readonly label: string;
  /** Secondary text shown after the label, like the handle a mention inserts. */
  readonly description?: string;
  /** Content rendered before the label and hidden from assistive technology. */
  readonly icon?: Child;
  /** More words the default filter matches, like ["team"] for "Pro plan". */
  readonly keywords?: readonly string[];
  /** A disabled row is visible and announced but cannot be chosen. */
  readonly disabled?: boolean;
  /** Consecutive rows with the same group are one announced group under one
   * heading, and two groups are separated by a rule. */
  readonly group?: string;
}

/** The span of text a match covers, in the field's text. */
export interface MentionRange {
  readonly start: number;
  readonly end: number;
}

/** A trigger and the text between it and the caret. */
export interface MentionMatch extends MentionRange {
  /** The trigger's own text, like "@". */
  readonly trigger: string;
  /** What was typed between the trigger and the caret. */
  readonly query: string;
}

/** A text with the match replaced, the range it replaced and where the caret
 * belongs afterwards. */
export interface MentionEdit {
  /** The field's text after the insertion. */
  readonly text: string;
  /** The range of the text before the insertion that was replaced. */
  readonly range: MentionRange;
  /** Where the caret sits in the text after the insertion. */
  readonly caret: number;
}

/** What onSelect receives. */
export interface MentionSelection {
  readonly item: MentionItem;
  /** The field's text after the insertion. */
  readonly text: string;
  /** The range of the text before the insertion that was replaced. */
  readonly range: MentionRange;
  /** Where the caret belongs in the text. A controlled host needs it to put the
   * caret after the insertion instead of at the end of the field. */
  readonly caret: number;
}

/** Decides whether an item matches the typed query. */
export type MentionFilter = (item: MentionItem, query: string) => boolean;

/** The controls a mention menu can put its field around. */
export const MENTION_FIELDS = ["textarea", "input"] as const;

export type MentionField = (typeof MENTION_FIELDS)[number];

/** Characters a word trigger may follow: a phrase that opens, so a mention typed
 * inside a quote or a bracket still starts one. */
const OPENERS = "([{\"'";

/** How far below the caret's line the panel starts, in pixels. */
const CARET_OFFSET = 4;

const CARET_MARKER = "\u200b";

/** The field properties the mirror has to reproduce to lay text out the same
 * way. Layout-affecting ones only: a copy that reproduced paint would still
 * measure the same boxes. */
const MIRROR_STYLES = [
  "direction",
  "box-sizing",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "font-style",
  "font-variant",
  "font-weight",
  "font-stretch",
  "font-size",
  "line-height",
  "font-family",
  "font-feature-settings",
  "text-align",
  "text-transform",
  "text-indent",
  "letter-spacing",
  "word-spacing",
  "tab-size",
  "word-break",
  "overflow-wrap",
] as const;

/**
 * The trigger match that ends at the caret, if there is one.
 *
 * A trigger only matches at the start of a word: typed mid-word ("hi@there") it
 * is text, and a space or a newline before the caret ends the match with no
 * query. Scanning back stops at the first character a query cannot contain, so
 * the work is bounded by the word under the caret.
 */
export function findMentionMatch(
  text: string,
  caret: number,
  trigger: string,
): MentionMatch | null {
  // A trigger that is whitespace cannot be told apart from the text around it.
  if (trigger === "" || /\s/u.test(trigger)) {
    return null;
  }
  const end = Math.min(Math.max(caret, 0), text.length);
  // The word the caret is in: a query never crosses whitespace, so the match has
  // to start inside it.
  let wordStart = end;
  while (wordStart > 0 && !/\s/u.test(text[wordStart - 1] ?? "")) {
    wordStart -= 1;
  }
  // From the caret backwards, so the nearest trigger wins: "@a@b" with the caret
  // at the end is the second mention, not a query that contains the trigger.
  for (let start = end - trigger.length; start >= wordStart; start -= 1) {
    if (!text.startsWith(trigger, start)) {
      continue;
    }
    // A trigger is at a word boundary: the text begins, whitespace precedes it,
    // or an opening bracket or quote does.
    if (start > 0) {
      const before = text[start - 1] ?? "";
      if (!/\s/u.test(before) && !OPENERS.includes(before)) {
        continue;
      }
    }
    return { trigger, start, end, query: text.slice(start + trigger.length, end) };
  }
  return null;
}

/**
 * Replaces a match with an insertion, as the numbers onSelect reports.
 *
 * "range" is the replaced range in the text before the insertion and "caret" is
 * where the caret belongs in the returned text, so a controlled host can write
 * both back without recomputing them.
 */
export function replaceMention(
  text: string,
  match: MentionMatch,
  insertion: string,
): MentionEdit {
  const start = Math.min(Math.max(match.start, 0), text.length);
  const end = Math.min(Math.max(match.end, start), text.length);
  return {
    text: text.slice(0, start) + insertion + text.slice(end),
    range: { start, end },
    caret: start + insertion.length,
  };
}

/** The default replacement: the trigger, the label and a space, so the user can
 * keep typing the sentence around the mention. */
export function defaultMentionInsert(item: MentionItem, match: MentionMatch): string {
  return match.trigger + item.label + " ";
}

/** The default filter: a case-insensitive substring of the label or any keyword.
 * An empty query matches everything, which is what a menu with nothing typed
 * after the trigger shows. */
export function defaultMentionFilter(item: MentionItem, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === "") {
    return true;
  }
  return [item.label, ...(item.keywords ?? [])].some((text) =>
    text.toLowerCase().includes(needle),
  );
}

/** One visible suggestion and its position in the host's array. The position is
 * what keeps an option's DOM id stable while a query filters the rows. */
interface MentionEntry {
  readonly item: MentionItem;
  readonly index: number;
}

/** The box of the caret at an offset, in viewport coordinates. */
interface CaretBox {
  readonly x: number;
  readonly y: number;
  readonly height: number;
}

/**
 * The range an edit replaced, from the text before and after it.
 *
 * The common prefix and suffix are the edit's frame; what is left between them
 * is the range that was replaced. It is how a dismissed match is moved along
 * without the component watching for edits it did not cause.
 */
function editRange(before: string, after: string): MentionRange {
  const shortest = Math.min(before.length, after.length);
  let start = 0;
  while (start < shortest && before[start] === after[start]) {
    start += 1;
  }
  let end = 0;
  while (
    end < shortest - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end += 1;
  }
  return { start, end: before.length - end };
}

/**
 * Where a dismissed trigger starts after an edit, or null when the edit touched
 * the trigger itself.
 *
 * An edit before the trigger shifts it, an edit after it leaves it, and an edit
 * that reaches into its characters clears it: the trigger was deleted, split or
 * retyped, so the dismissal no longer describes anything.
 */
function shiftDismissal(
  start: number | null,
  before: string,
  after: string,
  triggerLength: number,
): number | null {
  if (start === null) {
    return null;
  }
  const range = editRange(before, after);
  const delta = after.length - before.length;
  if (range.end <= start) {
    return start + delta;
  }
  if (range.start >= start + triggerLength) {
    return start;
  }
  return null;
}

/**
 * Copies the field's text layout into a hidden element and measures where the
 * caret at the offset lands.
 *
 * jsdom has no layout, so every number is 0 there; the point is that the same
 * code runs in a test and in a browser and cannot throw.
 */
function mirrorCaret(
  field: HTMLInputElement | HTMLTextAreaElement,
  offset: number,
): { x: number; y: number; height: number } | null {
  const doc = field.ownerDocument;
  const view = doc.defaultView;
  const body = doc.body;
  if (view === null || body === null) {
    return null;
  }
  let style: CSSStyleDeclaration;
  try {
    style = view.getComputedStyle(field);
  } catch {
    return null;
  }
  const mirror = doc.createElement("div");
  const target = mirror.style;
  for (const property of MIRROR_STYLES) {
    const value = style.getPropertyValue(property);
    if (value !== "") {
      target.setProperty(property, value);
    }
  }
  target.setProperty("position", "absolute");
  target.setProperty("visibility", "hidden");
  target.setProperty("top", "0");
  target.setProperty("left", "-9999px");
  target.setProperty("overflow", "hidden");
  // The border widths are copied, so a content-box width plus them is the text
  // column the field has; the field's scrollbar narrows its client box, which is
  // why the width comes from clientWidth rather than offsetWidth.
  target.setProperty("box-sizing", "content-box");
  target.setProperty("border-style", "solid");
  target.setProperty("white-space", field.localName === "textarea" ? "pre-wrap" : "pre");
  const paddingLeft = Number.parseFloat(style.getPropertyValue("padding-left"));
  const paddingRight = Number.parseFloat(style.getPropertyValue("padding-right"));
  const width =
    field.clientWidth -
    (Number.isFinite(paddingLeft) ? paddingLeft : 0) -
    (Number.isFinite(paddingRight) ? paddingRight : 0);
  target.setProperty("width", Math.max(width, 0) + "px");
  const marker = doc.createElement("span");
  marker.textContent = CARET_MARKER;
  const value = field.value;
  mirror.append(value.slice(0, offset), marker, value.slice(offset));
  body.append(mirror);
  const measured = { x: marker.offsetLeft, y: marker.offsetTop, height: marker.offsetHeight };
  mirror.remove();
  return measured;
}

/** The caret's box in viewport coordinates, or null when the field cannot be
 * measured. */
function caretBoxAt(
  field: HTMLInputElement | HTMLTextAreaElement,
  offset: number,
): CaretBox | null {
  if (!field.isConnected) {
    return null;
  }
  const point = mirrorCaret(field, offset);
  if (point === null) {
    return null;
  }
  const box = field.getBoundingClientRect();
  return {
    x: box.left + point.x - field.scrollLeft,
    y: box.top + point.y - field.scrollTop,
    height: point.height,
  };
}

type MentionStates = "closed" | "open";

interface MentionEvents {
  open: undefined;
  close: undefined;
}

