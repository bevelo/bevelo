// The pure logic of the `otp-input` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A one-time-code input: N single-character fields that behave as one control.
//
// The interesting part is not the boxes, it is the focus contract. Typing has to
// advance, Backspace has to walk back through empty cells, a pasted code has to
// distribute across the boxes, and exactly one box is in the tab order at a
// time. The cells are therefore one signal (the code) plus one signal (where the
// roving tab stop is), and the view derives every attribute from those two.
//
// engines/roving.ts is not used here on purpose: it writes tabindex directly to
// the DOM, while the tab stop of an OTP is a function of the value and has to
// follow re-renders. Rendering tabindex from state, as calendar.ts does, keeps
// the two from fighting.
//
// Ids: the cells are addressed by their position (data-index) and named by their
// aria-label, so the component needs no id to work — none is generated. A host
// that labels the group with `aria-labelledby` may pass `id` and get one stable
// per-cell id per box. A host whose server-rendered cells must hydrate against
// the same ids should pass `id` for a stable id in server-rendered output. Two
// instances rendering the same id is a host error — ids must be unique in a
// document.
//
// @stable — follows semver.


export const OTP_TYPES = ["numeric", "alphanumeric"] as const;

export type OtpType = (typeof OTP_TYPES)[number];

/** The longest code this input will render; longer props are clamped. */
const MAX_LENGTH = 32;

const NUMERIC = /^[0-9]$/;
const ALPHANUMERIC = /^[0-9a-zA-Z]$/;

/** Turns a string or a list of characters into exactly length cells. */
export function toCells(value: string | readonly string[] | undefined, length: number): string[] {
  if (Array.isArray(value)) {
    // Positional, not joined: ["", "1"] and "1" are different codes.
    const list = value as readonly string[];
    return Array.from({ length }, (_, index) => list[index] ?? "");
  }
  const source = value ?? "";
  return Array.from({ length }, (_, index) => source[index] ?? "");
}

/** Keeps the characters this input accepts, in order. */
export function sanitizeOtp(text: string, type: OtpType): string {
  const pattern = type === "numeric" ? NUMERIC : ALPHANUMERIC;
  let out = "";
  for (const character of text) {
    if (pattern.test(character)) {
      out += character;
    }
  }
  return out;
}

/** The cell count a length prop asks for, kept finite and sane. */
function cellCount(value: number): number {
  if (!Number.isFinite(value)) {
    return 6;
  }
  return Math.max(0, Math.min(MAX_LENGTH, Math.trunc(value)));
}

