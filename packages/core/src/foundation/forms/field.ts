// Forms is a foundation domain: a field's value and what is wrong with it.
// Rules are data — a required field, a minimum length, a pattern — and one
// function interprets them, so a host can build rules from its own config, a
// test can state one case per rule, and an error is always a stable reason code
// plus the copy to show for it.
//
// The rejected alternative is a predicate per field (`validate: () =>
// "message"`) as the public shape: a predicate cannot be serialised into a
// host's config, cannot be translated, and gives a view no way to tell "too
// short" from "not allowed" for styling or for a screen reader's announcement.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { graphemes } from "../text";

/**
 * Why a value was refused. The built-in reasons are stable strings a stylesheet,
 * a test or a translator can switch on; the open end lets a host name its own,
 * which is what the `custom` rules are for.
 */
export type FieldReason =
  | "required"
  | "too-short"
  | "too-long"
  | "pattern"
  | "not-allowed"
  | "too-few"
  | "too-many"
  | (string & {});

/** One thing wrong with a value: the code, the copy, and which item of a list
 * it belongs to when a rule ran per item. */
export interface FieldError {
  readonly reason: FieldReason;
  readonly message: string;
  /** The index of the failing item, for a rule that ran over a list. */
  readonly index?: number;
}

/** What a check found. An empty error list is the whole meaning of valid. */
export interface ValidationResult {
  readonly valid: boolean;
  readonly errors: readonly FieldError[];
}

/** Translated copy, keyed by reason. A rule's own `message` wins over this, so
 * one field can say something more specific than the form's wording. */
export type MessageOverrides = Readonly<Partial<Record<string, string>>>;

/** The rules one piece of text can be held to. */
export type TextRule =
  | { readonly rule: "required"; readonly message?: string }
  | { readonly rule: "minLength"; readonly length: number; readonly message?: string }
  | { readonly rule: "maxLength"; readonly length: number; readonly message?: string }
  | { readonly rule: "pattern"; readonly pattern: string | RegExp; readonly message?: string }
  | { readonly rule: "oneOf"; readonly values: readonly string[]; readonly message?: string }
  /** A check of the host's own: `test` returns true when the value passes.
   * `reason` is the code a view switches on. */
  | {
      readonly rule: "custom";
      readonly reason: string;
      readonly test: (value: string) => boolean;
      readonly message?: string;
    };

/** The rules a list of values can be held to. */
export type ListRule =
  | { readonly rule: "required"; readonly message?: string }
  | { readonly rule: "atLeast"; readonly count: number; readonly message?: string }
  | { readonly rule: "atMost"; readonly count: number; readonly message?: string }
  /** The text rules every item must pass; the errors name the item that failed. */
  | { readonly rule: "every"; readonly rules: readonly TextRule[]; readonly message?: string }
  | {
      readonly rule: "custom";
      readonly reason: string;
      readonly test: (values: readonly string[]) => boolean;
      readonly message?: string;
    };

/** A single field's value, or a list field's values. */
export type FieldValue = string | readonly string[];

/** Whether a value is a list field's value. */
export function isListValue(value: FieldValue): value is readonly string[] {
  return Array.isArray(value);
}

/** Whether two values are the same. This is what a form asks to decide
 * "pristine": a list is the same when every item is, not when it is the same
 * array object, because a host rebuilding the array must not make it dirty. */
export function valuesMatch(a: FieldValue, b: FieldValue): boolean {
  if (typeof a === "string" && typeof b === "string") {
    return a === b;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => item === b[index]);
  }
  return false;
}

/** Whether a value counts as no value at all: an empty string, or no items. */
export function isEmptyValue(value: FieldValue): boolean {
  return typeof value === "string" ? value === "" : value.length === 0;
}

/** The message for one failing rule: its own copy, then the form's override,
 * then the built-in wording. */
function failure(
  reason: FieldReason,
  fallback: string,
  message: string | undefined,
  messages: MessageOverrides,
  index?: number,
): FieldError {
  const text = message ?? messages[reason] ?? fallback;
  return index === undefined ? { reason, message: text } : { reason, message: text, index };
}

// A pattern may be written as a string in a host's config, which is the point of
// rules as data; a RegExp with a `g` flag carries a `lastIndex` between calls,
// so every test starts from zero or the second check of the same value fails.
function matchesPattern(pattern: string | RegExp, value: string): boolean {
  if (typeof pattern === "string") {
    return new RegExp(pattern).test(value);
  }
  pattern.lastIndex = 0;
  return pattern.test(value);
}

/**
 * Checks one piece of text.
 *
 * Empty text passes every rule except `required` — an optional field nobody has
 * filled in is not a value that is too short or in the wrong format. And when
 * `required` fails, nothing else is reported: "please fill this in" is the whole
 * truth, and adding "and it is too short" on top is noise the person cannot act
 * on. A host that wants every rule's verdict can call the rules one at a time.
 *
 * Values are checked as they arrive: trimming is the caller's job, because
 * silently trimming a password is worse than a stray space. Lengths count
 * characters the way a person does — one emoji with a skin tone is one — not the
 * UTF-16 units `.length` reports.
 */
export function validateText(
  value: string,
  rules: readonly TextRule[],
  messages: MessageOverrides = {},
): ValidationResult {
  const errors: FieldError[] = [];
  for (const rule of rules) {
    if (rule.rule === "required") {
      if (value === "") {
        errors.push(
          failure("required", "This field is required.", rule.message, messages),
        );
      }
      continue;
    }
    if (value === "") {
      continue;
    }
    const length = graphemes(value).length;
    switch (rule.rule) {
      case "minLength":
        if (length < rule.length) {
          errors.push(
            failure(
              "too-short",
              `Use at least ${rule.length} characters.`,
              rule.message,
              messages,
            ),
          );
        }
        break;
      case "maxLength":
        if (length > rule.length) {
          errors.push(
            failure(
              "too-long",
              `Use at most ${rule.length} characters.`,
              rule.message,
              messages,
            ),
          );
        }
        break;
      case "pattern":
        if (!matchesPattern(rule.pattern, value)) {
          errors.push(
            failure(
              "pattern",
              "This value does not match the expected format.",
              rule.message,
              messages,
            ),
          );
        }
        break;
      case "oneOf":
        if (!rule.values.includes(value)) {
          errors.push(
            failure(
              "not-allowed",
              "Choose one of the offered options.",
              rule.message,
              messages,
            ),
          );
        }
        break;
      case "custom":
        if (!rule.test(value)) {
          errors.push(
            failure(rule.reason, "This value is not allowed.", rule.message, messages),
          );
        }
        break;
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Checks a list field's values.
 *
 * Counting rules read the list itself; `every` reads each item and reports the
 * index that failed, because "one of your three files is too small" is not
 * actionable. Like text, an empty list is only a problem when `required` or
 * `atLeast` says it is.
 */
export function validateList(
  values: readonly string[],
  rules: readonly ListRule[],
  messages: MessageOverrides = {},
): ValidationResult {
  const errors: FieldError[] = [];
  for (const rule of rules) {
    if (rule.rule === "required") {
      if (values.length === 0) {
        errors.push(
          failure("required", "This field is required.", rule.message, messages),
        );
      }
      continue;
    }
    switch (rule.rule) {
      case "atLeast":
        if (values.length < rule.count) {
          errors.push(
            failure(
              "too-few",
              `Select at least ${rule.count}.`,
              rule.message,
              messages,
            ),
          );
        }
        break;
      case "atMost":
        if (values.length > rule.count) {
          errors.push(
            failure(
              "too-many",
              `Select at most ${rule.count}.`,
              rule.message,
              messages,
            ),
          );
        }
        break;
      case "every":
        values.forEach((value, index) => {
          for (const error of validateText(value, rule.rules, messages).errors) {
            errors.push({ ...error, index });
          }
        });
        break;
      case "custom":
        if (!rule.test(values)) {
          errors.push(
            failure(
              rule.reason,
              "This selection is not allowed.",
              rule.message,
              messages,
            ),
          );
        }
        break;
    }
  }
  return { valid: errors.length === 0, errors };
}

/** Whether a result found nothing wrong. */
export function isValid(result: ValidationResult): boolean {
  return result.valid;
}

/** The error a view shows: the first one, in the order the rules were written. */
export function firstError(result: ValidationResult): FieldError | undefined {
  return result.errors[0];
}

/** Every error's copy, for a summary list above a submit button. */
export function errorMessages(result: ValidationResult): string[] {
  return result.errors.map((error) => error.message);
}
