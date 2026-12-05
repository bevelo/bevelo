// A control inside a Field is named by the field's label and described by its
// description, whatever element or role the control renders.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Field, FieldDescription, FieldLabel } from "../src/field";
import { Listbox } from "../src/listbox";
import { NumberInput } from "../src/number-input";
import { Radio } from "../src/radio";
import { SegmentedControl } from "../src/segmented-control";
import { Slider, SliderControl, SliderThumb, SliderTrack } from "../src/slider";
import { Textarea } from "../src/textarea";

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

function renderView(node: () => JSX.Element): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  dispose = render(node, host);
  return host;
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
  it("names a composed slider", () => {
    const host = renderView(() => (
      <Field>
        <FieldLabel>Volume</FieldLabel>
        <Slider defaultValue={75}>
          <SliderControl>
            <SliderTrack>
              <SliderThumb />
            </SliderTrack>
          </SliderControl>
        </Slider>
      </Field>
    ));
    expect(nameOf(only(host, 'input[type="range"]'))).toBe("Volume");
  });

  it("names a number input", () => {
    const host = renderView(() => (
      <Field>
        <FieldLabel>Quantity</FieldLabel>
        <NumberInput defaultValue={1} />
      </Field>
    ));
    expect(nameOf(only(host, '[data-slot="number-input-control"]'))).toBe("Quantity");
  });

  it("names a textarea", () => {
    const host = renderView(() => (
      <Field>
        <FieldLabel>Message</FieldLabel>
        <Textarea placeholder="Type your message here…" />
      </Field>
    ));
    expect(nameOf(only(host, "textarea"))).toBe("Message");
  });

  it("names and describes a listbox, and leaves its options their own names", () => {
    const host = renderView(() => (
      <Field hint="Hold Shift to select a range.">
        <FieldLabel>Email me about</FieldLabel>
        <Listbox
          multiple
          options={[
            { value: "comments", label: "Comments" },
            { value: "mentions", label: "Mentions" },
          ]}
        />
        <FieldDescription />
      </Field>
    ));
    const listbox = only(host, '[role="listbox"]');
    expect(nameOf(listbox)).toBe("Email me about");
    expect(textOfIds(listbox.getAttribute("aria-describedby"))).toBe("Hold Shift to select a range.");
    for (const option of host.querySelectorAll('[role="option"]')) {
      expect(option.hasAttribute("aria-labelledby")).toBe(false);
    }
  });

  it("names a segmented control", () => {
    const host = renderView(() => (
      <Field>
        <FieldLabel>View</FieldLabel>
        <SegmentedControl
          defaultValue="list"
          items={[
            { value: "list", label: "List" },
            { value: "grid", label: "Grid" },
          ]}
        />
      </Field>
    ));
    expect(nameOf(only(host, '[data-slot="segmented-control"]'))).toBe("View");
  });

  it("names a radio group", () => {
    const host = renderView(() => (
      <Field>
        <FieldLabel>Shipping speed</FieldLabel>
        <Radio
          defaultValue="standard"
          items={[
            { value: "standard", label: "Standard" },
            { value: "express", label: "Express" },
          ]}
        />
      </Field>
    ));
    expect(nameOf(only(host, '[role="radiogroup"]'))).toBe("Shipping speed");
  });

  it("leaves a control with its own name alone", () => {
    const host = renderView(() => (
      <Field>
        <FieldLabel>Volume</FieldLabel>
        <Slider defaultValue={75} label="Master volume" />
      </Field>
    ));
    expect(only(host, 'input[type="range"]').hasAttribute("aria-labelledby")).toBe(false);
  });
});
