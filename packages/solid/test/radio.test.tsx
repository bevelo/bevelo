// The radio group on Solid's headless path.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Radio } from "../src/radio";

const ITEMS = [
  { value: "sm", label: "Small" },
  { value: "md", label: "Medium" },
  { value: "lg", label: "Large" },
];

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

const radios = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="radio"]'),
];

const checked = (root: HTMLElement): string[] =>
  radios(root)
    .filter((radio) => radio.getAttribute("aria-checked") === "true")
    .map((radio) => radio.getAttribute("data-value") ?? "");

const key = (element: Element, name: string): void => {
  element.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
  );
};

describe("Solid Radio", () => {
  it("renders a labelled radiogroup with one row per item", () => {
    const view = renderView(() => (
      <Radio label="Size" items={ITEMS} defaultValue="md" />
    ));
    const group = view.firstElementChild as HTMLElement;
    expect(group.getAttribute("role")).toBe("radiogroup");
    expect(group.getAttribute("data-part")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("Size");
    expect(radios(view).map((radio) => radio.getAttribute("data-value"))).toEqual([
      "sm",
      "md",
      "lg",
    ]);
    expect(checked(view)).toEqual(["md"]);
    expect(radios(view).map((radio) => radio.tabIndex)).toEqual([-1, 0, -1]);
    expect(view.querySelectorAll('label[data-slot="label"]').length).toBe(3);
  });

  it("selects on a press and reports the value", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Radio label="Size" items={ITEMS} onChange={onChange} />);
    radios(view)[2]?.click();
    expect(onChange).toHaveBeenLastCalledWith("lg", expect.objectContaining({ reason: expect.any(String) }));
    expect(checked(view)).toEqual(["lg"]);
  });

  it("keeps a controlled selection", () => {
    const [value, setValue] = createSignal("sm");
    const onChange = vi.fn();
    const view = renderView(() => (
      <Radio label="Size" items={ITEMS} value={value()} onChange={onChange} />
    ));
    radios(view)[2]?.click();
    expect(onChange).toHaveBeenLastCalledWith("lg", expect.objectContaining({ reason: expect.any(String) }));
    expect(checked(view)).toEqual(["sm"]);
    setValue("lg");
    expect(checked(view)).toEqual(["lg"]);
  });

  it("moves, selects and focuses on the arrows", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <Radio label="Size" items={ITEMS} defaultValue="sm" onChange={onChange} />
    ));
    const group = view.firstElementChild as HTMLElement;
    key(group, "ArrowDown");
    expect(onChange).toHaveBeenLastCalledWith("md", expect.objectContaining({ reason: expect.any(String) }));
    expect(checked(view)).toEqual(["md"]);
    expect(document.activeElement?.getAttribute("data-value")).toBe("md");
    expect(radios(view).map((radio) => radio.tabIndex)).toEqual([-1, 0, -1]);
  });

  it("moves focus but not the value while readOnly", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <Radio label="Size" items={ITEMS} defaultValue="sm" readOnly onChange={onChange} />
    ));
    key(view.firstElementChild as Element, "ArrowDown");
    expect(checked(view)).toEqual(["sm"]);
    expect(document.activeElement?.getAttribute("data-value")).toBe("md");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("disables the group and every radio", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Radio label="Size" items={ITEMS} disabled onChange={onChange} />);
    expect((view.firstElementChild as Element).getAttribute("aria-disabled")).toBe("true");
    expect(radios(view).every((radio) => radio.tabIndex === -1)).toBe(true);
    radios(view)[0]?.click();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("renders the host's indicator and the item slots", () => {
    const view = renderView(() => (
      <Radio
        label="Size"
        items={[
          {
            value: "sm",
            label: "Small",
            description: "Compact",
            icon: [{ tag: "i", attrs: { "data-icon-glyph": "" } }],
          },
        ]}
        indicator={[{ tag: "i", attrs: { "data-glyph": "" } }]}
      />
    ));
    expect(view.querySelector("[data-part=indicator] [data-glyph]")).not.toBeNull();
    expect(view.querySelector("[data-icon] [data-icon-glyph]")).not.toBeNull();
    expect(view.querySelector("[data-description]")?.textContent).toBe("Compact");
  });

  it("keeps the hidden form carriers in step with the selection", () => {
    const view = renderView(() => (
      <Radio label="Size" items={ITEMS} name="size" defaultValue="sm" />
    ));
    const inputs = [...view.querySelectorAll<HTMLInputElement>("input")];
    expect(inputs.length).toBe(3);
    expect(inputs.map((input) => input.value)).toEqual(["sm", "md", "lg"]);
    expect(inputs.map((input) => input.checked)).toEqual([true, false, false]);
    radios(view)[1]?.click();
    expect(inputs.map((input) => input.checked)).toEqual([false, true, false]);
  });

  it("renders no carrier when the field is unnamed", () => {
    const view = renderView(() => <Radio label="Size" items={ITEMS} />);
    expect(view.querySelectorAll("input").length).toBe(0);
  });
});
