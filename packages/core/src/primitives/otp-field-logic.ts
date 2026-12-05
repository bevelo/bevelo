// The pure side of a one-time code held in one text field: which characters
// a code takes, what pasted or composed text becomes, where the selection
// sits so the slot under the caret is the one typing replaces, and what each
// slot draws. Positions count UTF-16 units, as an input's selection does;
// every character a code takes is one unit.
//
// Internal module: not a public subpath.

import type { OtpType } from "./otp-input-logic";

/** A selection in the field: the characters from `start` up to `end`. */
export type OtpRange = { readonly start: number; readonly end: number };

/** What one slot draws. */
export type OtpSlotData = {
  /** The slot's character, or null while it's empty. */
  readonly char: string | null;
  /** Whether typing goes here: the selected character, or the empty slot after the code. */
  readonly active: boolean;
  /** Whether the slot draws a caret: active and empty. The field's own caret is hidden. */
  readonly hasFakeCaret: boolean;
};

/** How far the field reaches past the last slot to push a password manager's badge aside. */
export const OTP_BADGE_SPACE = 40;

const ACCEPTS: Record<OtpType, RegExp> = {
  numeric: /^[0-9]$/u,
  alphanumeric: /^[0-9A-Za-z]$/u,
};

/** Whether every character of `text` belongs to the code's alphabet. */
export function fitsOtp(text: string, type: OtpType): boolean {
  const accepts = ACCEPTS[type];
  for (const character of text) {
    if (!accepts.test(character)) {
      return false;
    }
  }
  return true;
}

/** A value from outside the field, cut down to the characters and length the code takes. */
export function cleanOtp(value: string, type: OtpType, length: number): string {
  const accepts = ACCEPTS[type];
  let out = "";
  for (const character of value) {
    if (out.length >= length) {
      break;
    }
    if (accepts.test(character)) {
      out += character;
    }
  }
  return out;
}

const SPACING = /[\s \-‐-―]/gu;
const DIGIT = /\p{Nd}/u;

// A decimal digit from any script reads as its offset from the zero that
// starts its run: every script's digits are ten code points in order.
function asciiDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (digit) => {
    const point = digit.codePointAt(0) ?? 0;
    let zero = point;
    while (zero > 0 && DIGIT.test(String.fromCodePoint(zero - 1))) {
      zero -= 1;
    }
    return String((point - zero) % 10);
  });
}

/**
 * What inserted text becomes: full-width forms and other scripts' digits turn
 * plain, and the spaces and dashes codes are often written with go. Null when
 * anything left doesn't belong, so "Your code is 123456" is refused rather
 * than half used.
 */
export function insertedOtp(text: string, type: OtpType): string | null {
  const code = text.normalize("NFKC").replace(SPACING, "");
  if (code === "") {
    return null;
  }
  if (fitsOtp(code, type)) {
    return code;
  }
  const plain = asciiDigits(code);
  return fitsOtp(plain, type) ? plain : null;
}

/** The value after `text` replaces the selection. A whole code replaces everything. */
export function insertOtp(value: string, range: OtpRange, text: string, length: number): string {
  if (text.length >= length) {
    return text.slice(0, length);
  }
  return (value.slice(0, range.start) + text + value.slice(range.end)).slice(0, length);
}

/** Where focus puts the selection: after the code, or on its last character when it's full. */
export function focusRange(filled: number, length: number): OtpRange {
  return filled >= length ? { start: length - 1, end: length } : { start: filled, end: filled };
}

/** The selection a press on a slot makes: its character, or the end when it's empty. */
export function pressRange(index: number, filled: number, length: number): OtpRange {
  return index < filled ? { start: index, end: index + 1 } : focusRange(filled, length);
}

/**
 * Where a collapsed caret goes so the character under it is selected and
 * typing replaces it. `previous` is the selection before the caret moved,
 * which tells a step back from a step forward. Null leaves the caret: a caret
 * after the last character of a code that isn't full is where the next one goes.
 */
export function caretRange(
  caret: OtpRange,
  previous: OtpRange,
  filled: number,
  length: number,
): (OtpRange & { readonly direction: "forward" | "backward" }) | null {
  const at = caret.start;
  if (caret.start !== caret.end || filled === 0 || (at === filled && filled < length)) {
    return null;
  }
  if (at >= length) {
    return { start: length - 1, end: length, direction: "backward" };
  }
  const back = at < previous.end;
  // From a selected character the caret lands at that character's start,
  // which means one back; from the insertion point it lands on the last one.
  const fromCaret = previous.start === previous.end && previous.start < length;
  const index = back && !fromCaret ? Math.max(0, at - 1) : at;
  return { start: index, end: index + 1, direction: back ? "backward" : "forward" };
}

/**
 * Where an arrow, Home or End moves the selection, one slot at a time. Right
 * to left the arrows swap. Null for any other key.
 */
export function keyRange(key: string, range: OtpRange, filled: number, length: number, rtl: boolean): OtpRange | null {
  const end = focusRange(filled, length);
  const back = rtl ? "ArrowRight" : "ArrowLeft";
  const ahead = rtl ? "ArrowLeft" : "ArrowRight";
  if (key === "Home") {
    return filled > 0 ? { start: 0, end: 1 } : end;
  }
  if (key === "End") {
    return end;
  }
  if (key === back) {
    const single = range.end - range.start <= 1;
    const index = Math.max(0, range.start - (single ? 1 : 0));
    return filled > 0 ? { start: index, end: index + 1 } : end;
  }
  if (key === ahead) {
    const index = range.start === range.end ? range.start : range.start + 1;
    return index < filled ? { start: index, end: index + 1 } : end;
  }
  return null;
}

/** The slots drawn from the value, and from the selection while the field has focus. */
export function otpSlots(value: string, length: number, range: OtpRange | null): OtpSlotData[] {
  const slots: OtpSlotData[] = [];
  for (let index = 0; index < length; index += 1) {
    const char = value[index] ?? null;
    const active =
      range !== null &&
      (range.start === range.end ? index === range.start : index >= range.start && index < range.end);
    slots.push({ char, active, hasFakeCaret: active && char === null });
  }
  return slots;
}

/**
 * The field's `pattern` attribute, so a partial code fails validation even
 * when nobody typed it. While the browser already reports the code too short,
 * the pattern drops the length: browsers report a format mismatch first, and
 * "too short" is the message that helps.
 */
export function otpPattern(type: OtpType, length: number, tooShort: boolean): string {
  const count = tooShort ? "*" : `{${length}}`;
  return (type === "numeric" ? "[0-9]" : "[0-9A-Za-z]") + count;
}
