// Composition proof: a radio choice field inside a plain form. bindRadioGroup
// owns the choice gestures; bindListField owns forms lifecycle and wiring;
// bindForm owns submit orchestration.

import { bindForm, bindListField, bindRadioGroup } from "@ui-kit/core";
import type { ListFieldBinding, RadioGroupBinding } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

function click(target: Element): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

function submitEvent(form: HTMLFormElement): Event {
  const event = new Event("submit", { bubbles: true, cancelable: true });
  form.dispatchEvent(event);
  return event;
}

function renderChoice(options: {
  readonly value?: string;
  readonly controlled?: boolean;
  readonly requiredMessage?: string;
} = {}) {
  const form = document.createElement("form");
  const wrapper = document.createElement("div");
  const label = document.createElement("span");
  label.setAttribute("data-field-label", "");
  label.textContent = "Notifications";
  const group = document.createElement("div");
  group.setAttribute("data-radio-group", "");
  group.setAttribute("data-field-control", "");
  const rows: HTMLElement[] = [];
  for (const value of ["all", "mentions", "none"]) {
    const row = document.createElement("div");
    row.setAttribute("data-radio-item", "");
    const control = document.createElement("span");
    control.setAttribute("data-radio", "");
    control.setAttribute("data-value", value);
    row.append(control, document.createTextNode(value));
    group.append(row);
    rows.push(row);
  }
  const description = document.createElement("p");
  description.setAttribute("data-field-description", "");
  description.textContent = "Choose how much mail you receive.";
  const error = document.createElement("p");
  error.setAttribute("data-field-error", "");
  wrapper.append(label, group, description, error);
  form.append(wrapper);
  document.body.append(form);

  let controlled = options.controlled === true ? options.value : undefined;
  const radio: RadioGroupBinding = bindRadioGroup(group, {
    ...(controlled === undefined
      ? { defaultValue: options.value ?? "" }
      : { value: () => controlled }),
  });
  const field: ListFieldBinding = bindListField(wrapper, {
    value: () => radio.value(),
    name: "notifications",
    rules: [{ rule: "required", message: options.requiredMessage ?? "Choose a notification setting." }],
    validateOn: "manual",
  });
  return {
    form,
    wrapper,
    label,
    group,
    rows,
    radios: [...group.querySelectorAll<HTMLElement>("[data-radio]")],
    radio,
    field,
    error,
    accept(next: string) {
      controlled = next;
      radio.refresh();
      field.refresh();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("list-field composition", () => {
  it("wires label, description and initial non-invalid facts onto the group", () => {
    const { label, group, field, error } = renderChoice();

    expect(field.name()).toBe("notifications");
    expect(group.getAttribute("aria-labelledby")).toBe(label.id);
    expect(group.getAttribute("aria-describedby")).not.toBe("");
    expect(group.hasAttribute("aria-invalid")).toBe(false);
    expect(error.hasAttribute("hidden")).toBe(true);
    expect(field.state()).toMatchObject({ dirty: false, touched: false, validity: "unknown" });
  });

  it("a choice gesture marks dirty without revealing a required error before validation", () => {
    const { rows, field } = renderChoice();

    click(rows[1] as Element);
    expect(field.state().dirty).toBe(true);
    expect(field.state().validity).toBe("unknown");
    expect(field.state().visibleError).toBeUndefined();
  });

  it("manual validation reveals required errors and wires the error into description", () => {
    const { group, field, error } = renderChoice();

    const result = field.validate({ reveal: true });
    expect(result.valid).toBe(false);
    expect(field.state().visibleError?.reason).toBe("required");
    expect(error.hasAttribute("hidden")).toBe(false);
    expect(error.textContent).toBe("Choose a notification setting.");
    expect(group.getAttribute("aria-invalid")).toBe("true");
    expect(group.getAttribute("aria-describedby")).toContain(error.id);
  });

  it("selecting a value after an error revalidates because the error was revealed", () => {
    const { rows, field, error } = renderChoice();

    field.validate({ reveal: true });
    click(rows[0] as Element);
    expect(field.state().validity).toBe("valid");
    expect(field.state().visibleError).toBeUndefined();
    expect(error.hasAttribute("hidden")).toBe(true);
  });

  it("controlled radio state is read after the host accepts and refreshes", () => {
    const view = renderChoice({ controlled: true, value: "" });

    click(view.rows[1] as Element);
    expect(view.radio.value()).toBe("");
    expect(view.field.state().dirty).toBe(false);
    view.accept("mentions");
    expect(view.field.state().dirty).toBe(true);
    expect(view.field.state().value).toEqual(["mentions"]);
  });

  it("server errors become unknown stale answers after the value changes", () => {
    const { rows, field } = renderChoice({ value: "all" });

    field.setErrors([{ reason: "server", message: "The server rejected this choice." }]);
    expect(field.state().visibleError?.reason).toBe("server");
    click(rows[1] as Element);
    expect(field.state().validity).toBe("unknown");
    expect(field.state().visibleError).toBeUndefined();
  });

  it("bindForm prevents invalid submission and focuses the radio carrying the tab stop", () => {
    const view = renderChoice();
    bindForm(view.form, { fields: [view.field] });

    const event = submitEvent(view.form);
    expect(event.defaultPrevented).toBe(true);
    expect(view.field.state().visibleError?.reason).toBe("required");
    expect(document.activeElement).toBe(view.radios[0]);
  });

  it("bindForm allows a valid choice submit", () => {
    const view = renderChoice({ value: "all" });
    bindForm(view.form, { fields: [view.field] });

    const event = submitEvent(view.form);
    expect(event.defaultPrevented).toBe(false);
  });

  it("reset returns lifecycle bookkeeping to the current host value", () => {
    const { rows, field } = renderChoice();

    click(rows[2] as Element);
    field.validate({ reveal: true });
    expect(field.state().dirty).toBe(true);
    field.reset();
    expect(field.state()).toMatchObject({ dirty: false, touched: false, validity: "unknown" });
    expect(field.state().initialValue).toEqual(["none"]);
  });

  it("native checkbox lists validate count rules through the same field", () => {
    const form = document.createElement("form");
    const wrapper = document.createElement("div");
    const group = document.createElement("div");
    group.setAttribute("data-field-control", "");
    group.setAttribute("role", "group");
    const first = document.createElement("input");
    first.type = "checkbox";
    first.name = "features";
    first.value = "search";
    const second = document.createElement("input");
    second.type = "checkbox";
    second.name = "features";
    second.value = "sharing";
    group.append(first, second);
    const error = document.createElement("p");
    error.setAttribute("data-field-error", "");
    wrapper.append(group, error);
    form.append(wrapper);
    document.body.append(form);
    const field = bindListField(wrapper, {
      value: () => [first, second].filter((input) => input.checked).map((input) => input.value),
      rules: [{ rule: "atLeast", count: 2, message: "Choose both features." }],
      validateOn: "manual",
    });

    first.checked = true;
    first.dispatchEvent(new Event("change", { bubbles: true }));
    expect(field.state().value).toEqual(["search"]);
    expect(field.validate({ reveal: true }).valid).toBe(false);
    expect(error.textContent).toBe("Choose both features.");
    second.checked = true;
    second.dispatchEvent(new Event("change", { bubbles: true }));
    expect(field.state().validity).toBe("valid");
  });
});
