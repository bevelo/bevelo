import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { listbox } from "../src/components/listbox";
import type { ListboxOption } from "../src/components/listbox";
import { flush } from "../src/signal";

type Options = Parameters<typeof listbox>[0];
type Instance = ReturnType<typeof listbox>;

const fruit: ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
  { value: "date", label: "Date", disabled: true },
];

let instances: Instance[] = [];

function mount(options: Options = {}): Instance {
  const instance = listbox(options);
  instances.push(instance);
  return instance;
}

function mountAttached(options: Options = {}): Instance {
  const instance = mount(options);
  document.body.append(instance.element);
  return instance;
}

function optionElements(instance: Instance): HTMLElement[] {
  return [...instance.element.querySelectorAll<HTMLElement>('[role="option"]')];
}

function press(instance: Instance, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  instance.element.dispatchEvent(event);
  flush();
  return event;
}

function activeId(instance: Instance): string | null {
  return instance.element.getAttribute("aria-activedescendant");
}

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
  document.body.innerHTML = "";
});

describe("listbox rendering", () => {
  it("renders a labelled listbox with one tab stop and option rows", () => {
    const instance = mount({ options: fruit });
    const rows = optionElements(instance);
    expect(instance.element.getAttribute("role")).toBe("listbox");
    expect(instance.element.getAttribute("tabindex")).toBe("0");
    expect(instance.element.getAttribute("aria-multiselectable")).toBe("false");
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
    expect(instance.element.hasAttribute("aria-disabled")).toBe(false);
    expect(rows).toHaveLength(4);
    expect(rows.map((row) => row.getAttribute("data-value"))).toEqual([
      "apple",
      "banana",
      "cherry",
      "date",
    ]);
    expect(rows[0]?.getAttribute("role")).toBe("option");
    expect(rows[0]?.getAttribute("aria-selected")).toBe("false");
    expect(rows[3]?.getAttribute("aria-disabled")).toBe("true");
    expect(rows[3]?.getAttribute("data-disabled")).toBe("");
  });

  it("puts the label on aria-label", () => {
    const instance = mount({ options: fruit, label: "Fruit" });
    expect(instance.element.getAttribute("aria-label")).toBe("Fruit");
  });

  it("wraps consecutive grouped options in a labelled role=group", () => {
    const instance = mount({
      options: [
        { value: "a", label: "A", group: "Citrus" },
        { value: "b", label: "B", group: "Citrus" },
        { value: "c", label: "C" },
        { value: "d", label: "D", group: "Berries" },
      ],
    });
    const groups = [...instance.element.querySelectorAll<HTMLElement>('[role="group"]')];
    expect(groups).toHaveLength(2);
    expect(groups[0]?.getAttribute("aria-label")).toBe("Citrus");
    expect(groups[0]?.querySelectorAll('[role="option"]')).toHaveLength(2);
    expect(groups[1]?.getAttribute("aria-label")).toBe("Berries");
    // The ungrouped row stays a direct child and the original order is intact.
    expect(instance.element.children[1]?.getAttribute("data-value")).toBe("c");
  });

  it("marks the defaultValue selected in single mode", () => {
    const instance = mount({ options: fruit, defaultValue: "banana" });
    const rows = optionElements(instance);
    expect(rows[1]?.getAttribute("aria-selected")).toBe("true");
    expect(rows[1]?.hasAttribute("data-selected")).toBe(true);
    expect(rows[0]?.getAttribute("aria-selected")).toBe("false");
    expect(instance.element.getAttribute("data-value")).toBe("banana");
  });

  it("marks every controlled value selected in multiple mode", () => {
    const instance = mount({ options: fruit, multiple: true, value: ["apple", "cherry"] });
    expect(instance.element.getAttribute("aria-multiselectable")).toBe("true");
    const rows = optionElements(instance);
    expect(rows[0]?.getAttribute("aria-selected")).toBe("true");
    expect(rows[1]?.getAttribute("aria-selected")).toBe("false");
    expect(rows[2]?.getAttribute("aria-selected")).toBe("true");
    expect(instance.element.getAttribute("data-value")).toBe("apple cherry");
  });

  it("re-renders when the controlled value prop changes", () => {
    const instance = mount({ options: fruit });
    instance.update({ options: fruit, value: "cherry" });
    flush();
    expect(optionElements(instance)[2]?.getAttribute("aria-selected")).toBe("true");
  });
});

describe("listbox keyboard", () => {
  it("moves the active row with ArrowDown and ArrowUp", () => {
    const instance = mount({ options: fruit });
    const rows = optionElements(instance);
    expect(activeId(instance)).toBeNull();

    press(instance, "ArrowDown");
    expect(activeId(instance)).toBe(rows[0]?.id);
    expect(rows[0]?.hasAttribute("data-active")).toBe(true);

    press(instance, "ArrowDown");
    expect(activeId(instance)).toBe(rows[1]?.id);

    press(instance, "ArrowUp");
    expect(activeId(instance)).toBe(rows[0]?.id);

    // Clamps at the first row instead of wrapping.
    press(instance, "ArrowUp");
    expect(activeId(instance)).toBe(rows[0]?.id);
  });

  it("jumps to the ends with Home and End", () => {
    const instance = mount({ options: fruit });
    const rows = optionElements(instance);
    press(instance, "End");
    // "Date" is disabled, so End stops on the last usable row.
    expect(activeId(instance)).toBe(rows[2]?.id);
    press(instance, "Home");
    expect(activeId(instance)).toBe(rows[0]?.id);
  });

  it("never lands on a disabled row", () => {
    const instance = mount({ options: fruit });
    const rows = optionElements(instance);
    press(instance, "End");
    press(instance, "ArrowDown");
    expect(activeId(instance)).toBe(rows[2]?.id);
    expect(activeId(instance)).not.toBe(rows[3]?.id);
  });

  it("selects the active row with Enter in single mode", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: fruit, onValueChange });
    press(instance, "ArrowDown");
    press(instance, "ArrowDown");
    press(instance, "Enter");
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith("banana");
    expect(optionElements(instance)[1]?.getAttribute("aria-selected")).toBe("true");
  });

  it("selects with Space in single mode", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: fruit, onValueChange });
    press(instance, "ArrowDown");
    press(instance, " ");
    expect(onValueChange).toHaveBeenLastCalledWith("apple");
  });

  it("toggles with Space in multiple mode", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: fruit, multiple: true, onValueChange });
    press(instance, "ArrowDown");
    press(instance, " ");
    expect(onValueChange).toHaveBeenLastCalledWith(["apple"]);
    expect(optionElements(instance)[0]?.getAttribute("aria-selected")).toBe("true");

    press(instance, " ");
    expect(onValueChange).toHaveBeenLastCalledWith([]);
    expect(optionElements(instance)[0]?.getAttribute("aria-selected")).toBe("false");
  });

  it("selects every enabled value with Ctrl+A in multiple mode", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: fruit, multiple: true, onValueChange });
    const event = press(instance, "a", { ctrlKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(onValueChange).toHaveBeenLastCalledWith(["apple", "banana", "cherry"]);
  });

  it("ignores Ctrl+A in single mode", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: fruit, onValueChange });
    press(instance, "a", { ctrlKey: true });
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("moves to a matching row with typeahead and restarts when a prefix fails", () => {
    const instance = mount({ options: fruit });
    const rows = optionElements(instance);
    press(instance, "b");
    expect(activeId(instance)).toBe(rows[1]?.id);
    // "bc" matches nothing, so the buffer restarts with "c".
    press(instance, "c");
    expect(activeId(instance)).toBe(rows[2]?.id);
  });

  it("leaves the active row alone when typeahead finds nothing", () => {
    const instance = mount({ options: fruit });
    const rows = optionElements(instance);
    press(instance, "b");
    press(instance, "z");
    expect(activeId(instance)).toBe(rows[1]?.id);
  });

  it("claims the printable key that moved the active row", () => {
    const instance = mount({ options: fruit });
    const event = press(instance, "b");
    expect(event.defaultPrevented).toBe(true);
    expect(activeId(instance)).toBe(optionElements(instance)[1]?.id);
  });

  it("does not claim a printable key that matched nothing", () => {
    const instance = mount({ options: fruit });
    const event = press(instance, "z");
    // A listbox inside a select or combobox must not eat the host's typing.
    expect(event.defaultPrevented).toBe(false);
    expect(activeId(instance)).toBeNull();
    expect(instance.api.values()).toEqual([]);
  });

  it("moves a page at a time with PageDown and PageUp", () => {
    const many: ListboxOption[] = Array.from({ length: 14 }, (_, index) => ({
      value: "row-" + String(index),
      label: "Row " + String(index),
    }));
    const instance = mount({ options: many });
    press(instance, "Home");
    expect(activeId(instance)).toBe(optionElements(instance)[0]?.id);
    // The page is keyboard.ts' DEFAULT_PAGE_SIZE: ten enabled rows.
    press(instance, "PageDown");
    expect(activeId(instance)).toBe(optionElements(instance)[10]?.id);
    press(instance, "PageUp");
    expect(activeId(instance)).toBe(optionElements(instance)[0]?.id);
  });

  it("folds accents in typeahead", () => {
    const instance = mount({
      options: [
        { value: "cafe", label: "Café" },
        { value: "tea", label: "Tea" },
      ],
    });
    press(instance, "c");
    press(instance, "a");
    press(instance, "f");
    expect(activeId(instance)).toBe(optionElements(instance)[0]?.id);
  });

  it("clears every enabled row with a second Ctrl+A", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: fruit, multiple: true, onValueChange });
    press(instance, "a", { ctrlKey: true });
    expect(onValueChange).toHaveBeenLastCalledWith(["apple", "banana", "cherry"]);
    // selection.ts' select-all toggles: the second press puts the list back.
    press(instance, "a", { ctrlKey: true });
    expect(onValueChange).toHaveBeenLastCalledWith([]);
  });

  it("does not claim the key that breaks a typeahead prefix", () => {
    const instance = mount({ options: fruit });
    press(instance, "b");
    // "bc" matches nothing and "c" alone matches nothing after it either, so the
    // key is left to the host even though the buffer restarted.
    const event = press(instance, "q");
    expect(event.defaultPrevented).toBe(false);
    expect(activeId(instance)).toBe(optionElements(instance)[1]?.id);
  });
});

describe("listbox pointer and disabled behaviour", () => {
  it("selects on a click and reports it", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: fruit, onValueChange });
    optionElements(instance)[2]?.click();
    flush();
    expect(onValueChange).toHaveBeenCalledWith("cherry");
    expect(instance.element.getAttribute("data-value")).toBe("cherry");
  });

  it("does not click a disabled option", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: fruit, onValueChange });
    optionElements(instance)[3]?.click();
    flush();
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("renders a disabled listbox without a tab stop and ignores input", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: fruit, disabled: true, onValueChange });
    expect(instance.element.getAttribute("tabindex")).toBe("-1");
    expect(instance.element.getAttribute("aria-disabled")).toBe("true");
    press(instance, "ArrowDown");
    optionElements(instance)[0]?.click();
    flush();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(activeId(instance)).toBeNull();
  });

  it("focuses the listbox and starts the active row at the selection", () => {
    const instance = mountAttached({ options: fruit, defaultValue: "banana" });
    instance.element.focus();
    flush();
    expect(document.activeElement).toBe(instance.element);
    expect(activeId(instance)).toBe(optionElements(instance)[1]?.id);
  });
});

describe("listbox api", () => {
  it("reports values and selects through the api", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: fruit, multiple: true, defaultValue: ["apple"], onValueChange });
    expect(instance.api.values()).toEqual(["apple"]);
    expect(instance.api.value()).toBe("apple");
    instance.api.select("banana");
    flush();
    expect(onValueChange).toHaveBeenLastCalledWith(["apple", "banana"]);
    expect(instance.api.values()).toEqual(["apple", "banana"]);
  });

  it("keeps a controlled value when the host does not update it", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: fruit, value: "apple", onValueChange });
    optionElements(instance)[1]?.click();
    flush();
    expect(onValueChange).toHaveBeenCalledWith("banana");
    expect(instance.element.getAttribute("data-value")).toBe("apple");
    expect(optionElements(instance)[1]?.getAttribute("aria-selected")).toBe("false");
  });

  it("stop reporting after dispose", () => {
    const onValueChange = vi.fn();
    const instance = mount({ options: fruit, onValueChange });
    instance.dispose();
    instance.element.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    optionElements(instance)[0]?.click();
    flush();
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("writes unique option ids that aria-activedescendant can resolve", () => {
    const instance = mountAttached({ options: fruit });
    press(instance, "ArrowDown");
    const id = activeId(instance);
    expect(id).not.toBeNull();
    const referenced = id === null ? null : document.getElementById(id);
    expect(referenced).toBe(optionElements(instance)[0]);
    const ids = optionElements(instance).map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
