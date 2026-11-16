import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  autocomplete,
  defaultAutocompleteFilter,
  filterOptions,
} from "../src/components/autocomplete";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof autocomplete>;

const instances: Instance[] = [];

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof autocomplete>[0] = {}): Instance {
  const instance = autocomplete(options);
  instances.push(instance);
  document.body.append(instance.element);
  return instance;
}

const SUGGESTIONS = ["Apple", "Apricot", "Banana", "Blueberry"];

function field(): HTMLInputElement {
  const element = document.querySelector<HTMLInputElement>('input[role="combobox"]');
  if (!element) {
    throw new Error("the autocomplete rendered no combobox");
  }
  return element;
}

function popup(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-part="popup"]');
}

function listbox(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="listbox"]');
}

function options(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')];
}

function optionTexts(): string[] {
  return options().map((option) => option.textContent ?? "");
}

function key(name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  field().dispatchEvent(event);
  return event;
}

function type(value: string): void {
  const element = field();
  element.value = value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
}

describe("autocomplete filtering", () => {
  it("matches substrings case-insensitively and everything for an empty query", () => {
    expect(filterOptions(SUGGESTIONS, "ap")).toEqual(["Apple", "Apricot"]);
    expect(filterOptions(SUGGESTIONS, "  ")).toEqual(SUGGESTIONS);
    expect(filterOptions(SUGGESTIONS, "zzz")).toEqual([]);
  });

  it("folds accents in the default match", () => {
    expect(filterOptions(["Café", "Tea"], "cafe")).toEqual(["Café"]);
    expect(defaultAutocompleteFilter("Café", "caf")).toBe(true);
  });

  it("uses a custom filter when one is given", () => {
    const prefix = (option: string, query: string) => option.startsWith(query);
    expect(filterOptions(SUGGESTIONS, "Ap", prefix)).toEqual(["Apple", "Apricot"]);
    expect(defaultAutocompleteFilter("Banana", "nan")).toBe(true);
  });
});

describe("autocomplete rendering", () => {
  it("renders a closed combobox whose popup is hidden", () => {
    mount({ label: "Fruit", options: SUGGESTIONS });
    flush();
    const element = field();
    expect(element.getAttribute("role")).toBe("combobox");
    expect(element.getAttribute("aria-label")).toBe("Fruit");
    expect(element.getAttribute("aria-expanded")).toBe("false");
    expect(element.getAttribute("aria-autocomplete")).toBe("list");
    const controls = element.getAttribute("aria-controls") ?? "";
    expect(document.getElementById(controls)).toBe(popup());
    expect(popup()?.hasAttribute("hidden")).toBe(true);
    expect(listbox()).toBeNull();
  });

  it("opens on focus and lists every suggestion", () => {
    mount({ label: "Fruit", options: SUGGESTIONS });
    flush();
    field().focus();
    flush();
    expect(field().getAttribute("aria-expanded")).toBe("true");
    expect(popup()?.hasAttribute("hidden")).toBe(false);
    expect(optionTexts()).toEqual(SUGGESTIONS);
  });

  it("seeds the field from defaultValue", () => {
    const instance = mount({ defaultValue: "Banana", options: SUGGESTIONS });
    flush();
    expect(field().value).toBe("Banana");
    expect(instance.api.value()).toBe("Banana");
  });

  it("filters as the user types and reports the query", () => {
    const onQueryChange = vi.fn();
    const instance = mount({ options: SUGGESTIONS, onQueryChange });
    flush();
    type("apr");
    expect(onQueryChange).toHaveBeenCalledWith("apr");
    expect(optionTexts()).toEqual(["Apricot"]);
    expect(instance.api.text()).toBe("apr");
  });

  it("uses a custom filter through the prop", () => {
    mount({ options: SUGGESTIONS, filter: (option, query) => option.startsWith(query) });
    flush();
    type("Ap");
    expect(optionTexts()).toEqual(["Apple", "Apricot"]);
    type("p");
    expect(optionTexts()).toEqual([]);
  });

  it("shows a Loading status instead of suggestions", () => {
    mount({ options: SUGGESTIONS, loading: true, defaultValue: "x" });
    flush();
    field().focus();
    flush();
    const status = document.querySelector('[role="status"]');
    expect(status?.textContent).toBe("Loading");
    expect(options()).toHaveLength(0);
  });

  it("shows an empty status when nothing matches", () => {
    mount({ options: SUGGESTIONS });
    flush();
    type("zzz");
    const status = document.querySelector('[role="status"]');
    expect(status?.textContent).toBe("No suggestions");
    expect(options()).toHaveLength(0);
    expect(field().hasAttribute("aria-activedescendant")).toBe(false);
  });

  it("disables typing, opening and options", () => {
    mount({ options: SUGGESTIONS, disabled: true });
    flush();
    const element = field();
    expect(element.disabled).toBe(true);
    expect(element.getAttribute("aria-disabled")).toBe("true");
    element.focus();
    key("ArrowDown");
    flush();
    expect(popup()?.hasAttribute("hidden")).toBe(true);
    expect(options()).toHaveLength(0);
  });
});

describe("autocomplete keyboard", () => {
  it("moves the active suggestion with the arrows and publishes it through aria-activedescendant", () => {
    mount({ options: SUGGESTIONS });
    flush();
    key("ArrowDown");
    flush();
    expect(field().getAttribute("aria-expanded")).toBe("true");
    const selected = options().filter((option) => option.getAttribute("aria-selected") === "true");
    expect(selected).toHaveLength(1);
    expect(selected[0]?.textContent).toBe("Apple");
    expect(field().getAttribute("aria-activedescendant")).toBe(selected[0]?.id);

    key("ArrowDown");
    flush();
    const next = document.querySelector('[role="option"][data-active]');
    expect(next?.textContent).toBe("Apricot");
  });

  it("stops at the ends and supports Home and End", () => {
    mount({ options: SUGGESTIONS });
    flush();
    key("ArrowUp");
    flush();
    expect(document.querySelector('[role="option"][data-active]')?.textContent).toBe("Blueberry");
    key("Home");
    flush();
    expect(document.querySelector('[role="option"][data-active]')?.textContent).toBe("Apple");
    key("ArrowUp");
    flush();
    expect(document.querySelector('[role="option"][data-active]')?.textContent).toBe("Apple");
    key("End");
    flush();
    expect(document.querySelector('[role="option"][data-active]')?.textContent).toBe("Blueberry");
  });

  it("commits the active suggestion on Enter and fills the field with it", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: SUGGESTIONS, onValueChange });
    flush();
    key("ArrowDown");
    key("ArrowDown");
    flush();
    key("Enter");
    flush();
    expect(onValueChange).toHaveBeenCalledWith("Apricot");
    expect(instance.api.value()).toBe("Apricot");
    expect(field().value).toBe("Apricot");
    expect(popup()?.hasAttribute("hidden")).toBe(true);
  });

  it("closes on Escape without committing", () => {
    const onValueChange = vi.fn();
    mount({ options: SUGGESTIONS, defaultValue: "Apple", onValueChange });
    flush();
    type("Ap");
    key("Escape");
    flush();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(popup()?.hasAttribute("hidden")).toBe(true);
    expect(field().getAttribute("aria-expanded")).toBe("false");
  });

  it("reopens with the full list after a choice instead of filtering by the value", () => {
    mount({ options: SUGGESTIONS });
    flush();
    type("ban");
    options()[0]?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    flush();
    expect(field().value).toBe("Banana");
    key("ArrowDown");
    flush();
    expect(optionTexts()).toEqual(SUGGESTIONS);
  });
});

describe("autocomplete pointer and state", () => {
  it("commits a clicked suggestion", () => {
    const onValueChange = vi.fn();
    mount({ options: SUGGESTIONS, onValueChange });
    flush();
    type("blue");
    options()[0]?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    flush();
    expect(onValueChange).toHaveBeenCalledWith("Blueberry");
    expect(field().value).toBe("Blueberry");
  });

  it("does not blur the field on a popup press", () => {
    mount({ options: SUGGESTIONS });
    flush();
    field().focus();
    flush();
    const press = new Event("pointerdown", { bubbles: true, cancelable: true });
    popup()?.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
  });

  it("closes when focus leaves the field", () => {
    mount({ options: SUGGESTIONS });
    flush();
    field().focus();
    flush();
    expect(popup()?.hasAttribute("hidden")).toBe(false);
    field().dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    flush();
    expect(popup()?.hasAttribute("hidden")).toBe(true);
  });

  it("lets a controlled value prop win over a selection", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: "Apple", options: SUGGESTIONS, onValueChange });
    flush();
    expect(instance.api.value()).toBe("Apple");
    type("ban");
    options()[0]?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    flush();
    expect(onValueChange).toHaveBeenCalledWith("Banana");
    // The value is the host's: it has not accepted the choice, so api.value()
    // still reports its prop. The text is the component's, so the field shows
    // what the user picked.
    expect(instance.api.value()).toBe("Apple");
    expect(field().value).toBe("Banana");
    instance.update({ value: "Banana", options: SUGGESTIONS, onValueChange });
    flush();
    expect(instance.api.value()).toBe("Banana");
    expect(field().value).toBe("Banana");
  });

  it("drives the text from a controlled query and reports typing", () => {
    const onQueryChange = vi.fn();
    const instance = mount({ query: "ap", options: SUGGESTIONS, onQueryChange });
    flush();
    field().focus();
    flush();
    expect(optionTexts()).toEqual(["Apple", "Apricot"]);
    type("ban");
    expect(onQueryChange).toHaveBeenCalledWith("ban");
    // The prop still says "ap"; the host owns the text.
    expect(instance.api.text()).toBe("ap");
    expect(optionTexts()).toEqual(["Apple", "Apricot"]);
  });

  it("commits through the api and clears the highlight", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: SUGGESTIONS, onValueChange });
    flush();
    instance.api.setValue("Banana");
    flush();
    expect(onValueChange).toHaveBeenCalledWith("Banana");
    expect(instance.api.value()).toBe("Banana");
    expect(document.querySelector('[role="option"][data-active]')).toBeNull();
  });

  it("stops responding after dispose", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: SUGGESTIONS, onValueChange });
    flush();
    instance.dispose();
    type("ap");
    key("Enter");
    flush();
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("leaves Home and End to the text caret while the popup is closed", () => {
    mount({ label: "Fruit", options: SUGGESTIONS });
    flush();
    expect(popup()?.hasAttribute("hidden")).toBe(true);

    const home = key("Home");
    flush();
    expect(home.defaultPrevented).toBe(false);
    expect(popup()?.hasAttribute("hidden")).toBe(true);
    expect(field().getAttribute("aria-expanded")).toBe("false");
    expect(options()).toHaveLength(0);

    const end = key("End");
    flush();
    expect(end.defaultPrevented).toBe(false);
    expect(field().getAttribute("aria-expanded")).toBe("false");
    expect(field().hasAttribute("aria-activedescendant")).toBe(false);
  });

  it("moves the active option with Home and End while the popup is open", () => {
    mount({ options: SUGGESTIONS });
    flush();
    field().focus();
    flush();
    key("ArrowDown");
    flush();

    const end = key("End");
    flush();
    expect(end.defaultPrevented).toBe(true);
    expect(document.querySelector('[role="option"][data-active]')?.textContent).toBe("Blueberry");

    const home = key("Home");
    flush();
    expect(home.defaultPrevented).toBe(true);
    expect(document.querySelector('[role="option"][data-active]')?.textContent).toBe("Apple");
  });

  it("keeps the combobox relationship accessible", () => {
    mount({ label: "Fruit", options: SUGGESTIONS });
    flush();
    field().focus();
    flush();
    const controls = field().getAttribute("aria-controls") ?? "";
    expect(document.getElementById(controls)).not.toBeNull();
    expect(field().getAttribute("aria-expanded")).toBe("true");
    expect(listbox()).not.toBeNull();
    expect(listbox()?.querySelectorAll('[role="option"]').length).toBe(SUGGESTIONS.length);
  });
});
