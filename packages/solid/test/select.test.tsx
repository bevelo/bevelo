// The Solid Select adapter: the primitive owns the trigger's state, the panel's
// transitions, the option model and the ids; Solid owns the portal, positioning,
// dismissals and focus.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Select } from "../src/select";
import type { ListboxOption } from "@bevelo/core";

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

const fruit: ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
  { value: "date", label: "Date", disabled: true },
];

const triggerOf = (root: HTMLElement): HTMLButtonElement => {
  const found = root.querySelector<HTMLButtonElement>('[data-part="button"]');
  if (found === null) {
    throw new Error("no trigger");
  }
  return found;
};

const panel = (): HTMLElement | null => document.querySelector("[data-select-panel]");

const optionElements = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[data-select-panel] [role="option"]'),
];

const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
};

const press = (element: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event;
};

const outsidePress = (target: EventTarget): Event => {
  const event = new Event("pointerdown", { bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

describe("Solid Select", () => {
  it("renders a closed trigger with the selection contract", () => {
    const view = renderView(() => <Select options={fruit} label="Fruit" />);
    const root = view.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-slot")).toBe("select");
    expect(root.getAttribute("data-state")).toBe("closed");
    const trigger = triggerOf(root);
    expect(trigger.getAttribute("role")).toBe("combobox");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.hasAttribute("aria-controls")).toBe(false);
    expect(trigger.querySelector('[data-slot="select-value"]')?.textContent).toBe("Select");
    expect(panel()).toBeNull();
  });

  it("opens into the layer root and selects on a click, returning focus", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Select options={fruit} onChange={onChange} />);
    const trigger = triggerOf(view);
    click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(panel()).not.toBeNull();
    expect(optionElements()).toHaveLength(4);
    expect(optionElements()[0]?.getAttribute("data-slot")).toBe("select-item");

    click(optionElements()[1] as HTMLElement);
    expect(onChange).toHaveBeenCalledWith("banana", expect.objectContaining({ reason: "item-press" }));
    expect(panel()).toBeNull();
    expect(trigger.querySelector('[data-slot="select-value"]')?.textContent).toBe("Banana");
    expect(document.activeElement).toBe(trigger);
  });

  it("opens with the keyboard and selects the active row with Enter", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Select options={fruit} onChange={onChange} />);
    const trigger = triggerOf(view);
    press(trigger, "ArrowDown");
    expect(panel()).not.toBeNull();
    // Focus moves to the first option; the keys go on from there.
    press(document.activeElement as Element, "ArrowDown");
    press(document.activeElement as Element, "Enter");
    expect(onChange).toHaveBeenCalledWith("banana", expect.objectContaining({ reason: "item-press" }));
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes on Escape with focus and on an outside press without it", () => {
    const view = renderView(() => <Select options={fruit} defaultValue="apple" />);
    const trigger = triggerOf(view);
    click(trigger);
    const escape = press(trigger, "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger);

    click(trigger);
    const outside = document.createElement("button");
    document.body.append(outside);
    outsidePress(outside);
    expect(panel()).toBeNull();
    expect(trigger.querySelector('[data-slot="select-value"]')?.textContent).toBe("Apple");
  });

  it("declines a press on the trigger", () => {
    const view = renderView(() => <Select options={fruit} />);
    const trigger = triggerOf(view);
    click(trigger);
    outsidePress(trigger);
    expect(panel()).not.toBeNull();
  });

  it("keeps a controlled value and reports the clear as null", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <Select options={fruit} value="apple" clearable onChange={onChange} />
    ));
    const trigger = triggerOf(view);
    const clear = trigger.parentElement?.querySelector<HTMLElement>("[data-clear]");
    expect(clear?.getAttribute("data-slot")).toBe("select-clear");
    click(clear as HTMLElement);
    expect(onChange).toHaveBeenCalledWith(null, expect.objectContaining({ reason: "clear-press" }));
    expect(trigger.querySelector('[data-slot="select-value"]')?.textContent).toBe("Apple");
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("filters the rows from the search field", () => {
    const view = renderView(() => <Select options={fruit} searchable />);
    const trigger = triggerOf(view);
    click(trigger);
    const input = document.querySelector<HTMLInputElement>('[data-slot="select-input"]');
    expect(input?.getAttribute("role")).toBe("combobox");
    if (input !== null) {
      input.value = "an";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    expect(optionElements().map((row) => row.getAttribute("data-value"))).toEqual(["banana"]);
  });

  it("renders the select-all row and toggles every covered row", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <Select options={fruit} multiple selectAll onChange={onChange} />
    ));
    click(triggerOf(view));
    const all = document.querySelector<HTMLElement>('[data-part="all"]');
    expect(all?.getAttribute("aria-checked")).toBe("false");
    click(all as HTMLElement);
    expect(onChange).toHaveBeenCalledWith(["apple", "banana", "cherry"], expect.anything());
    expect(panel()).not.toBeNull();
    expect(all?.getAttribute("aria-checked")).toBe("true");
  });

  it("follows a controlled open", () => {
    const onOpenChange = vi.fn();
    const [open, setOpen] = createSignal(false);
    const view = renderView(() => (
      <Select options={fruit} open={open()} onOpenChange={onOpenChange} />
    ));
    click(triggerOf(view));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(panel()).toBeNull();
    setOpen(true);
    expect(panel()).not.toBeNull();
  });

  it("passes host class and data attributes to the root", () => {
    const view = renderView(() => (
      <Select options={fruit} class="mine" data-testid="pick" />
    ));
    const root = view.firstElementChild as HTMLElement;
    expect(root.className).toBe("mine");
    expect(root.getAttribute("data-testid")).toBe("pick");
  });
});
