// Composition proof: two host-rendered text fields in a plain form. Each field
// owns its own validation lifecycle; bindForm owns submit ordering, invalid
// prevention, first-invalid focus and native-reset timing.

import { bindForm, bindTextField } from "@ui-kit/core";
import type { TextFieldBinding } from "@ui-kit/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

function inputEvent(target: Element): void {
  target.dispatchEvent(new Event("input", { bubbles: true }));
}

function focusOut(target: Element): void {
  target.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
}

function submitEvent(form: HTMLFormElement): Event {
  const event = new Event("submit", { bubbles: true, cancelable: true });
  form.dispatchEvent(event);
  return event;
}

function addTextField(
  form: HTMLFormElement,
  name: string,
  value = "",
): { readonly wrapper: HTMLElement; readonly input: HTMLInputElement; readonly field: TextFieldBinding } {
  const wrapper = document.createElement("div");
  const input = document.createElement("input");
  input.name = name;
  input.value = value;
  const error = document.createElement("p");
  error.setAttribute("data-field-error", "");
  wrapper.append(input, error);
  form.append(wrapper);
  const field = bindTextField(wrapper, {
    validateOn: "manual",
    rules: [{ rule: "required", message: `${name} is required.` }],
  });
  return { wrapper, input, field };
}

function renderForm(values: Record<string, string> = {}) {
  const form = document.createElement("form");
  document.body.append(form);
  const email = addTextField(form, "email", values.email ?? "");
  const password = addTextField(form, "password", values.password ?? "");
  return { form, email, password };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("form composition", () => {
  it("a valid submit proceeds natively when the host did not claim submission", () => {
    const { form, email, password } = renderForm({ email: "person@example.com", password: "secret" });
    bindForm(form, { fields: [email.field, password.field] });
    const event = submitEvent(form);
    expect(event.defaultPrevented).toBe(false);
  });

  it("submit reveals invalid fields, prevents submission, and focuses the first one in DOM order", () => {
    const { form, email, password } = renderForm();
    const invalidReports: string[][] = [];
    bindForm(form, {
      // Deliberately reversed: DOM order, not registration order, chooses focus.
      fields: [password.field, email.field],
      onInvalidSubmit: (names) => invalidReports.push([...names]),
    });

    const event = submitEvent(form);

    expect(event.defaultPrevented).toBe(true);
    expect(invalidReports).toEqual([["email", "password"]]);
    expect(email.field.state().visibleError?.reason).toBe("required");
    expect(password.field.state().visibleError?.reason).toBe("required");
    expect(document.activeElement).toBe(email.input);
  });

  it("a disabled first invalid control does not trap focus; the next focusable invalid field receives it", () => {
    const { form, email, password } = renderForm();
    email.input.disabled = true;
    bindForm(form, { fields: [email.field, password.field] });

    submitEvent(form);
    expect(document.activeElement).toBe(password.input);
  });

  it("focusInvalid false keeps focus policy with the host while still preventing the invalid submit", () => {
    const { form, email } = renderForm();
    bindForm(form, { fields: [email.field], focusInvalid: false });

    const event = submitEvent(form);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).not.toBe(email.input);
  });

  it("onValidSubmit claims a valid submit instead of allowing native navigation", () => {
    const { form, email, password } = renderForm({ email: "person@example.com", password: "secret" });
    const valid: Event[] = [];
    bindForm(form, {
      fields: [password.field, email.field],
      onValidSubmit: (event) => valid.push(event),
    });

    const event = submitEvent(form);
    expect(event.defaultPrevented).toBe(true);
    expect(valid).toHaveLength(1);
  });

  it("native reset waits for the host/browser-restored value before resetting field bookkeeping", () => {
    vi.useFakeTimers();
    const { form, email } = renderForm();
    bindForm(form, { fields: [email.field] });

    email.input.value = "person@example.com";
    inputEvent(email.input);
    focusOut(email.input);
    expect(email.field.state().dirty).toBe(true);

    form.dispatchEvent(new Event("reset", { bubbles: true, cancelable: true }));
    email.input.value = "";
    expect(email.field.state().dirty).toBe(true);

    vi.advanceTimersByTime(0);
    expect(email.field.state()).toMatchObject({ dirty: false, touched: false, validity: "unknown" });
  });

  it("a canceled reset does not reset field bookkeeping", () => {
    vi.useFakeTimers();
    const { form, email } = renderForm();
    bindForm(form, { fields: [email.field] });
    form.addEventListener("reset", (event) => event.preventDefault());

    email.input.value = "person@example.com";
    inputEvent(email.input);
    form.dispatchEvent(new Event("reset", { bubbles: true, cancelable: true }));
    vi.advanceTimersByTime(0);

    expect(email.field.state().dirty).toBe(true);
  });

  it("re-reads a dynamic field list on each submit", () => {
    const { form, email, password } = renderForm({ email: "person@example.com" });
    let includePassword = false;
    const behavior = bindForm(form, {
      fields: () => includePassword ? [email.field, password.field] : [email.field],
    });

    submitEvent(form);
    expect(behavior.invalidFields()).toEqual([]);

    includePassword = true;
    submitEvent(form);
    expect(behavior.invalidFields()).toEqual(["password"]);
  });

  it("dispose removes submit ownership", () => {
    const { form, email } = renderForm();
    const behavior = bindForm(form, { fields: [email.field] });
    behavior.dispose();

    const event = submitEvent(form);
    expect(event.defaultPrevented).toBe(false);
    expect(email.field.state().validity).toBe("unknown");
  });
});
