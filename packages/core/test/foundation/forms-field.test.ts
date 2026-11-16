import { describe, expect, it } from "vite-plus/test";
import {
  errorMessages,
  firstError,
  isEmptyValue,
  isListValue,
  isValid,
  validateList,
  validateText,
  valuesMatch,
} from "../../src/foundation/forms";

describe("validateText", () => {
  it("reports only required for empty text, and nothing without it", () => {
    const required = validateText("", [{ rule: "required" }]);
    expect(required.valid).toBe(false);
    expect(required.errors).toEqual([
      { reason: "required", message: "This field is required." },
    ]);
    // "required" failing means the other rules are not worth reporting.
    expect(validateText("", [{ rule: "required" }, { rule: "minLength", length: 3 }]).errors).toHaveLength(1);
    // An optional field nobody filled in is not "too short".
    expect(validateText("", [{ rule: "minLength", length: 3 }]).valid).toBe(true);
    expect(validateText("", [{ rule: "pattern", pattern: "^a+$" }]).valid).toBe(true);
    expect(validateText("", []).valid).toBe(true);
  });

  it("checks a minimum and maximum length in characters", () => {
    expect(validateText("ab", [{ rule: "minLength", length: 3 }]).errors[0]?.message).toBe(
      "Use at least 3 characters.",
    );
    expect(validateText("abc", [{ rule: "minLength", length: 3 }]).valid).toBe(true);
    expect(validateText("abcd", [{ rule: "maxLength", length: 3 }]).errors[0]).toEqual({
      reason: "too-long",
      message: "Use at most 3 characters.",
    });
  });

  it("counts emoji and combined marks the way a person does", () => {
    // One family emoji is five code points and four UTF-16 units; it is one character.
    expect(validateText("👨‍👩‍👧", [{ rule: "maxLength", length: 1 }]).valid).toBe(true);
    expect(validateText("👍🏽", [{ rule: "minLength", length: 2 }]).valid).toBe(false);
    expect(validateText("é", [{ rule: "maxLength", length: 1 }]).valid).toBe(true);
  });

  it("tests string and RegExp patterns, including a global one twice", () => {
    const stringRule = { rule: "pattern", pattern: "^a+$" } as const;
    expect(validateText("aaa", [stringRule]).valid).toBe(true);
    expect(validateText("baa", [stringRule]).errors[0]?.reason).toBe("pattern");
    const global = /^a+$/g;
    expect(validateText("aa", [{ rule: "pattern", pattern: global }]).valid).toBe(true);
    // A second call must not fail from lastIndex left over by the first.
    expect(validateText("aa", [{ rule: "pattern", pattern: global }]).valid).toBe(true);
  });

  it("allows only the listed values", () => {
    const rule = { rule: "oneOf", values: ["a", "b"] } as const;
    expect(validateText("a", [rule]).valid).toBe(true);
    expect(validateText("c", [rule]).errors[0]?.reason).toBe("not-allowed");
  });

  it("runs the host's own check with its own reason code", () => {
    const rule = {
      rule: "custom",
      reason: "taken",
      test: (value: string) => value !== "admin",
    } as const;
    expect(validateText("ada", [rule]).valid).toBe(true);
    expect(validateText("admin", [rule]).errors).toEqual([
      { reason: "taken", message: "This value is not allowed." },
    ]);
  });

  it("prefers a rule's own message, then the form's, then the built-in", () => {
    const rules = [{ rule: "required", message: "We need an email." }] as const;
    expect(validateText("", rules).errors[0]?.message).toBe("We need an email.");
    expect(validateText("", [{ rule: "required" }], { required: "Requis." }).errors[0]?.message).toBe("Requis.");
    const translated = validateText("a", [{ rule: "minLength", length: 2 }], { "too-short": "Trop court." });
    expect(translated.errors[0]?.message).toBe("Trop court.");
  });

  it("reports every failing rule, in rule order", () => {
    const result = validateText("ab", [
      { rule: "minLength", length: 3 },
      { rule: "oneOf", values: ["x"] },
    ]);
    expect(result.errors.map((error) => error.reason)).toEqual(["too-short", "not-allowed"]);
    expect(firstError(result)?.reason).toBe("too-short");
    expect(errorMessages(result)).toHaveLength(2);
    expect(isValid(result)).toBe(false);
  });

  it("does not trim, because trimming a password is worse than a stray space", () => {
    expect(validateText("   ", [{ rule: "required" }]).valid).toBe(true);
  });
});

describe("validateList", () => {
  it("counts items for required, atLeast and atMost", () => {
    expect(validateList([], [{ rule: "required" }]).errors[0]?.reason).toBe("required");
    expect(validateList([], [{ rule: "atLeast", count: 2 }]).errors[0]?.reason).toBe("too-few");
    expect(validateList(["a"], [{ rule: "atLeast", count: 2 }]).errors[0]?.message).toBe("Select at least 2.");
    expect(validateList(["a", "b", "c"], [{ rule: "atMost", count: 2 }]).errors[0]?.reason).toBe("too-many");
    expect(validateList(["a"], [{ rule: "atLeast", count: 1 }]).valid).toBe(true);
  });

  it("checks every item and names the one that failed", () => {
    const result = validateList(["ok", "x", "okay"], [
      { rule: "every", rules: [{ rule: "minLength", length: 2 }] },
    ]);
    expect(result.errors).toEqual([
      { reason: "too-short", message: "Use at least 2 characters.", index: 1 },
    ]);
  });

  it("runs the host's own list check", () => {
    const result = validateList(["a", "b"], [
      { rule: "custom", reason: "wrong", test: (values) => values.length !== 2 },
    ]);
    expect(result.errors[0]).toEqual({
      reason: "wrong",
      message: "This selection is not allowed.",
    });
  });

  it("accepts an empty list when no rule forbids it", () => {
    expect(validateList([], [{ rule: "every", rules: [{ rule: "required" }] }]).valid).toBe(true);
    expect(validateList([], []).valid).toBe(true);
  });
});

describe("field values", () => {
  it("matches strings and lists by content, not identity", () => {
    expect(valuesMatch("a", "a")).toBe(true);
    expect(valuesMatch("a", "b")).toBe(false);
    expect(valuesMatch(["a", "b"], ["a", "b"])).toBe(true);
    expect(valuesMatch(["a", "b"], ["b", "a"])).toBe(false);
    expect(valuesMatch(["a"], ["a", "b"])).toBe(false);
    expect(valuesMatch("a", ["a"])).toBe(false);
    expect(valuesMatch([], [])).toBe(true);
  });

  it("knows an empty value and a list value", () => {
    expect(isEmptyValue("")).toBe(true);
    expect(isEmptyValue(" ")).toBe(false);
    expect(isEmptyValue([])).toBe(true);
    expect(isEmptyValue([""])).toBe(false);
    expect(isListValue(["a"])).toBe(true);
    expect(isListValue("a")).toBe(false);
  });
});
