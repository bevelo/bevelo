// The Solid Combobox adapter: the primitive owns the query, the selection, the
// filter, the create row and the open transitions; Solid owns the portal,
// positioning, dismissals and focus.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Combobox } from "../src/combobox";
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

const inputOf = (root: HTMLElement): HTMLInputElement => {
  const found = root.querySelector<HTMLInputElement>('[data-slot="combobox-input"]');
  if (found === null) {
    throw new Error("no input");
  }
  return found;
};

const panel = (): HTMLElement | null => document.querySelector("[data-combobox-panel]");

const optionElements = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[data-combobox-panel] [role="option"]'),
];

const type = (input: HTMLInputElement, text: string): void => {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

const press = (element: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event;
};

const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
};

const outsidePress = (target: EventTarget): Event => {
  const event = new Event("pointerdown", { bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

describe("Solid Combobox", () => {
  it("renders the input contract and the selected label", () => {
    const view = renderView(() => (
      <Combobox options={fruit} defaultValue="apple" label="Fruit" />
    ));
    const root = view.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-slot")).toBe("combobox");
    expect(root.getAttribute("data-value")).toBe("apple");
    const input = inputOf(root);
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-autocomplete")).toBe("list");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(input.value).toBe("Apple");
    expect(panel()).toBeNull();
  });

  it("opens on typing, filters the rows and chooses with Enter", () => {
    const onChange = vi.fn();
    const onInput = vi.fn();
    const view = renderView(() => (
      <Combobox options={fruit} onChange={onChange} onInput={onInput} />
    ));
    const input = inputOf(view);
    type(input, "an");
    expect(panel()).not.toBeNull();
    expect(onInput).toHaveBeenLastCalledWith("an");
    expect(optionElements().map((row) => row.getAttribute("data-value"))).toEqual(["banana"]);
    press(input, "Enter");
    expect(onChange).toHaveBeenCalledWith(
      "banana",
      expect.objectContaining({ reason: "item-press" }),
    );
    expect(onInput).toHaveBeenLastCalledWith("Banana");
    expect(input.value).toBe("Banana");
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it("restores the selected label on Escape and on an outside press", () => {
    const view = renderView(() => <Combobox options={fruit} defaultValue="apple" />);
    const input = inputOf(view);
    type(input, "ban");
    expect(panel()).not.toBeNull();
    const escape = press(input, "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(panel()).toBeNull();
    expect(input.value).toBe("Apple");

    type(input, "ban");
    outsidePress(document.body);
    expect(panel()).toBeNull();
    expect(input.value).toBe("Apple");
  });

  it("declines a press on the input", () => {
    const view = renderView(() => <Combobox options={fruit} />);
    const input = inputOf(view);
    click(input);
    expect(panel()).not.toBeNull();
    outsidePress(input);
    expect(panel()).not.toBeNull();
  });

  it("offers a create row that reports onCreate before onChange", () => {
    const order: string[] = [];
    const view = renderView(() => (
      <Combobox
        options={fruit}
        create
        onCreate={(value) => order.push("create:" + value)}
        onChange={(value) => order.push("change:" + value)}
      />
    ));
    const input = inputOf(view);
    type(input, "dragonfruit");
    const create = document.querySelector<HTMLElement>('[data-part="create"]');
    expect(create?.getAttribute("data-slot")).toBe("combobox-create");
    expect(create?.textContent).toBe("Create \u201cdragonfruit\u201d");
    click(create as HTMLElement);
    expect(order).toEqual(["create:dragonfruit", "change:dragonfruit"]);
    expect(input.value).toBe("dragonfruit");
    expect(panel()).toBeNull();
  });

  it("shows the empty status when nothing matches", () => {
    const view = renderView(() => <Combobox options={fruit} />);
    const input = inputOf(view);
    type(input, "zzz");
    const empty = panel()?.querySelector("[data-empty]");
    expect(empty?.getAttribute("role")).toBe("status");
    expect(empty?.textContent).toBe("No results");
    expect(optionElements()).toHaveLength(0);
  });

  it("clears the value and the query, reporting the empty string", () => {
    const onChange = vi.fn();
    const onInput = vi.fn();
    const view = renderView(() => (
      <Combobox
        options={fruit}
        defaultValue="apple"
        clearable
        onChange={onChange}
        onInput={onInput}
      />
    ));
    const clear = view.querySelector<HTMLElement>('[data-part="clear"]');
    expect(clear?.getAttribute("data-slot")).toBe("combobox-clear");
    click(clear as HTMLElement);
    expect(onChange).toHaveBeenCalledWith(
      "",
      expect.objectContaining({ reason: "clear-press" }),
    );
    expect(onInput).toHaveBeenCalledWith("");
    expect(inputOf(view).value).toBe("");
    expect(document.activeElement).toBe(inputOf(view));
  });

  it("shows a controlled inputValue and reasserts it after typing", async () => {
    const onInput = vi.fn();
    const view = renderView(() => (
      <Combobox options={fruit} value="apple" inputValue="Ap" onInput={onInput} />
    ));
    const input = inputOf(view);
    expect(input.value).toBe("Ap");
    type(input, "App");
    expect(onInput).toHaveBeenLastCalledWith("App");
    // The host had its turn to pass the text back; a refused change is undone right after.
    await Promise.resolve();
    expect(input.value).toBe("Ap");
  });

  it("renders the trigger and the visible label", () => {
    const view = renderView(() => (
      <Combobox options={fruit} label="Fruit" showLabel trigger />
    ));
    const root = view.firstElementChild as HTMLElement;
    const label = root.querySelector("label");
    expect(label?.getAttribute("data-slot")).toBe("combobox-label");
    expect(label?.textContent).toBe("Fruit");
    const input = inputOf(root);
    expect(label?.getAttribute("for")).toBe(input.id);
    const trigger = root.querySelector<HTMLElement>('[data-part="trigger"]');
    expect(trigger?.getAttribute("data-slot")).toBe("combobox-trigger");
    click(trigger as HTMLElement);
    expect(panel()).not.toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it("follows a controlled open", () => {
    const onOpenChange = vi.fn();
    const [open, setOpen] = createSignal(false);
    const view = renderView(() => (
      <Combobox options={fruit} open={open()} onOpenChange={onOpenChange} />
    ));
    click(inputOf(view));
    expect(onOpenChange).toHaveBeenCalledWith(
      true,
      expect.objectContaining({ reason: "imperative" }),
    );
    expect(panel()).toBeNull();
    setOpen(true);
    expect(panel()).not.toBeNull();
  });

  it("passes host class and data attributes to the root", () => {
    const view = renderView(() => (
      <Combobox options={fruit} class="mine" data-testid="combo" />
    ));
    const root = view.firstElementChild as HTMLElement;
    expect(root.className).toBe("mine");
    expect(root.getAttribute("data-testid")).toBe("combo");
  });
});
