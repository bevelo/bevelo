// The Solid field, on the headless primitive: the whole form's markup from
// description children, the composition surface, the ids and the ref.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Field, FieldDescription, FieldError, FieldLabel } from "../src/field";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

function control(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error("expected " + selector);
  }
  return element;
}

describe("Field", () => {
  it("renders the caption, the control and the messages", () => {
    const root = renderView(() => (
      <Field
        id="email"
        label="Email"
        hint="We never share it."
        error="Required."
        required
        children={[
          { tag: "input", attrs: { id: "email", type: "email" } },
        ]}
      />
    ));
    const field = control(root, '[data-slot="field"]');
    expect(field.getAttribute("data-required")).toBe("");
    const label = control(root, "[data-slot=field-label]");
    expect(label.getAttribute("for")).toBe("email");
    expect(label.getAttribute("id")).toBe("email-label");
    expect(label.textContent).toBe("Email*");
    expect(control(root, "[data-required-marker]").getAttribute("aria-hidden")).toBe("true");
    expect(control(root, "#email-hint").textContent).toBe("We never share it.");
    expect(control(root, "#email-error").textContent).toBe("Required.");
    expect(control(root, "input").getAttribute("type")).toBe("email");
  });

  it("keeps the caption off when there is no label, and the hint on", () => {
    const root = renderView(() => <Field hint="Hint" />);
    expect(root.querySelector("label")).toBeNull();
    expect(root.textContent).toBe("Hint");
  });

  it("makes a fieldset when items are given", () => {
    const root = renderView(() => (
      <Field
        id="tags"
        label="Tags"
        hint="Pick some"
        required
        disabled
        items={[{ tag: "input", attrs: { type: "checkbox" } }]}
      />
    ));
    const set = control(root, "fieldset");
    expect(set.hasAttribute("disabled")).toBe(true);
    expect(set.getAttribute("aria-describedby")).toBe("tags-hint");
    const legend = control(root, "legend");
    expect(legend.textContent).toBe("Tags");
    expect(legend.getAttribute("id")).toBe("tags-label");
    expect(control(root, "fieldset [data-part=group] input")).not.toBeNull();
  });

  it("hands the element to the host's ref", () => {
    let received: Element | undefined;
    const root = renderView(() => (
      <Field id="email" label="Email" ref={(element) => { received = element; }} />
    ));
    expect(received).toBe(control(root, '[data-slot="field"]'));
  });

  it("forwards the host's class and data-* to the root", () => {
    const root = renderView(() => (
      <Field label="Email" class="host-field" data-testid="f" />
    ));
    const field = control(root, '[data-slot="field"]');
    expect(field.classList.contains("host-field")).toBe(true);
    expect(field.getAttribute("data-testid")).toBe("f");
  });

  it("renders the composed parts with the field's ids", () => {
    const root = renderView(() => (
      <Field id="brand" required>
        <FieldLabel>Brand color</FieldLabel>
        <input aria-label="Brand" />
        <FieldDescription>Used on the invoice.</FieldDescription>
        <FieldError>Pick a brand colour.</FieldError>
      </Field>
    ));
    const field = control(root, '[data-slot="field"]');
    expect(field.getAttribute("data-required")).toBe("");
    const label = control(root, "[data-part=label]");
    expect(label.tagName).toBe("LABEL");
    expect(label.getAttribute("for")).toBe("brand");
    expect(label.getAttribute("id")).toBe("brand-label");
    expect(label.textContent).toBe("Brand color");
    expect(control(root, "[data-part=description]").textContent).toBe("Used on the invoice.");
    expect(control(root, "[data-part=error]").getAttribute("id")).toBe("brand-error");
  });

  it("falls back to the field's text in a composed part with no children", () => {
    const root = renderView(() => (
      <Field id="brand" label="Brand" required hint="Hint" error="Bad">
        <FieldLabel />
        <FieldDescription />
        <FieldError />
      </Field>
    ));
    expect(control(root, "[data-part=label]").textContent).toBe("Brand*");
    expect(control(root, "[data-part=description]").textContent).toBe("Hint");
    expect(control(root, "[data-part=error]").textContent).toBe("Bad");
  });

  it("says how to wire a part used outside its field", () => {
    expect(() => renderView(() => <FieldLabel>Label</FieldLabel>)).toThrow(
      /must be rendered inside <Field>/u,
    );
  });
});
