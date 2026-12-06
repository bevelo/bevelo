// The React field, on the headless primitive: the whole form's markup, the
// composition surface, the ids, and the controller the docs use to wire a control.

import { act, createRef } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Field, FieldDescription, FieldError, FieldLabel, createFieldController } from "../src/field";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot> | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function render(node: ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

const find = (host: ParentNode, selector: string): HTMLElement => {
  const element = host.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error("expected " + selector);
  }
  return element;
};

describe("Field", () => {
  it("renders the caption, the control and the messages", () => {
    const host = render(
      <Field id="email" label="Email" hint="We never share it." error="Required." required>
        <input id="email" type="email" aria-describedby="email-hint email-error" />
      </Field>,
    );
    const field = find(host, '[data-slot="field"]');
    expect(field.getAttribute("data-required")).toBe("");
    const label = find(host, "label");
    expect(label.getAttribute("for")).toBe("email");
    expect(label.getAttribute("id")).toBe("email-label");
    expect(label.textContent).toBe("Email*");
    expect(find(host, "[data-required-marker]").getAttribute("aria-hidden")).toBe("true");
    expect(find(host, "#email-hint").textContent).toBe("We never share it.");
    expect(find(host, "#email-error").textContent).toBe("Required.");
    expect(find(host, "input").getAttribute("type")).toBe("email");
  });

  it("renders the host's description children", () => {
    const host = render(
      <Field
        id="email"
        label="Email"
        children={[{ tag: "input", attrs: { id: "email", type: "email" } }]}
      />,
    );
    expect(find(host, "input#email").getAttribute("type")).toBe("email");
  });

  it("keeps the caption off when there is no label, and the hint on", () => {
    const host = render(<Field hint="Hint" />);
    expect(host.querySelector("label")).toBeNull();
    expect(host.textContent).toBe("Hint");
  });

  it("makes a fieldset when items are given", () => {
    const host = render(
      <Field
        id="tags"
        label="Tags"
        hint="Pick some"
        required
        disabled
        items={[{ tag: "input", attrs: { type: "checkbox" } }]}
      />,
    );
    const set = find(host, "fieldset");
    expect(set.hasAttribute("disabled")).toBe(true);
    expect(set.getAttribute("aria-describedby")).toBe("tags-hint");
    const legend = find(host, "legend");
    expect(legend.textContent).toBe("Tags");
    expect(legend.getAttribute("id")).toBe("tags-label");
    expect(find(host, "fieldset [data-part=group] input")).not.toBeNull();
  });

  it("marks the root with the state flags", () => {
    const host = render(<Field label="Email" invalid disabled valid />);
    const field = find(host, '[data-slot="field"]');
    expect(field.getAttribute("data-invalid")).toBe("");
    expect(field.getAttribute("data-disabled")).toBe("");
    expect(field.hasAttribute("data-valid")).toBe(false);
  });

  it("exposes the api through its controller and hands ref the root", () => {
    const controller = createFieldController();
    const ref = createRef<HTMLElement>();
    const host = render(
      <Field ref={ref} controller={controller} id="email" label="Email" hint="Hint" />,
    );
    expect(controller.controlId()).toBe("email");
    expect(controller.labelId()).toBe("email-label");
    expect(controller.describedBy()).toBe("email-hint");
    expect(ref.current).toBe(find(host, '[data-slot="field"]'));
  });

  it("generates an id when the host gives none", () => {
    const controller = createFieldController();
    render(<Field controller={controller} label="Email" />);
    const id = controller.controlId();
    expect(id.startsWith("ui-field-")).toBe(true);
    expect(document.querySelector(`label[for="${id}"]`)).not.toBeNull();
  });

  it("forwards the host's className and data-* to the root", () => {
    const host = render(<Field label="Email" className="host-field" data-testid="f" />);
    const field = find(host, '[data-slot="field"]');
    expect(field.classList.contains("host-field")).toBe(true);
    expect(field.getAttribute("data-testid")).toBe("f");
  });

  it("renders the composed parts with the field's ids", () => {
    const host = render(
      <Field id="brand" required invalid>
        <FieldLabel>Brand color</FieldLabel>
        <input aria-label="Brand" />
        <FieldDescription>Used on the invoice.</FieldDescription>
        <FieldError>Pick a brand colour.</FieldError>
      </Field>,
    );
    const field = find(host, '[data-slot="field"]');
    expect(field.getAttribute("data-required")).toBe("");
    const label = find(host, "[data-part=label]");
    expect(label.tagName).toBe("LABEL");
    expect(label.getAttribute("for")).toBe("brand");
    expect(label.getAttribute("id")).toBe("brand-label");
    expect(label.textContent).toBe("Brand color");
    expect(find(host, "[data-part=description]").textContent).toBe("Used on the invoice.");
    expect(find(host, "[data-part=error]").getAttribute("id")).toBe("brand-error");
  });

  it("falls back to the field's text in a composed caption with no children", () => {
    const host = render(
      <Field id="brand" label="Brand" required hint="Hint" error="Bad">
        <FieldLabel />
        <FieldDescription />
        <FieldError />
      </Field>,
    );
    expect(find(host, "[data-part=label]").textContent).toBe("Brand*");
    expect(find(host, "[data-part=description]").textContent).toBe("Hint");
    expect(find(host, "[data-part=error]").textContent).toBe("Bad");
  });

  it("wraps a whole field when its label is outside any field", () => {
    const host = render(<FieldLabel>Label</FieldLabel>);
    expect(host.querySelector("label")?.textContent).toBe("Label");
  });

  it("renders stable ids on the server", () => {
    const markup = renderToString(<Field id="email" label="Email" hint="Hint" />);
    expect(markup).toContain('for="email"');
    expect(markup).toContain('id="email-label"');
    expect(markup).toContain('id="email-hint"');
  });

  it("renders generated ids without a DOM on the server", () => {
    const markup = renderToString(<Field label="Email" hint="Hint" />);
    const id = /for="([^"]+)"/u.exec(markup)?.[1] ?? "";
    expect(id.startsWith("ui-field-")).toBe(true);
    expect(markup).toContain(`id="${id}-hint"`);
  });

  it("keeps a host ref and handler on a control inside the whole field", () => {
    const ref = createRef<HTMLInputElement>();
    const onChange = vi.fn();
    const host = render(
      <Field label="Email">
        <input ref={ref} type="text" onChange={onChange} />
      </Field>,
    );
    const input = find(host, "input") as HTMLInputElement;
    expect(ref.current).toBe(input);
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    act(() => {
      setValue?.call(input, "x");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(ref.current).toBe(input);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("renders a styled DOM child of a whole field without refusing it", () => {
    const host = render(
      <Field label="Email">
        <input style={{ color: "red" }} />
      </Field>,
    );
    expect(find(host, "input").style.color).toBe("red");
  });
});
