// Forms is a foundation domain: what a form knows about itself — which fields
// have been touched, which hold a value that differs from the one they started
// with, which are being checked, and whether the form is mid-submit — is the
// same bookkeeping in every field component. It lives here as data and pure
// transitions, so a host that already keeps form state can drive it, and a test
// needs no DOM.
//
// The alternative — each component owning its own `touched` and `dirty` — is how
// two fields of one form end up disagreeing about whether the form has been
// submitted, which is the bug "validate on submit, then on change" always
// produces.
//
// The values themselves are not kept here. The host owns the values, because it
// is the only thing that knows what a field started as; this module records what
// the form has learned about them. Copying the strings in would make a second
// source of truth for the same value, and the two would drift.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import type { FieldError } from "./field";

/** What a field's last check concluded. `validating` is a real state, not a
 * missing one: a submit button that cannot tell "not checked yet" from "being
 * checked" will send the same form twice. */
export type FieldValidity = "unknown" | "validating" | "valid" | "invalid";

/** Everything the form knows about one field. A field that was never declared
 * reads as this, so a typo in a field name is visible as "nothing ever
 * happened" rather than as a crash. */
export interface FieldState {
  readonly touched: boolean;
  readonly dirty: boolean;
  readonly validity: FieldValidity;
  readonly errors: readonly FieldError[];
}

// One shared object for a field nobody has touched: comparing against it is how
// a transition knows it changed nothing, and returning it keeps the state tree
// referentially stable so a view is not asked to render again.
const UNTOUCHED: FieldState = {
  touched: false,
  dirty: false,
  validity: "unknown",
  errors: [],
};

/** The state of a field nobody has touched and nothing has checked. */
export function untouchedField(): FieldState {
  return UNTOUCHED;
}

/**
 * A form and what it knows about its fields.
 *
 * The fields are a `Map`, not an object, on purpose: a form field may be named
 * `constructor`, `toString` or `__proto__`, and a plain record would answer for
 * those names from `Object.prototype` — a field that appears to exist and has
 * never been declared. A `Map` also keeps declaration order, which is what
 * `invalidFields` reports so a host can focus the first one in reading order.
 */
export interface FormState {
  readonly fields: ReadonlyMap<string, FieldState>;
  readonly submitting: boolean;
  /** A submit has been attempted. Every error may be shown from then on, not
   * only the ones belonging to fields the person has already visited. */
  readonly submitted: boolean;
}

/** A form with the given fields, none of them touched. */
export function createFormState(names: readonly string[]): FormState {
  const fields = new Map<string, FieldState>();
  for (const name of names) {
    // A repeated name is the host's mistake. The first declaration wins, so the
    // order a host reads from `invalidFields` stays the order it declared.
    if (!fields.has(name)) {
      fields.set(name, UNTOUCHED);
    }
  }
  return { fields, submitting: false, submitted: false };
}

/** What a form learns about its fields, as one closed set of events. */
export type FormEvent =
  /** The field's value changed. `dirty` is the host's answer, because only it
   * knows the initial value. */
  | { readonly type: "edit"; readonly field: string; readonly dirty: boolean }
  /** Focus left the field (or the person reached it): errors may be shown. */
  | { readonly type: "visit"; readonly field: string }
  /** A check started. The last errors stay until the new answer arrives, so a
   * message does not flash away and back on every keystroke. */
  | { readonly type: "check"; readonly field: string }
  /** A check finished; the errors are what it found. */
  | { readonly type: "settle"; readonly field: string; readonly errors: readonly FieldError[] }
  | { readonly type: "submit" }
  | { readonly type: "submit-end" }
  | { readonly type: "reset" };

/** The state with one field replaced; the same state when the field is unknown
 * or the change is a no-op, so a view can skip a render. */
function withField(
  state: FormState,
  name: string,
  change: (field: FieldState) => FieldState,
): FormState {
  const current = state.fields.get(name);
  if (current === undefined) {
    // Inventing a field for an undeclared name would make a typo work, which is
    // the one thing a form's own bookkeeping must not do.
    return state;
  }
  const next = change(current);
  if (next === current) {
    return state;
  }
  const fields = new Map(state.fields);
  fields.set(name, next);
  return { ...state, fields };
}

/**
 * One pure transition: a state and an event in, the next state out.
 *
 * Nothing here reads a clock, a promise or the DOM, so a host can replay a
 * session in a test and a server can render the same form state it will hydrate.
 * The only effect this module cannot model is the check itself — the host runs
 * it, and reports the result with `settle`.
 */
export function reduceForm(state: FormState, event: FormEvent): FormState {
  switch (event.type) {
    case "edit":
      return withField(state, event.field, (field) => {
        // An edit makes the last answer stale: a green tick left over a value
        // nobody validated is how a "valid" field ends up empty. A host that
        // checks as the person types sends `check` straight after.
        if (field.dirty === event.dirty && field.validity === "unknown" && field.errors.length === 0) {
          return field;
        }
        return { ...field, dirty: event.dirty, validity: "unknown", errors: [] };
      });
    case "visit":
      return withField(state, event.field, (field) =>
        field.touched ? field : { ...field, touched: true },
      );
    case "check":
      return withField(state, event.field, (field) =>
        field.validity === "validating" ? field : { ...field, validity: "validating" },
      );
    case "settle":
      return withField(state, event.field, (field) => ({
        ...field,
        validity: event.errors.length === 0 ? "valid" : "invalid",
        errors: event.errors,
      }));
    case "submit":
      // The attempt itself is what reveals errors, so it is recorded even when
      // the form cannot be submitted yet.
      return state.submitting && state.submitted
        ? state
        : { ...state, submitting: true, submitted: true };
    case "submit-end":
      return state.submitting ? { ...state, submitting: false } : state;
    case "reset":
      return resetForm(state);
  }
}

/**
 * The form back to how it started: no field touched or dirty, no error shown,
 * no submit in flight.
 *
 * A successful submit is not a reset. Whether the fields keep their values after
 * one is the host's decision (a login form clears, a settings form does not), and
 * a module that guessed would be wrong half the time.
 */
export function resetForm(state: FormState): FormState {
  let changed = state.submitting || state.submitted;
  const fields = new Map<string, FieldState>();
  for (const [name, field] of state.fields) {
    if (field !== UNTOUCHED) {
      changed = true;
    }
    fields.set(name, UNTOUCHED);
  }
  if (!changed) {
    return state;
  }
  return { fields, submitting: false, submitted: false };
}

/** The state of one field; an undeclared name reads as untouched. */
export function fieldStateOf(state: FormState, name: string): FieldState {
  return state.fields.get(name) ?? UNTOUCHED;
}

/** Whether the person has been to any field. */
export function isTouched(state: FormState): boolean {
  for (const field of state.fields.values()) {
    if (field.touched) {
      return true;
    }
  }
  return false;
}

/** Whether any field's value differs from the one it started with. */
export function isDirty(state: FormState): boolean {
  for (const field of state.fields.values()) {
    if (field.dirty) {
      return true;
    }
  }
  return false;
}

/** Declared names whose last check found a problem, in declaration order. */
export function invalidFields(state: FormState): string[] {
  const names: string[] = [];
  for (const [name, field] of state.fields) {
    if (field.validity === "invalid") {
      names.push(name);
    }
  }
  return names;
}

/** Declared names whose check has not answered yet, in declaration order. */
export function pendingFields(state: FormState): string[] {
  const names: string[] = [];
  for (const [name, field] of state.fields) {
    if (field.validity === "validating") {
      names.push(name);
    }
  }
  return names;
}

/**
 * Whether a submit would not be premature: nothing is still being checked and no
 * submit is already in flight.
 *
 * Invalid fields deliberately do not stop a submit. A form that disables its
 * button until every field is valid cannot tell the person what is wrong with
 * the field they have not reached yet — the errors are the way out, and this gate
 * would hide them.
 */
export function canSubmit(state: FormState): boolean {
  return !state.submitting && pendingFields(state).length === 0;
}

/** Whether errors may be shown at all: after a submit attempt, every field's
 * message is fair game. */
export function showsErrors(state: FormState): boolean {
  return state.submitted;
}

/**
 * The error a field may show right now, or undefined.
 *
 * An untouched field keeps its error to itself until the person visits it or
 * submits: a form that greets someone with "required" in red before they have
 * typed anything is a form that has already decided they are wrong.
 */
export function fieldError(state: FormState, name: string): FieldError | undefined {
  const field = fieldStateOf(state, name);
  if (field.validity !== "invalid") {
    return undefined;
  }
  if (!field.touched && !state.submitted) {
    return undefined;
  }
  return field.errors[0];
}

/** The message a field may show right now, or undefined. */
export function errorMessage(state: FormState, name: string): string | undefined {
  return fieldError(state, name)?.message;
}
