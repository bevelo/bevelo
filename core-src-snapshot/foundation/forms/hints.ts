// Forms is a foundation domain: what an input should tell the platform about
// the value it holds — which keyboard to raise, which key says "done", whether
// autofill may write into it, and whether corrections are welcome. A phone reads
// these; a desktop browser mostly ignores them, and the wrong ones are worse
// than none (an autocapitalising email field silently changes the address).
//
// The alternative was to let every call site write its own `inputmode` and
// `autocomplete` strings: the email field then disagrees with the email field
// in another component, and the one that guesses `autocomplete="email"` on a
// "confirm email" box autofills the same value twice.
//
// The attributes are spelled as HTML spells them, lowercase, because they are
// spread onto a description's attrs — not as React spells them, which is a
// second vocabulary for the same thing.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

/** The kinds of field this module knows how to hint. */
export const INPUT_KINDS = [
  "text",
  "email",
  "number",
  "decimal",
  "search",
  "tel",
  "url",
  "one-time-code",
  "name",
  "username",
  "current-password",
  "new-password",
  "postal-code",
  "message",
] as const;

export type InputKind = (typeof INPUT_KINDS)[number];

/** What a phone puts on its Return key. */
export type EnterKeyHint =
  | "enter"
  | "done"
  | "go"
  | "next"
  | "previous"
  | "search"
  | "send";

/** What a phone puts on its keys. */
export type InputMode =
  | "none"
  | "text"
  | "decimal"
  | "numeric"
  | "tel"
  | "search"
  | "email"
  | "url";

/** The hints for one field. Every key is present, so a caller spreads this and
 * overrides what it must, instead of merging a partial bag into its own. */
export interface InputHints {
  /** The autofill token. `"off"` where filling would be wrong, like a search box
   * or a code the person was just texted. */
  readonly autocomplete: string;
  readonly inputmode: InputMode;
  readonly spellcheck: boolean;
  readonly autocapitalize: "none" | "sentences" | "words" | "characters";
  readonly autocorrect: "on" | "off";
  readonly enterkeyhint: EnterKeyHint;
}

export interface InputHintOptions {
  /** What the Return key says; a field followed by more fields says "next",
   * which is a decision about the form, not about the field's kind. */
  readonly enter?: EnterKeyHint;
  /** An autofill token the host knows better, like `"section-blue shipping
   * email"`. */
  readonly autocomplete?: string;
}

// A value that is not a word: no capitals, no corrections, no spell marks. One
// constant, so the four fields that need it cannot drift apart.
const EXACT: Pick<InputHints, "autocapitalize" | "autocorrect" | "spellcheck"> = {
  autocapitalize: "none",
  autocorrect: "off",
  spellcheck: false,
};

const HINTS: Readonly<Record<InputKind, InputHints>> = {
  text: {
    autocomplete: "on",
    inputmode: "text",
    enterkeyhint: "enter",
    autocapitalize: "sentences",
    autocorrect: "on",
    spellcheck: true,
  },
  email: { autocomplete: "email", inputmode: "email", enterkeyhint: "enter", ...EXACT },
  // A numeric keypad, not a number input: the field still reads and writes
  // text, and `type="number"` would hide what a half-typed value is.
  number: {
    autocomplete: "off",
    inputmode: "numeric",
    enterkeyhint: "enter",
    ...EXACT,
  },
  decimal: {
    autocomplete: "off",
    inputmode: "decimal",
    enterkeyhint: "enter",
    ...EXACT,
  },
  search: { autocomplete: "off", inputmode: "search", enterkeyhint: "search", ...EXACT },
  tel: { autocomplete: "tel", inputmode: "tel", enterkeyhint: "enter", ...EXACT },
  url: { autocomplete: "url", inputmode: "url", enterkeyhint: "enter", ...EXACT },
  // A code is the last thing typed before the form moves on, so the key says
  // "done" rather than "enter"; iOS fills it straight from a message.
  "one-time-code": {
    autocomplete: "one-time-code",
    inputmode: "numeric",
    enterkeyhint: "done",
    ...EXACT,
  },
  // A name is a word and starts with a capital, but a person's name is not
  // spell-checked.
  name: {
    autocomplete: "name",
    inputmode: "text",
    enterkeyhint: "enter",
    autocapitalize: "words",
    autocorrect: "off",
    spellcheck: false,
  },
  username: { autocomplete: "username", inputmode: "text", enterkeyhint: "enter", ...EXACT },
  "current-password": {
    autocomplete: "current-password",
    inputmode: "text",
    enterkeyhint: "enter",
    ...EXACT,
  },
  "new-password": {
    autocomplete: "new-password",
    inputmode: "text",
    enterkeyhint: "enter",
    ...EXACT,
  },
  "postal-code": {
    autocomplete: "postal-code",
    inputmode: "text",
    enterkeyhint: "enter",
    autocapitalize: "characters",
    autocorrect: "off",
    spellcheck: false,
  },
  // A message is prose: sentences, corrections and spell-check, and Return
  // sends it rather than adding a line.
  message: {
    autocomplete: "off",
    inputmode: "text",
    enterkeyhint: "send",
    autocapitalize: "sentences",
    autocorrect: "on",
    spellcheck: true,
  },
};

/**
 * The attributes that suit a field of `kind`.
 *
 * Spread them onto the control and put your own attributes after them; a host
 * that knows its form overrides `enter` (a field with more after it says
 * "next") and `autocomplete` (a section or shipping variant).
 */
export function inputHints(kind: InputKind, options: InputHintOptions = {}): InputHints {
  const base = HINTS[kind];
  const enterkeyhint = options.enter ?? base.enterkeyhint;
  const autocomplete = options.autocomplete ?? base.autocomplete;
  if (enterkeyhint === base.enterkeyhint && autocomplete === base.autocomplete) {
    return base;
  }
  return { ...base, enterkeyhint, autocomplete };
}
