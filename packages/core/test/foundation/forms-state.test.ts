import { describe, expect, it } from "vite-plus/test";
import {
  canSubmit,
  createFormState,
  errorMessage,
  fieldError,
  fieldStateOf,
  invalidFields,
  isDirty,
  isTouched,
  pendingFields,
  reduceForm,
  resetForm,
  showsErrors,
  untouchedField,
} from "../../src/foundation/forms";

const error = { reason: "required", message: "This field is required." } as const;

describe("createFormState", () => {
  it("declares every field untouched", () => {
    const form = createFormState(["email", "name"]);
    expect([...form.fields.keys()]).toEqual(["email", "name"]);
    expect(fieldStateOf(form, "email")).toBe(untouchedField());
    expect(isDirty(form)).toBe(false);
    expect(isTouched(form)).toBe(false);
    expect(showsErrors(form)).toBe(false);
  });

  it("handles no fields, and keeps the first declaration of a repeated one", () => {
    expect(createFormState([]).fields.size).toBe(0);
    expect([...createFormState(["a", "a", "b"]).fields.keys()]).toEqual(["a", "b"]);
  });

  it("holds a field named like an Object.prototype member", () => {
    const form = createFormState(["__proto__", "constructor", ""]);
    expect(fieldStateOf(form, "__proto__")).toBe(untouchedField());
    expect(fieldStateOf(form, "constructor")).toBe(untouchedField());
    expect(fieldStateOf(form, "")).toBe(untouchedField());
    expect(fieldStateOf(form, "toString")).toBe(untouchedField());
  });
});

describe("editing", () => {
  it("records dirty and forgets the last answer", () => {
    let form = createFormState(["email"]);
    form = reduceForm(form, { type: "settle", field: "email", errors: [error] });
    expect(fieldStateOf(form, "email").validity).toBe("invalid");
    form = reduceForm(form, { type: "edit", field: "email", dirty: true });
    expect(fieldStateOf(form, "email")).toEqual({
      touched: false,
      dirty: true,
      validity: "unknown",
      errors: [],
    });
    expect(isDirty(form)).toBe(true);
  });

  it("returns the same state when the edit changes nothing", () => {
    const form = createFormState(["email"]);
    expect(reduceForm(form, { type: "edit", field: "email", dirty: false })).toBe(form);
    const dirty = reduceForm(form, { type: "edit", field: "email", dirty: true });
    expect(reduceForm(dirty, { type: "edit", field: "email", dirty: true })).toBe(dirty);
  });

  it("ignores a field it never declared, instead of inventing it", () => {
    const form = createFormState(["email"]);
    expect(reduceForm(form, { type: "edit", field: "emaill", dirty: true })).toBe(form);
    expect(reduceForm(form, { type: "visit", field: "nope" })).toBe(form);
    expect(reduceForm(form, { type: "check", field: "nope" })).toBe(form);
    expect(reduceForm(form, { type: "settle", field: "nope", errors: [] })).toBe(form);
  });
});

describe("touching and checking", () => {
  it("touches a field once and keeps the state stable after that", () => {
    const form = createFormState(["email"]);
    const touched = reduceForm(form, { type: "visit", field: "email" });
    expect(fieldStateOf(touched, "email").touched).toBe(true);
    expect(reduceForm(touched, { type: "visit", field: "email" })).toBe(touched);
    expect(isTouched(touched)).toBe(true);
  });

  it("goes to validating, keeps the last errors, then settles", () => {
    let form = createFormState(["email"]);
    form = reduceForm(form, { type: "settle", field: "email", errors: [error] });
    const checking = reduceForm(form, { type: "check", field: "email" });
    expect(fieldStateOf(checking, "email").validity).toBe("validating");
    // The message stays while the new answer is on its way, so it does not flicker.
    expect(fieldStateOf(checking, "email").errors).toEqual([error]);
    expect(reduceForm(checking, { type: "check", field: "email" })).toBe(checking);
    const settled = reduceForm(checking, { type: "settle", field: "email", errors: [] });
    expect(fieldStateOf(settled, "email").validity).toBe("valid");
    expect(pendingFields(checking)).toEqual(["email"]);
    expect(pendingFields(settled)).toEqual([]);
    expect(invalidFields(settled)).toEqual([]);
  });

  it("lists invalid fields in declaration order", () => {
    let form = createFormState(["name", "email", "age"]);
    form = reduceForm(form, { type: "settle", field: "age", errors: [error] });
    form = reduceForm(form, { type: "settle", field: "name", errors: [error] });
    expect(invalidFields(form)).toEqual(["name", "age"]);
  });
});

describe("submitting", () => {
  it("marks the attempt and clears when it ends", () => {
    let form = createFormState(["email"]);
    form = reduceForm(form, { type: "submit" });
    expect(form.submitting).toBe(true);
    expect(form.submitted).toBe(true);
    expect(reduceForm(form, { type: "submit" })).toBe(form);
    form = reduceForm(form, { type: "submit-end" });
    expect(form.submitting).toBe(false);
    expect(form.submitted).toBe(true);
    expect(reduceForm(form, { type: "submit-end" })).toBe(form);
  });

  it("lets a submit through while a field is invalid: the errors are the way out", () => {
    let form = createFormState(["email"]);
    form = reduceForm(form, { type: "settle", field: "email", errors: [error] });
    expect(canSubmit(form)).toBe(true);
    expect(canSubmit(reduceForm(form, { type: "submit" }))).toBe(false);
  });

  it("holds a submit back while a check is in flight", () => {
    let form = createFormState(["email"]);
    form = reduceForm(form, { type: "check", field: "email" });
    expect(canSubmit(form)).toBe(false);
    form = reduceForm(form, { type: "settle", field: "email", errors: [] });
    expect(canSubmit(form)).toBe(true);
  });
});

describe("which error may be shown", () => {
  it("keeps an untouched field's error to itself until a submit", () => {
    let form = createFormState(["email"]);
    form = reduceForm(form, { type: "settle", field: "email", errors: [error] });
    expect(fieldError(form, "email")).toBeUndefined();
    expect(errorMessage(form, "email")).toBeUndefined();
    const submitted = reduceForm(form, { type: "submit" });
    expect(fieldError(submitted, "email")).toEqual(error);
    expect(errorMessage(submitted, "email")).toBe("This field is required.");
  });

  it("shows the error of a visited field without a submit", () => {
    let form = createFormState(["email"]);
    form = reduceForm(form, { type: "visit", field: "email" });
    form = reduceForm(form, { type: "settle", field: "email", errors: [error] });
    expect(errorMessage(form, "email")).toBe("This field is required.");
    expect(errorMessage(form, "name")).toBeUndefined();
  });

  it("shows nothing for a valid or undeclared field", () => {
    const form = createFormState(["email"]);
    expect(fieldError(form, "email")).toBeUndefined();
    expect(fieldError(createFormState([]), "email")).toBeUndefined();
  });
});

describe("reset", () => {
  it("puts every field back and returns the same state when already fresh", () => {
    const form = createFormState(["email"]);
    expect(resetForm(form)).toBe(form);
    const used = reduceForm(
      reduceForm(
        reduceForm(form, { type: "edit", field: "email", dirty: true }),
        { type: "submit" },
      ),
      { type: "submit-end" },
    );
    const fresh = reduceForm(used, { type: "reset" });
    expect(fresh.submitted).toBe(false);
    expect(fresh.submitting).toBe(false);
    expect(fieldStateOf(fresh, "email")).toBe(untouchedField());
  });

  it("drops an in-flight submit", () => {
    let form = reduceForm(createFormState(["email"]), { type: "submit" });
    form = reduceForm(form, { type: "reset" });
    expect(form.submitting).toBe(false);
  });
});
