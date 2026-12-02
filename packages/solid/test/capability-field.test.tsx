// Field capabilities React offers beyond the primitive: composed parts with a
// wired control, `dir`, and the ids controller.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  createFieldController,
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "../src/field";

let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

describe("Field capabilities", () => {
  it("capability(field.composition) wires FieldControl to the caption and messages the host placed", () => {
    const root = renderView(() => (
      <Field id="email" hint="We never share it" error="Required" invalid required>
        <FieldLabel>
          <strong>Work email</strong>
        </FieldLabel>
        <FieldControl type="email" />
        <FieldDescription />
        <FieldError />
      </Field>
    ));
    const input = root.querySelector("input") as HTMLInputElement;
    expect(input.id).toBe("email");
    expect(input.getAttribute("aria-describedby")).toBe("email-hint email-error");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.required).toBe(true);
    expect(input.getAttribute("data-part")).toBe("control");
    const label = root.querySelector("label") as HTMLLabelElement;
    expect(label.htmlFor).toBe("email");
    expect(label.querySelector("strong")?.textContent).toBe("Work email");
    expect(root.querySelector("#email-hint")?.textContent).toBe("We never share it");
    expect(root.querySelector("#email-error")?.textContent).toBe("Required");
  });

  it("capability(field.dir) sets the reading direction on the root", () => {
    const root = renderView(() => (
      <Field label="Name" dir="rtl">
        <FieldControl />
      </Field>
    ));
    expect(root.querySelector("[data-slot='field']")?.getAttribute("dir")).toBe("rtl");
  });

  it("capability(field.controller) attaches the ids api while mounted", () => {
    const controller = createFieldController();
    renderView(() => <Field id="name" label="Name" hint="Full name" controller={controller} />);
    expect(controller.controlId()).toBe("name");
    expect(controller.labelId()).toBe("name-label");
    expect(controller.describedBy()).toBe("name-hint");
  });
});
