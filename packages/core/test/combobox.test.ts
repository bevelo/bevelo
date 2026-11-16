import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { combobox } from "../src/components/combobox";
import type { ListboxOption } from "../src/components/listbox";
import { flush } from "../src/signal";

type Options = Parameters<typeof combobox>[0];
type Instance = ReturnType<typeof combobox>;

const fruit: ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
  { value: "date", label: "Date", disabled: true },
];

let instances: Instance[] = [];

function mount(options: Options = {}): Instance {
  const instance = combobox({ options: fruit, ...options });
  instances.push(instance);
  document.body.append(instance.element);
  return instance;
}

function inputOf(instance: Instance): HTMLInputElement {
  const element = instance.element.querySelector("input[role=combobox]");
  if (!(element instanceof HTMLInputElement)) {
    throw new Error("combobox has no input");
  }
  return element;
}

function last(): Instance {
  const instance = instances[instances.length - 1];
  if (instance === undefined) {
    throw new Error("nothing mounted");
  }
  return instance;
}

function panel(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-combobox-panel]");
}

function optionElements(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-combobox-panel] [role="option"]')];
}

function type(text: string): void {
  const input = inputOf(last());
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
}

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  inputOf(last()).dispatchEvent(event);
  flush();
  return event;
}

function click(element: Element): void {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flush();
}

function pointer(target: EventTarget): PointerEvent {
  const event = new PointerEvent("pointerdown", {
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  flush();
  return event;
}

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
  document.body.innerHTML = "";
});

describe("combobox rendering", () => {
  it("renders a closed combobox input with the list autocomplete contract", () => {
    const instance = mount();
    const input = inputOf(instance);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(input.getAttribute("type")).toBe("text");
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(input.getAttribute("aria-autocomplete")).toBe("list");
    // The listbox is created on open, so a closed combobox must not reference it.
    expect(input.hasAttribute("aria-controls")).toBe(false);
    expect(input.value).toBe("");
    expect(panel()).toBeNull();
  });

  it("puts the label on the input's accessible name", () => {
    const instance = mount({ label: "Fruit" });
    expect(inputOf(instance).getAttribute("aria-label")).toBe("Fruit");
  });

  it("shows the defaultValue's label in the input", () => {
    const instance = mount({ defaultValue: "banana" });
    expect(inputOf(instance).value).toBe("Banana");
    expect(instance.api.value()).toBe("banana");
  });

  it("shows the controlled value's label", () => {
    const instance = mount({ value: "cherry" });
    expect(inputOf(instance).value).toBe("Cherry");
  });

  it("follows a change to the controlled value", () => {
    const instance = mount({ value: "apple" });
    expect(inputOf(instance).value).toBe("Apple");
    instance.update({ options: fruit, value: "banana" });
    flush();
    expect(inputOf(instance).value).toBe("Banana");
    expect(instance.element.getAttribute("data-value")).toBe("banana");
  });

  it("renders the panel under the layer root with a listbox", () => {
    const instance = mount({ defaultOpen: true });
    const host = panel();
    expect(host).not.toBeNull();
    expect(host?.parentElement?.hasAttribute("data-ui-kit-layer-root")).toBe(true);
    expect(host?.style.position).toBe("fixed");
    expect(host?.getAttribute("data-placement")).toBe("bottom");
    const list = document.querySelector<HTMLElement>('[data-combobox-panel] [role="listbox"]');
    expect(list).not.toBeNull();
    expect(inputOf(instance).getAttribute("aria-expanded")).toBe("true");
    expect(inputOf(instance).getAttribute("aria-controls")).toBe(list?.id);
    expect(optionElements()).toHaveLength(4);
  });
});

describe("combobox filtering", () => {
  it("filters case-insensitively on a label substring by default", () => {
    mount();
    type("AN");
    const labels = optionElements().map((option) => option.textContent);
    expect(labels).toEqual(["Banana"]);
  });

  it("opens as soon as the user types", () => {
    mount();
    expect(panel()).toBeNull();
    type("a");
    expect(panel()).not.toBeNull();
    expect(inputOf(last()).getAttribute("aria-expanded")).toBe("true");
  });

  it("uses a custom filter when one is given", () => {
    const filter = vi.fn((option: ListboxOption, query: string) => option.value.startsWith(query));
    mount({ filter });
    type("b");
    expect(filter).toHaveBeenCalled();
    expect(optionElements().map((option) => option.textContent)).toEqual(["Banana"]);
  });

  it("passes the trimmed query to the filter", () => {
    const filter = vi.fn(() => true);
    mount({ filter });
    type("  ap  ");
    expect(filter).toHaveBeenCalledWith(expect.objectContaining({ value: "apple" }), "ap");
  });

  it("does not call the filter for an empty query", () => {
    const filter = vi.fn(() => true);
    mount({ filter });
    click(inputOf(last()));
    expect(filter).not.toHaveBeenCalled();
  });

  it("folds accents in the default filter", () => {
    mount({ options: [{ value: "cafe", label: "Café" }, { value: "tea", label: "Tea" }] });
    type("cafe");
    expect(optionElements().map((option) => option.textContent)).toEqual(["Café"]);
  });

  it("shows a status message when nothing matches", () => {
    mount();
    type("zzz");
    expect(optionElements()).toHaveLength(0);
    const status = document.querySelector<HTMLElement>('[data-combobox-panel] [role="status"]');
    expect(status?.textContent).toBe("No results");
  });

  it("reopens showing every option after a selection", () => {
    const instance = mount({ defaultValue: "banana" });
    flush();
    click(inputOf(instance));
    expect(optionElements()).toHaveLength(4);
  });
});

describe("combobox keyboard and selection", () => {
  it("moves the active option with ArrowDown and ArrowUp", () => {
    const instance = mount();
    press("ArrowDown");
    const rows = optionElements();
    expect(inputOf(instance).getAttribute("aria-activedescendant")).toBe(rows[0]?.id);
    press("ArrowDown");
    expect(inputOf(instance).getAttribute("aria-activedescendant")).toBe(rows[1]?.id);
    press("ArrowUp");
    expect(inputOf(instance).getAttribute("aria-activedescendant")).toBe(rows[0]?.id);
  });

  it("opens with ArrowUp on the last usable option", () => {
    const instance = mount();
    press("ArrowUp");
    const rows = optionElements();
    expect(panel()).not.toBeNull();
    // "Date" is disabled, so the last usable row is "Cherry".
    expect(inputOf(instance).getAttribute("aria-activedescendant")).toBe(rows[2]?.id);
  });

  it("selects the active option with Enter and keeps focus", () => {
    const onValueChange = vi.fn();
    const onInputChange = vi.fn();
    const instance = mount({ onValueChange, onInputChange });
    inputOf(instance).focus();
    type("ban");
    press("Enter");
    expect(onValueChange).toHaveBeenLastCalledWith("banana");
    expect(onInputChange).toHaveBeenLastCalledWith("Banana");
    expect(inputOf(instance).value).toBe("Banana");
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(inputOf(instance));
    expect(instance.api.value()).toBe("banana");
  });

  it("reports each typed value through onInputChange", () => {
    const onInputChange = vi.fn();
    mount({ onInputChange });
    type("a");
    type("ap");
    expect(onInputChange.mock.calls).toEqual([["a"], ["ap"]]);
  });

  it("reverts a cancelled edit on Escape", () => {
    const instance = mount({ defaultValue: "banana" });
    type("app");
    expect(inputOf(instance).value).toBe("app");
    press("Escape");
    expect(panel()).toBeNull();
    expect(inputOf(instance).value).toBe("Banana");
    expect(instance.api.value()).toBe("banana");
  });

  it("moves to the ends with Home and End", () => {
    const instance = mount();
    press("ArrowDown");
    const rows = optionElements();
    press("End");
    expect(inputOf(instance).getAttribute("aria-activedescendant")).toBe(rows[2]?.id);
    press("Home");
    expect(inputOf(instance).getAttribute("aria-activedescendant")).toBe(rows[0]?.id);
  });

  it("does nothing on Enter when the filter has no match", () => {
    const onValueChange = vi.fn();
    mount({ onValueChange });
    type("zzz");
    press("Enter");
    expect(onValueChange).not.toHaveBeenCalled();
    expect(panel()).not.toBeNull();
  });

  it("selects on a click without moving focus off the input", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    inputOf(instance).focus();
    click(inputOf(instance));
    optionElements()[2]?.click();
    flush();
    expect(onValueChange).toHaveBeenLastCalledWith("cherry");
    expect(inputOf(instance).value).toBe("Cherry");
    expect(document.activeElement).toBe(inputOf(instance));
    expect(panel()).toBeNull();
  });

  it("does not choose a disabled option", () => {
    const onValueChange = vi.fn();
    mount({ onValueChange });
    click(inputOf(last()));
    optionElements()[3]?.click();
    flush();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(panel()).not.toBeNull();
  });
});

describe("combobox dismissal", () => {
  it("closes on an outside press and restores the selected label", () => {
    const instance = mount({ defaultValue: "apple" });
    type("che");
    expect(panel()).not.toBeNull();
    pointer(document.body);
    expect(panel()).toBeNull();
    expect(inputOf(instance).value).toBe("Apple");
  });

  it("declines a press on the input", () => {
    const instance = mount();
    click(inputOf(instance));
    expect(panel()).not.toBeNull();
    pointer(inputOf(instance));
    expect(panel()).not.toBeNull();
  });

  it("opens on a click when closed and stays open on a second click", () => {
    const instance = mount();
    click(inputOf(instance));
    expect(panel()).not.toBeNull();
    click(inputOf(instance));
    expect(panel()).not.toBeNull();
  });
});

describe("combobox controlled and disabled behaviour", () => {
  it("shows and filters a controlled inputValue", () => {
    const onInputChange = vi.fn();
    const instance = mount({ inputValue: "an", onInputChange });
    flush();
    expect(inputOf(instance).value).toBe("an");
    type("zzz");
    expect(onInputChange).toHaveBeenLastCalledWith("zzz");
    // The host controls the text, so the field goes back to the prop value.
    expect(inputOf(instance).value).toBe("an");
    expect(optionElements().map((option) => option.textContent)).toEqual(["Banana"]);
  });

  it("disables the input and refuses every interaction", () => {
    const onValueChange = vi.fn();
    const onInputChange = vi.fn();
    const instance = mount({ disabled: true, onValueChange, onInputChange });
    expect(inputOf(instance).hasAttribute("disabled")).toBe(true);
    type("a");
    press("ArrowDown");
    click(inputOf(instance));
    expect(panel()).toBeNull();
    expect(onInputChange).not.toHaveBeenCalled();
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("honours a controlled open prop", () => {
    const instance = mount({ open: true });
    expect(panel()).not.toBeNull();
    instance.update({ options: fruit, open: false });
    flush();
    expect(panel()).toBeNull();
    expect(instance.api.isOpen()).toBe(false);
  });
});

describe("combobox api and lifecycle", () => {
  it("opens, closes and chooses through the api", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    instance.api.open();
    flush();
    expect(instance.api.isOpen()).toBe(true);
    instance.api.choose("cherry");
    flush();
    expect(onValueChange).toHaveBeenLastCalledWith("cherry");
    expect(instance.api.inputValue()).toBe("Cherry");
    instance.api.open();
    flush();
    instance.api.close();
    flush();
    expect(instance.api.isOpen()).toBe(false);
  });

  it("removes the portalled panel and stops responding after dispose", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultOpen: true, onValueChange });
    expect(panel()).not.toBeNull();
    instance.dispose();
    flush();
    expect(panel()).toBeNull();
    type("app");
    press("ArrowDown");
    press("Enter");
    expect(onValueChange).not.toHaveBeenCalled();
  });
});
