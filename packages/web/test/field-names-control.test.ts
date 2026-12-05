// A control element inside a <bevelo-field> is named by the field's label and
// described by its hint, whatever element or role the control renders.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements/field";
import "../src/elements/listbox";
import "../src/elements/number-input";
import "../src/elements/radio";
import "../src/elements/segmented-control";
import "../src/elements/slider";
import "../src/elements/textarea";

function render(markup: string): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  host.innerHTML = markup;
  flush();
  return host;
}

/** A field around one control element whose properties are set before it connects. */
function renderWith(label: string, hint: string | undefined, tag: string, properties: Record<string, unknown>): HTMLElement {
  const host = document.createElement("div");
  const field = document.createElement("bevelo-field");
  field.setAttribute("label", label);
  if (hint !== undefined) field.setAttribute("hint", hint);
  const control = document.createElement(tag);
  Object.assign(control, properties);
  field.append(control);
  host.append(field);
  document.body.append(host);
  flush();
  return host;
}

afterEach(() => {
  document.body.innerHTML = "";
});

const textOfIds = (ids: string | null): string =>
  (ids ?? "")
    .split(" ")
    .filter((id) => id !== "")
    .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
    .join(" ");

/** The name an element gets from aria-labelledby, then aria-label. */
function nameOf(element: Element): string {
  return textOfIds(element.getAttribute("aria-labelledby")) || (element.getAttribute("aria-label") ?? "");
}

function only(host: ParentNode, selector: string): Element {
  const found = host.querySelectorAll(selector);
  expect(found).toHaveLength(1);
  return found[0]!;
}

const two = [
  { value: "a", label: "A" },
  { value: "b", label: "B" },
];

describe("a bevelo-field names the control inside it", () => {
  it("names a slider", () => {
    const host = render('<bevelo-field label="Volume"><bevelo-slider default-value="75"></bevelo-slider></bevelo-field>');
    expect(nameOf(only(host, 'input[type="range"]'))).toBe("Volume");
  });

  it("names a number input", () => {
    const host = render('<bevelo-field label="Quantity"><bevelo-number-input default-value="1"></bevelo-number-input></bevelo-field>');
    expect(nameOf(only(host, '[data-slot="number-input-control"]'))).toBe("Quantity");
  });

  it("names a textarea", () => {
    const host = render('<bevelo-field label="Message"><bevelo-textarea placeholder="Type here"></bevelo-textarea></bevelo-field>');
    expect(nameOf(only(host, "textarea"))).toBe("Message");
  });

  it("names and describes a listbox, and leaves its options their own names", () => {
    const host = renderWith("Email me about", "Hold Shift to select a range.", "bevelo-listbox", {
      multiple: true,
      options: two,
    });
    const listbox = only(host, '[role="listbox"]');
    expect(nameOf(listbox)).toBe("Email me about");
    expect(textOfIds(listbox.getAttribute("aria-describedby"))).toBe("Hold Shift to select a range.");
    for (const option of host.querySelectorAll('[role="option"]')) {
      expect(option.hasAttribute("aria-labelledby")).toBe(false);
    }
  });

  it("names a segmented control", () => {
    const host = renderWith("View", undefined, "bevelo-segmented-control", { items: two, defaultValue: "a" });
    expect(nameOf(only(host, '[data-slot="segmented-control"]'))).toBe("View");
  });

  it("names a radio group", () => {
    const host = renderWith("Shipping speed", undefined, "bevelo-radio", { items: two, defaultValue: "a" });
    expect(nameOf(only(host, '[role="radiogroup"]'))).toBe("Shipping speed");
  });

  it("leaves a control with its own name alone", () => {
    const host = render(
      '<bevelo-field label="Volume"><bevelo-slider default-value="75" label="Master volume"></bevelo-slider></bevelo-field>',
    );
    expect(only(host, 'input[type="range"]').hasAttribute("aria-labelledby")).toBe(false);
  });
});
