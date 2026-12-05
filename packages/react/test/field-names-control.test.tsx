// A control inside a Field is named by the field's label and described by its
// description, whatever element or role the control renders.

import { act } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Field, FieldDescription, FieldLabel } from "../src/field";
import { Listbox, ListboxItem } from "../src/listbox";
import { NumberInput, NumberInputControl, NumberInputGroup } from "../src/number-input";
import { Radio, RadioGroup, RadioIndicator } from "../src/radio";
import { SegmentedControl, SegmentedControlItem } from "../src/segmented-control";
import { Slider, SliderControl, SliderThumb, SliderTrack } from "../src/slider";
import { Textarea } from "../src/textarea";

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
    const host = render(
      <Field>
        <FieldLabel>Volume</FieldLabel>
        <Slider defaultValue={75}>
          <SliderControl>
            <SliderTrack>
              <SliderThumb />
            </SliderTrack>
          </SliderControl>
        </Slider>
      </Field>,
    );
    expect(nameOf(only(host, 'input[type="range"]'))).toBe("Volume");
  });

  it("names a number input", () => {
    const host = render(
      <Field>
        <NumberInput defaultValue={1}>
          <FieldLabel>Quantity</FieldLabel>
          <NumberInputGroup>
            <NumberInputControl />
          </NumberInputGroup>
        </NumberInput>
      </Field>,
    );
    expect(nameOf(only(host, '[data-slot="number-input-control"]'))).toBe("Quantity");
  });

  it("names a textarea", () => {
    const host = render(
      <Field name="message">
        <FieldLabel>Message</FieldLabel>
        <Textarea placeholder="Type your message here…" />
      </Field>,
    );
    expect(nameOf(only(host, "textarea"))).toBe("Message");
  });

  it("names and describes a listbox, and leaves its options their own names", () => {
    const host = render(
      <Field hint="Hold Shift to select a range.">
        <FieldLabel>Email me about</FieldLabel>
        <Listbox multiple defaultValue={["mentions"]}>
          <ListboxItem value="comments">Comments</ListboxItem>
          <ListboxItem value="mentions">Mentions</ListboxItem>
        </Listbox>
        <FieldDescription />
      </Field>,
    );
    const listbox = only(host, '[role="listbox"]');
    expect(nameOf(listbox)).toBe("Email me about");
    expect(textOfIds(listbox.getAttribute("aria-describedby"))).toBe("Hold Shift to select a range.");
    for (const option of host.querySelectorAll('[role="option"]')) {
      expect(option.hasAttribute("aria-labelledby")).toBe(false);
    }
  });

  it("names a segmented control", () => {
    const host = render(
      <Field>
        <FieldLabel>View</FieldLabel>
        <SegmentedControl defaultValue="list">
          <SegmentedControlItem value="list">List</SegmentedControlItem>
          <SegmentedControlItem value="grid">Grid</SegmentedControlItem>
        </SegmentedControl>
      </Field>,
    );
    expect(nameOf(only(host, '[data-slot="segmented-control"]'))).toBe("View");
  });

  it("names a radio group, and each radio by the label around it", () => {
    const host = render(
      <Field>
        <FieldLabel>Shipping speed</FieldLabel>
        <RadioGroup defaultValue="standard">
          <label data-slot="label">
            <Radio value="standard">
              <RadioIndicator />
            </Radio>
            Standard
          </label>
          <label data-slot="label">
            <Radio value="express">
              <RadioIndicator />
            </Radio>
            Express
          </label>
        </RadioGroup>
      </Field>,
    );
    expect(nameOf(only(host, '[role="radiogroup"]'))).toBe("Shipping speed");
    expect([...host.querySelectorAll('[role="radio"]')].map(nameOf)).toEqual(["Standard", "Express"]);
  });

  it("leaves a control with its own name alone", () => {
    const host = render(
      <Field>
        <FieldLabel>Volume</FieldLabel>
        <Slider defaultValue={75} label="Master volume">
          <SliderControl>
            <SliderTrack>
              <SliderThumb />
            </SliderTrack>
          </SliderControl>
        </Slider>
      </Field>,
    );
    expect(only(host, 'input[type="range"]').hasAttribute("aria-labelledby")).toBe(false);
  });
});
