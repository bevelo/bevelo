// The composition surfaces of the listbox family on Solid's headless adapter.
// The composed wrappers are covered in listbox.test.tsx / select.test.tsx /
// combobox.test.tsx; this file only checks that the exported part components
// still render, still take their tag and still read the same instances.

import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { JSX } from "solid-js";
import { ListboxIndicatorPart, ListboxRootPart } from "../src/listbox-parts";
import { SelectButtonPart, SelectOptionPart, SelectRootPart } from "../src/select-parts";
import { ComboboxRootPart, ComboboxTriggerPart } from "../src/combobox-parts";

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

const fruit = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
];

describe("Solid listbox family parts", () => {
  it("renders the listbox root and an addressed indicator", () => {
    const view = renderView(() => (
      <ListboxRootPart options={fruit} indicator defaultValue="apple">
        <ListboxIndicatorPart index={0}>{"\u2713"}</ListboxIndicatorPart>
      </ListboxRootPart>
    ));
    const root = view.firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBe("listbox");
    const indicator = root.querySelector('[data-part="indicator"]');
    expect(indicator?.getAttribute("data-slot")).toBe("listbox-item-indicator");
    expect(indicator?.textContent).toBe("\u2713");
  });

  it("renders select parts with the primitive's tags and attributes", () => {
    const view = renderView(() => (
      <SelectRootPart options={fruit} indicator defaultValue="apple">
        <SelectButtonPart />
        <SelectOptionPart index={1} />
      </SelectRootPart>
    ));
    const viewRoot = view.firstElementChild as HTMLElement;
    const trigger = viewRoot.querySelector("button");
    expect(trigger?.getAttribute("data-part")).toBe("button");
    expect(trigger?.getAttribute("data-slot")).toBe("select-trigger");
    const option = viewRoot.querySelector('[data-part="option"]');
    expect(option?.getAttribute("data-value")).toBe("banana");
    expect(option?.getAttribute("aria-selected")).toBe("false");
  });

  it("renders a combobox part from context", () => {
    const view = renderView(() => (
      <ComboboxRootPart options={fruit} trigger>
        <ComboboxTriggerPart />
      </ComboboxRootPart>
    ));
    const trigger = view.querySelector('[data-part="trigger"]');
    expect(trigger?.tagName).toBe("BUTTON");
    expect(trigger?.getAttribute("data-slot")).toBe("combobox-trigger");
  });
});
