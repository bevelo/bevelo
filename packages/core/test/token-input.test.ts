import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  filterSuggestions,
  tokenIdFor,
  tokenInput,
} from "../src/components/token-input";
import type { Token } from "../src/components/token-input";
import { flush } from "../src/signal";

type Options = Parameters<typeof tokenInput>[0];
type Instance = ReturnType<typeof tokenInput>;

const settle = () => flush();

let instances: Instance[] = [];

function mount(options: Options = {}): Instance {
  const instance = tokenInput(options);
  document.body.append(instance.element);
  instances.push(instance);
  settle();
  return instance;
}

/**
 * A live host: every onTokensChange is applied to the props, which is the
 * contract the component is written against (the host owns the list).
 */
function mountLive(options: Options = {}): {
  instance: Instance;
  changes: (readonly Token[])[];
} {
  const changes: (readonly Token[])[] = [];
  let instance: Instance;
  // A named handler so it survives the update below: update() re-fills every
  // prop it is not given, and the host's list is what this helper maintains.
  const onTokensChange = (tokens: readonly Token[]): void => {
    changes.push(tokens);
    instance.update({ ...options, tokens, onTokensChange });
    options.onTokensChange?.(tokens);
  };
  instance = tokenInput({ ...options, onTokensChange });
  document.body.append(instance.element);
  instances.push(instance);
  settle();
  return { instance, changes };
}

function field(instance: Instance): HTMLInputElement {
  const input = instance.element.querySelector<HTMLInputElement>("[data-field]");
  if (!input) {
    throw new Error("no input");
  }
  return input;
}

function chips(instance: Instance): HTMLElement[] {
  return [...instance.element.querySelectorAll<HTMLElement>("[data-token]")];
}

function type(instance: Instance, text: string): void {
  const input = field(instance);
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  settle();
}

function key(element: Element, name: string): void {
  element.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
  );
  settle();
}

function removeButton(instance: Instance, label: string): HTMLElement {
  const button = instance.element.querySelector<HTMLElement>(`[aria-label="Remove ${label}"]`);
  if (!button) {
    throw new Error(`no remove button for ${label}`);
  }
  return button;
}

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
  document.body.innerHTML = "";
});

describe("token helpers", () => {
  it("filters suggestions by a case-insensitive substring", () => {
    expect(filterSuggestions(["Apple", "Apricot", "Banana"], "ap")).toEqual([
      "Apple",
      "Apricot",
    ]);
    expect(filterSuggestions(["Apple", "Banana"], "AN")).toEqual(["Banana"]);
    expect(filterSuggestions(["Apple"], "")).toEqual([]);
    expect(filterSuggestions(["Apple"], "   ")).toEqual([]);
  });

  it("derives a unique id from a label", () => {
    expect(tokenIdFor([], "New York")).toBe("new-york");
    expect(tokenIdFor([{ id: "new-york", label: "New York" }], "New York")).toBe("new-york-2");
    expect(tokenIdFor([], "!!!")).toBe("token");
  });
});

describe("token-input rendering", () => {
  it("renders a labelled group with chips and one input", () => {
    const instance = mount({
      tokens: [
        { id: "a", label: "Alpha" },
        { id: "b", label: "Beta" },
      ],
    });
    const group = instance.element;
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("Tokens");
    const chipElements = chips(instance);
    expect(chipElements).toHaveLength(2);
    expect(chipElements[0]?.textContent).toBe("Alpha\u00d7");
    expect(removeButton(instance, "Alpha").getAttribute("aria-label")).toBe("Remove Alpha");
    expect(instance.element.querySelectorAll("input")).toHaveLength(1);
    expect(field(instance).getAttribute("role")).toBeNull();
  });

  it("takes its accessible name and placeholder from props", () => {
    const instance = mount({ label: "Recipients", placeholder: "Add an email" });
    expect(instance.element.getAttribute("aria-label")).toBe("Recipients");
    expect(field(instance).getAttribute("aria-label")).toBe("Recipients");
    expect(field(instance).getAttribute("placeholder")).toBe("Add an email");
  });

  it("becomes a combobox with a listbox when suggestions exist", () => {
    const instance = mount({ suggestions: ["Apple", "Apricot"] });
    const input = field(instance);
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(input.getAttribute("aria-autocomplete")).toBe("list");
    // The listbox exists only while it is open; the reference follows it.
    expect(input.hasAttribute("aria-controls")).toBe(false);
    expect(instance.element.querySelector('[role="listbox"]')).toBeNull();

    type(instance, "app");
    expect(input.getAttribute("aria-expanded")).toBe("true");
    const listbox = instance.element.querySelector('[role="listbox"]');
    expect(input.getAttribute("aria-controls")).toBe(listbox?.id);
    expect(listbox?.getAttribute("aria-label")).toBe("Tokens suggestions");
    const options = [...instance.element.querySelectorAll('[role="option"]')];
    expect(options.map((option) => option.textContent)).toEqual(["Apple"]);
  });
});

describe("token-input committing", () => {
  it("adds the typed text on Enter and clears the input", () => {
    const onInputValueChange = vi.fn();
    const onQueryChange = vi.fn();
    const { instance, changes } = mountLive({ onInputValueChange, onQueryChange });
    type(instance, "Beta");
    key(field(instance), "Enter");
    expect(changes.at(-1)).toEqual([{ id: "beta", label: "Beta" }]);
    expect(onInputValueChange).toHaveBeenLastCalledWith("");
    expect(onQueryChange).toHaveBeenLastCalledWith("");
    expect(field(instance).value).toBe("");
    expect(chips(instance).map((chip) => chip.textContent)).toEqual(["Beta\u00d7"]);
  });

  it("adds the typed text on a comma", () => {
    const { instance, changes } = mountLive();
    type(instance, "Gamma");
    key(field(instance), ",");
    expect(changes.at(-1)).toEqual([{ id: "gamma", label: "Gamma" }]);
  });

  it("does nothing for an empty input", () => {
    const { instance, changes } = mountLive();
    key(field(instance), "Enter");
    key(field(instance), ",");
    expect(changes).toHaveLength(0);
  });

  it("ignores a duplicate label", () => {
    const { instance, changes } = mountLive({ tokens: [{ id: "alpha", label: "Alpha" }] });
    type(instance, "  alpha  ");
    key(field(instance), "Enter");
    expect(changes).toHaveLength(0);
    expect(chips(instance)).toHaveLength(1);
  });

  it("trims the typed text", () => {
    const { instance, changes } = mountLive();
    type(instance, "  Delta  ");
    key(field(instance), "Enter");
    expect(changes.at(-1)).toEqual([{ id: "delta", label: "Delta" }]);
  });

  it("adds the highlighted suggestion on Enter", () => {
    const { instance, changes } = mountLive({ suggestions: ["Apple", "Apricot"] });
    type(instance, "ap");
    key(field(instance), "ArrowDown");
    key(field(instance), "Enter");
    expect(changes.at(-1)).toEqual([{ id: "apple", label: "Apple" }]);
  });

  it("adds a suggestion on a pointer press", () => {
    const { instance, changes } = mountLive({ suggestions: ["Apple", "Banana"] });
    type(instance, "ban");
    const option = instance.element.querySelector('[role="option"]');
    option?.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1 }),
    );
    settle();
    expect(changes.at(-1)).toEqual([{ id: "banana", label: "Banana" }]);
  });
});

describe("token-input removing", () => {
  it("removes the last token on Backspace in an empty input", () => {
    const { instance, changes } = mountLive({
      tokens: [
        { id: "a", label: "Alpha" },
        { id: "b", label: "Beta" },
      ],
    });
    key(field(instance), "Backspace");
    expect(changes.at(-1)).toEqual([{ id: "a", label: "Alpha" }]);
    expect(chips(instance)).toHaveLength(1);
  });

  it("keeps the tokens when Backspace has text to delete", () => {
    const { instance, changes } = mountLive({ tokens: [{ id: "a", label: "Alpha" }] });
    type(instance, "Alp");
    key(field(instance), "Backspace");
    expect(changes).toHaveLength(0);
  });

  it("removes the focused chip with Delete and Backspace", () => {
    const { instance, changes } = mountLive({
      tokens: [
        { id: "a", label: "Alpha" },
        { id: "b", label: "Beta" },
      ],
    });
    const first = chips(instance)[0];
    if (!first) {
      throw new Error("no chip");
    }
    key(first, "Delete");
    expect(changes.at(-1)).toEqual([{ id: "b", label: "Beta" }]);
    expect(chips(instance)).toHaveLength(1);

    const remaining = chips(instance)[0];
    if (!remaining) {
      throw new Error("no chip left");
    }
    key(remaining, "Backspace");
    expect(changes.at(-1)).toEqual([]);
    expect(chips(instance)).toHaveLength(0);
  });

  it("removes a token from its remove button", () => {
    const { instance, changes } = mountLive({
      tokens: [
        { id: "a", label: "Alpha" },
        { id: "b", label: "Beta" },
      ],
    });
    removeButton(instance, "Alpha").dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    settle();
    expect(changes.at(-1)).toEqual([{ id: "b", label: "Beta" }]);
    expect(instance.element.querySelector('[aria-label="Remove Alpha"]')).toBeNull();
  });
});

describe("token-input roving chips and listbox", () => {
  it("keeps exactly one tab stop among the chips and moves it with the arrows", () => {
    const instance = mount({
      tokens: [
        { id: "a", label: "Alpha" },
        { id: "b", label: "Beta" },
        { id: "c", label: "Gamma" },
      ],
    });
    const [first, second] = chips(instance);
    if (!first || !second) {
      throw new Error("missing chips");
    }
    expect(first.getAttribute("tabindex")).toBe("0");
    expect(second.getAttribute("tabindex")).toBe("-1");

    key(first, "ArrowRight");
    expect(document.activeElement).toBe(second);
    expect(second.getAttribute("tabindex")).toBe("0");
    expect(first.getAttribute("tabindex")).toBe("-1");

    key(second, "End");
    const last = chips(instance)[2];
    expect(document.activeElement).toBe(last);
  });

  it("highlights options with the arrows and exposes the activedescendant", () => {
    const instance = mount({ suggestions: ["Apple", "Apricot", "Banana"] });
    type(instance, "a");
    const input = field(instance);
    const listboxId = input.getAttribute("aria-controls");
    key(input, "ArrowDown");
    expect(input.getAttribute("aria-activedescendant")).toBe(`${listboxId}-0`);
    const options = [...instance.element.querySelectorAll('[role="option"]')];
    expect(options[0]?.getAttribute("aria-selected")).toBe("true");

    key(input, "ArrowDown");
    expect(input.getAttribute("aria-activedescendant")).toBe(`${listboxId}-1`);
    key(input, "ArrowUp");
    expect(input.getAttribute("aria-activedescendant")).toBe(`${listboxId}-0`);
    key(input, "ArrowUp");
    expect(input.getAttribute("aria-activedescendant")).toBe(`${listboxId}-2`);
  });

  it("closes the listbox on Escape and on blur", () => {
    const instance = mount({ suggestions: ["Apple", "Apricot"] });
    type(instance, "ap");
    expect(field(instance).getAttribute("aria-expanded")).toBe("true");
    key(field(instance), "Escape");
    expect(field(instance).getAttribute("aria-expanded")).toBe("false");
    expect(instance.element.querySelector('[role="listbox"]')).toBeNull();

    type(instance, "ap");
    field(instance).dispatchEvent(new FocusEvent("blur", { bubbles: false }));
    settle();
    expect(field(instance).getAttribute("aria-expanded")).toBe("false");
  });
});

describe("token-input controlled and disabled", () => {
  it("follows a controlled input value and reports typing", () => {
    const onInputValueChange = vi.fn();
    const onQueryChange = vi.fn();
    const instance = mount({ inputValue: "Al", onInputValueChange, onQueryChange });
    expect(field(instance).value).toBe("Al");
    type(instance, "Alp");
    expect(onInputValueChange).toHaveBeenLastCalledWith("Alp");
    expect(onQueryChange).toHaveBeenLastCalledWith("Alp");

    instance.update({ inputValue: "Alpha" });
    settle();
    expect(field(instance).value).toBe("Alpha");
  });

  it("closes an open listbox when suggestions stop matching", () => {
    const instance = mount({ suggestions: ["Apple"] });
    type(instance, "app");
    expect(instance.element.querySelector('[role="listbox"]')).not.toBeNull();
    instance.update({ suggestions: ["Banana"] });
    settle();
    expect(instance.element.querySelector('[role="listbox"]')).toBeNull();
    expect(field(instance).getAttribute("aria-expanded")).toBe("false");
  });

  it("refuses typing, adding and removing while disabled", () => {
    const onTokensChange = vi.fn();
    const instance = mount({
      disabled: true,
      tokens: [{ id: "a", label: "Alpha" }],
      suggestions: ["Apple"],
      onTokensChange,
    });
    expect(field(instance).hasAttribute("disabled")).toBe(true);
    expect(removeButton(instance, "Alpha").hasAttribute("disabled")).toBe(true);
    type(instance, "Beta");
    key(field(instance), "Enter");
    key(field(instance), "Backspace");
    removeButton(instance, "Alpha").dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    settle();
    expect(onTokensChange).not.toHaveBeenCalled();
    expect(chips(instance)).toHaveLength(1);
  });

  it("leaves no tab stops behind after dispose", () => {
    const instance = mount({ tokens: [{ id: "a", label: "Alpha" }] });
    const chip = chips(instance)[0];
    if (!chip) {
      throw new Error("no chip");
    }
    expect(chip.getAttribute("tabindex")).toBe("0");
    instance.dispose();
    expect(chip.hasAttribute("tabindex")).toBe(false);
  });
});
