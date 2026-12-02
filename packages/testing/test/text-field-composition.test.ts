// Composition proof: a host-rendered settings field with no primitive. The
// binding owns ids, hints, validation lifecycle and error reachability; the
// host owns the field markup and the input's value.

import { bindTextField } from "@bevelo/core";
import type { TextFieldBinding, TextFieldBindingOptions } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

function inputEvent(target: Element): void {
  target.dispatchEvent(new Event("input", { bubbles: true }));
}

function focusOut(target: Element): void {
  target.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
}

function renderField(options: TextFieldBindingOptions = {}, setup?: (parts: { readonly input: HTMLInputElement }) => void): {
  readonly root: HTMLElement;
  readonly field: TextFieldBinding;
  readonly label: HTMLElement;
  readonly input: HTMLInputElement;
  readonly description: HTMLElement;
  readonly error: HTMLElement;
} {
  const root = document.createElement("div");
  root.setAttribute("data-field", "");
  const label = document.createElement("span");
  label.setAttribute("data-field-label", "");
  label.textContent = "Email";
  const input = document.createElement("input");
  input.type = "text";
  input.name = "email";
  input.setAttribute("aria-describedby", "host-note");
  const description = document.createElement("p");
  description.setAttribute("data-field-description", "");
  description.textContent = "Used for sign-in.";
  const error = document.createElement("p");
  error.setAttribute("data-field-error", "");
  root.append(label, input, description, error);
  document.body.append(root);
  setup?.({ input });
  const field = bindTextField(root, options);
  return { root, field, label, input, description, error };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("text-field composition", () => {
  it("wires label, platform hints, description and a hidden error without owning markup", () => {
    const { field, label, input, description, error } = renderField({
      kind: "email",
      enter: "next",
      rules: [{ rule: "required" }],
    });

    expect(input.id).not.toBe("");
    expect(input.getAttribute("autocomplete")).toBe("email");
    expect(input.getAttribute("inputmode")).toBe("email");
    expect(input.getAttribute("enterkeyhint")).toBe("next");
    expect(input.getAttribute("autocapitalize")).toBe("none");
    expect(input.getAttribute("spellcheck")).toBe("false");

    expect(label.id).not.toBe("");
    expect(input.getAttribute("aria-labelledby")).toBe(label.id);
    expect(description.id).not.toBe("");
    expect(input.getAttribute("aria-describedby")).toBe(`host-note ${description.id}`);

    expect(error.hasAttribute("hidden")).toBe(true);
    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(field.state()).toMatchObject({ dirty: false, touched: false, validity: "unknown" });
  });

  it("preserves a host label reference outside the field root", () => {
    const { field, label, input } = renderField(
      { rules: [] },
      ({ input: control }) => control.setAttribute("aria-labelledby", "external-label"),
    );

    field.refresh();
    expect(input.getAttribute("aria-labelledby")).toBe(`external-label ${label.id}`);
  });

  it("manual validation answers validity without revealing the error before submit", () => {
    const { field, input, error } = renderField({ validateOn: "manual", rules: [{ rule: "required" }] });

    const result = field.validate();
    expect(result.valid).toBe(false);
    expect(field.state().validity).toBe("invalid");
    expect(field.state().visibleError).toBeUndefined();
    expect(error.hasAttribute("hidden")).toBe(true);
    expect(input.getAttribute("aria-invalid")).toBe("true");

    field.validate({ reveal: true });
    expect(field.state().visibleError?.reason).toBe("required");
    expect(error.hasAttribute("hidden")).toBe(false);
  });

  it("submit-time reveal writes message, reason and aria-describedby", () => {
    const { field, input, description, error } = renderField({
      validateOn: "manual",
      rules: [{ rule: "required", message: "Enter your email." }],
    });

    field.validate({ reveal: true });

    expect(error.textContent).toBe("Enter your email.");
    expect(error.getAttribute("data-reason")).toBe("required");
    expect(error.hasAttribute("hidden")).toBe(false);
    expect(input.getAttribute("aria-describedby")).toBe(`host-note ${description.id} ${error.id}`);
    expect(input.getAttribute("data-invalid")).toBe("");
  });

  it("blur validates, then typing revalidates live and clears the reachable error", () => {
    const { field, input, error } = renderField({ rules: [{ rule: "required" }] });

    focusOut(input);
    expect(field.state().touched).toBe(true);
    expect(field.state().visibleError?.reason).toBe("required");
    expect(error.hasAttribute("hidden")).toBe(false);

    input.value = "person@example.com";
    inputEvent(input);
    expect(field.state()).toMatchObject({ dirty: true, validity: "valid", visibleError: undefined });
    expect(error.hasAttribute("hidden")).toBe(true);
    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(input.hasAttribute("data-invalid")).toBe(false);
  });

  it("input timing reveals an invalid answer as soon as the person types", () => {
    const { field, input, error } = renderField({
      validateOn: "input",
      rules: [{ rule: "minLength", length: 3 }],
    });

    input.value = "ab";
    inputEvent(input);
    expect(field.state().visibleError?.reason).toBe("too-short");
    expect(error.hasAttribute("hidden")).toBe(false);
  });

  it("manual timing leaves blur alone until validation is requested", () => {
    const { field, input, error } = renderField({ validateOn: "manual", rules: [{ rule: "required" }] });

    focusOut(input);
    expect(field.state()).toMatchObject({ touched: true, validity: "unknown" });
    expect(error.hasAttribute("hidden")).toBe(true);

    field.validate();
    expect(field.state().visibleError?.reason).toBe("required");
  });

  it("server errors are revealed through setErrors and cleared as stale when the value changes", () => {
    const { field, input, error } = renderField({ validateOn: "manual" });

    field.setErrors([{ reason: "taken", message: "That email is already used." }]);
    expect(field.state().visibleError?.reason).toBe("taken");
    expect(error.textContent).toBe("That email is already used.");
    expect(error.hasAttribute("hidden")).toBe(false);

    input.value = "new@example.com";
    inputEvent(input);
    expect(field.state().validity).toBe("unknown");
    expect(field.state().visibleError).toBeUndefined();
    expect(error.hasAttribute("hidden")).toBe(true);
  });

  it("refresh adopts a replacement control and preserves its host-provided description token", () => {
    const { field, label, input, description } = renderField({ rules: [{ rule: "required" }] });
    const replacement = document.createElement("input");
    replacement.type = "text";
    replacement.name = "email";
    replacement.value = "person@example.com";
    replacement.setAttribute("aria-describedby", "server-note");
    input.replaceWith(replacement);

    field.refresh();
    expect(field.state().dirty).toBe(true);
    expect(replacement.id).not.toBe("");
    expect(label.id).not.toBe("");
    expect(replacement.getAttribute("aria-labelledby")).toBe(label.id);
    expect(replacement.getAttribute("aria-describedby")).toBe(`server-note ${description.id}`);

    field.validate({ reveal: true });
    expect(field.state().validity).toBe("valid");
  });

  it("reset treats the host-restored value as the new pristine value", () => {
    const { field, input } = renderField({ rules: [{ rule: "required" }] });

    input.value = "person@example.com";
    inputEvent(input);
    focusOut(input);
    expect(field.state()).toMatchObject({ dirty: true, touched: true, validity: "valid" });

    input.value = "restored@example.com";
    field.reset();
    expect(field.state()).toMatchObject({
      value: "restored@example.com",
      initialValue: "restored@example.com",
      dirty: false,
      touched: false,
      validity: "unknown",
    });
  });

  it("reset also forgets that the last answer came from the server", () => {
    const { field, input } = renderField({ rules: [{ rule: "required" }] });

    input.value = "person@example.com";
    field.setErrors([{ reason: "taken", message: "Taken." }]);
    field.reset();
    input.value = "";
    inputEvent(input);
    focusOut(input);
    expect(field.state().visibleError?.reason).toBe("required");
  });

  it("dispose removes event ownership while leaving the written DOM facts", () => {
    const { root, field, input, error } = renderField({ rules: [{ rule: "required" }] });
    field.validate({ reveal: true });
    expect(error.hasAttribute("hidden")).toBe(false);

    field.dispose();
    input.value = "person@example.com";
    inputEvent(input);
    expect(field.state().validity).toBe("invalid");
    expect(root.getAttribute("data-validity")).toBe("invalid");
  });
});
