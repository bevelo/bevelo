// A control inside a Field is named by the field's label and described by its
// hint, whatever element or role the control renders.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { h } from "vue";
import type { VNode } from "vue";
import { Field } from "../src/field";
import { Listbox } from "../src/listbox";
import { NumberInput } from "../src/number-input";
import { Radio } from "../src/radio";
import { SegmentedControl } from "../src/segmented-control";
import { Slider } from "../src/slider";
import { Textarea } from "../src/textarea";

afterEach(() => {
  document.body.innerHTML = "";
});

function render(field: Record<string, unknown>, control: () => VNode): HTMLElement {
  const wrapper = mount(Field, { props: field, slots: { default: control }, attachTo: document.body });
  return wrapper.element as HTMLElement;
}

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

describe("a Field names the control inside it", () => {
  it("names a slider", () => {
    const host = render({ label: "Volume" }, () => h(Slider, { defaultValue: 75 }));
    expect(nameOf(only(host, 'input[type="range"]'))).toBe("Volume");
  });

  it("names a number input", () => {
    const host = render({ label: "Quantity" }, () => h(NumberInput, { defaultValue: 1 }));
    expect(nameOf(only(host, '[data-slot="number-input-control"]'))).toBe("Quantity");
  });

  it("names a textarea", () => {
    const host = render({ label: "Message" }, () => h(Textarea, { placeholder: "Type your message here…" }));
    expect(nameOf(only(host, "textarea"))).toBe("Message");
  });

  it("names and describes a listbox, and leaves its options their own names", () => {
    const host = render({ label: "Email me about", hint: "Hold Shift to select a range." }, () =>
      h(Listbox, {
        multiple: true,
        options: [
          { value: "comments", label: "Comments" },
          { value: "mentions", label: "Mentions" },
        ],
      }),
    );
    const listbox = only(host, '[role="listbox"]');
    expect(nameOf(listbox)).toBe("Email me about");
    expect(textOfIds(listbox.getAttribute("aria-describedby"))).toBe("Hold Shift to select a range.");
    for (const option of host.querySelectorAll('[role="option"]')) {
      expect(option.hasAttribute("aria-labelledby")).toBe(false);
    }
  });

  it("names a segmented control", () => {
    const host = render({ label: "View" }, () =>
      h(SegmentedControl, {
        defaultValue: "list",
        items: [
          { value: "list", label: "List" },
          { value: "grid", label: "Grid" },
        ],
      }),
    );
    expect(nameOf(only(host, '[data-slot="segmented-control"]'))).toBe("View");
  });

  it("names a radio group", () => {
    const host = render({ label: "Shipping speed" }, () =>
      h(Radio, {
        defaultValue: "standard",
        items: [
          { value: "standard", label: "Standard" },
          { value: "express", label: "Express" },
        ],
      }),
    );
    expect(nameOf(only(host, '[role="radiogroup"]'))).toBe("Shipping speed");
  });

  it("leaves a control with its own name alone", () => {
    const host = render({ label: "Volume" }, () => h(Slider, { defaultValue: 75, label: "Master volume" }));
    expect(only(host, 'input[type="range"]').hasAttribute("aria-labelledby")).toBe(false);
  });
});
