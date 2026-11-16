// The selection and date parts the reference's stylesheets address: the
// elements themselves, with the role and content their part stands for.
//
// Every case asserts what the element is for, not only its name: an icon holds
// the host's icon and is hidden from the item's name, an indicator reflects the
// selected state, a clear button clears, a preset selects the value it holds,
// and a label labels the control it points at. Optional parts are opt-in, as
// they are in the reference where the host writes the part into its own
// composition; a data-driven component exposes the same choice as a prop.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { autocomplete } from "../src/components/autocomplete";
import { calendar } from "../src/components/calendar";
import { combobox } from "../src/components/combobox";
import { datePicker } from "../src/components/date-picker";
import { listbox } from "../src/components/listbox";
import type { ListboxOption } from "../src/components/listbox";
import { select } from "../src/components/select";
import { layerRoot } from "../src/platform";
import { flush } from "../src/signal";

interface Mounted {
  readonly element: HTMLElement;
  dispose(): void;
}

const instances: Mounted[] = [];

function mount<T extends Mounted>(instance: T): T {
  instances.push(instance);
  if (instance.element.parentElement === null) {
    document.body.append(instance.element);
  }
  flush();
  return instance;
}

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  layerRoot().replaceChildren();
  document.body.innerHTML = "";
});

function one(root: ParentNode, slot: string): HTMLElement {
  const found = root.querySelector<HTMLElement>('[data-slot="' + slot + '"]');
  if (found === null) {
    throw new Error("no [data-slot=" + slot + "] in " + (root as Element).outerHTML);
  }
  return found;
}

function all(root: ParentNode, slot: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[data-slot="' + slot + '"]')];
}

function press(element: Element, key: string): void {
  element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  flush();
}

function typeInto(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
}

const icon = { tag: "svg", attrs: { "data-icon": "star" } } as const;

describe("listbox icon and indicator parts", () => {
  const options: ListboxOption[] = [
    { value: "one", label: "One", icon },
    { value: "two", label: "Two" },
  ];

  it("puts the option's icon before its label, hidden from the row's name", () => {
    const instance = mount(listbox({ options, label: "Numbers" }));
    const row = instance.element.querySelector<HTMLElement>('[role="option"]');
    expect(row).not.toBeNull();
    const part = one(row as Element, "listbox-item-icon");
    expect(part.getAttribute("data-part")).toBe("icon");
    expect(part.getAttribute("aria-hidden")).toBe("true");
    expect(part.querySelector("[data-icon='star']")).not.toBeNull();
    // The icon is before the text, which is still the row's label.
    expect(row?.firstElementChild).toBe(part);
    expect(row?.textContent).toBe("One");
    expect(row?.hasAttribute("data-has-icon")).toBe(true);
    expect(instance.element.hasAttribute("data-has-icons")).toBe(true);
  });

  it("renders no icon part for a row without an icon", () => {
    const instance = mount(listbox({ options, label: "Numbers" }));
    const rows = [...instance.element.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(all(rows[1] as Element, "listbox-item-icon")).toHaveLength(0);
    expect(rows[1]?.hasAttribute("data-has-icon")).toBe(false);
  });

  it("shows a selected-state indicator only when asked, and only on chosen rows", () => {
    const plain = mount(
      listbox({ options, label: "Numbers", multiple: true, defaultValue: ["one"] }),
    );
    expect(all(plain.element, "listbox-item-indicator")).toHaveLength(0);

    const instance = mount(
      listbox({
        options,
        label: "Numbers",
        multiple: true,
        defaultValue: ["one"],
        indicator: true,
      }),
    );
    const indicators = all(instance.element, "listbox-item-indicator");
    expect(indicators).toHaveLength(1);
    const indicator = indicators[0] as HTMLElement;
    expect(indicator.getAttribute("data-part")).toBe("indicator");
    expect(indicator.getAttribute("aria-hidden")).toBe("true");
    expect(indicator.closest('[role="option"]')?.getAttribute("data-value")).toBe("one");
  });
});

describe("select parts", () => {
  const options = [
    { value: "apple", label: "Apple", icon },
    { value: "banana", label: "Banana" },
    { value: "cherry", label: "Cherry", disabled: true },
  ];

  it("wraps the option's icon and the selected icon in the trigger", () => {
    const instance = mount(
      select({ options, label: "Fruit", defaultValue: "apple", defaultOpen: true, valueIcon: true }),
    );
    const row = document.querySelector<HTMLElement>('[data-slot="select-item"]');
    const itemIcon = one(row as Element, "select-item-icon");
    expect(itemIcon.getAttribute("data-part")).toBe("icon");
    expect(itemIcon.getAttribute("aria-hidden")).toBe("true");
    expect(itemIcon.querySelector("[data-icon='star']")).not.toBeNull();
    expect(itemIcon.nextElementSibling?.getAttribute("data-slot")).toBe("select-item-text");

    const trigger = one(instance.element, "select-trigger");
    const valueIcon = one(trigger, "select-value-icon");
    expect(valueIcon.getAttribute("data-part")).toBe("icon");
    expect(valueIcon.querySelector("[data-icon='star']")).not.toBeNull();
    // Before the value, like the reference's composition.
    expect(valueIcon.nextElementSibling?.getAttribute("data-slot")).toBe("select-value");
  });

  it("renders the indicator part only when asked and only on the chosen row", () => {
    const instance = mount(
      select({
        options,
        label: "Fruit",
        defaultValue: "apple",
        defaultOpen: true,
        indicator: true,
      }),
    );
    const indicators = all(document, "select-item-indicator");
    expect(indicators).toHaveLength(1);
    const indicator = indicators[0] as HTMLElement;
    expect(indicator.getAttribute("data-part")).toBe("indicator");
    expect(indicator.getAttribute("aria-hidden")).toBe("true");
    expect(indicator.closest('[role="option"]')?.getAttribute("data-value")).toBe("apple");
  });

  it("filters the rows from the search field and keeps focus there", () => {
    const instance = mount(
      select({ options, label: "Fruit", searchable: true, defaultOpen: true }),
    );
    const input = one(document, "select-input") as HTMLInputElement;
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-controls")).toBe(
      one(document, "select-list").getAttribute("id"),
    );
    expect(document.activeElement).toBe(input);

    typeInto(input, "an");
    const rows = [...document.querySelectorAll<HTMLElement>('[data-slot="select-item"]')];
    expect(rows.map((row) => row.getAttribute("data-value"))).toEqual(["banana"]);

    // Arrow and Enter work from the field without moving focus out of it.
    press(input, "ArrowDown");
    expect(input.getAttribute("aria-activedescendant")).toBe(rows[0]?.getAttribute("id"));
    press(input, "Enter");
    expect(instance.api.value()).toBe("banana");
    expect(instance.api.isOpen()).toBe(false);
  });

  it("renders a polite status region with the host's text", () => {
    const instance = mount(
      select({ options, label: "Fruit", defaultOpen: true, status: "3 results" }),
    );
    const status = one(document, "select-status");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.getAttribute("aria-atomic")).toBe("true");
    expect(status.textContent).toBe("3 results");
  });

  it("selects every enabled row through the select-all option", () => {
    const changes: unknown[] = [];
    const instance = mount(
      select({
        options,
        label: "Fruit",
        multiple: true,
        selectAll: true,
        defaultOpen: true,
        onChange: (value) => changes.push(value),
      }),
    );
    const allRow = one(document, "select-select-all");
    expect(allRow.getAttribute("role")).toBe("option");
    expect(allRow.getAttribute("aria-checked")).toBe("false");
    expect(allRow.textContent).toBe("Select all");

    allRow.click();
    flush();
    expect(changes).toEqual([["apple", "banana"]]);
    expect(one(document, "select-select-all").getAttribute("aria-checked")).toBe("true");
    expect(one(document, "select-select-all").getAttribute("data-state")).toBe("checked");

    // Choosing one row leaves the select-all in its mixed state.
    instance.api.clear();
    allRow.click();
    flush();
    const banana = document.querySelector<HTMLElement>(
      '[data-slot="select-item"][data-value="banana"]',
    );
    banana?.click();
    flush();
    expect(one(document, "select-select-all").getAttribute("aria-checked")).toBe("mixed");
    expect(one(document, "select-select-all").getAttribute("data-state")).toBe("indeterminate");
  });
});

describe("combobox parts", () => {
  const options = [
    { value: "apple", label: "Apple", icon },
    { value: "banana", label: "Banana" },
  ];

  it("renders the label part pointing at the input", () => {
    const instance = mount(
      combobox({ options, label: "Fruit", showLabel: true, defaultOpen: true }),
    );
    const label = one(instance.element, "combobox-label");
    const input = one(instance.element, "combobox-input");
    expect(label.tagName).toBe("LABEL");
    expect(label.getAttribute("data-part")).toBe("label");
    expect(label.textContent).toBe("Fruit");
    expect(label.getAttribute("for")).toBe(input.getAttribute("id"));
  });

  it("toggles the panel from the trigger without taking focus out of the input", () => {
    const instance = mount(combobox({ options, label: "Fruit", trigger: true }));
    const trigger = one(instance.element, "combobox-trigger") as HTMLButtonElement;
    const input = one(instance.element, "combobox-input") as HTMLInputElement;
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("data-part")).toBe("trigger");

    trigger.click();
    flush();
    expect(instance.api.isOpen()).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(input);

    trigger.click();
    flush();
    expect(instance.api.isOpen()).toBe(false);
  });

  it("clears the selection and the query with the clear part", () => {
    const changes: string[] = [];
    const instance = mount(
      combobox({
        options,
        label: "Fruit",
        defaultValue: "banana",
        clearable: true,
        onChange: (value) => changes.push(value),
      }),
    );
    const clear = one(instance.element, "combobox-clear") as HTMLButtonElement;
    expect(clear.getAttribute("data-part")).toBe("clear");
    clear.click();
    flush();
    expect(changes).toEqual([""]);
    expect(instance.api.value()).toBeUndefined();
    expect(instance.api.inputValue()).toBe("");
    expect(all(instance.element, "combobox-clear")).toHaveLength(0);
  });

  it("offers a create row that reports and selects the typed text", () => {
    const created: string[] = [];
    const changes: string[] = [];
    const instance = mount(
      combobox({
        options,
        label: "Fruit",
        create: true,
        onCreate: (value) => created.push(value),
        onChange: (value) => changes.push(value),
      }),
    );
    const input = one(instance.element, "combobox-input") as HTMLInputElement;
    typeInto(input, "kiwi");
    const create = one(document, "combobox-create");
    expect(create.getAttribute("role")).toBe("option");
    expect(create.getAttribute("data-part")).toBe("create");
    expect(create.textContent).toBe("Create “kiwi”");

    create.click();
    flush();
    expect(created).toEqual(["kiwi"]);
    expect(changes).toEqual(["kiwi"]);
    expect(instance.api.value()).toBe("kiwi");
    expect(instance.api.isOpen()).toBe(false);
  });

  it("renders item icons, a selected-state indicator and the value icon", () => {
    const instance = mount(
      combobox({
        options,
        label: "Fruit",
        defaultValue: "apple",
        defaultOpen: true,
        indicator: true,
        valueIcon: true,
      }),
    );
    const itemIcon = one(document, "combobox-item-icon");
    expect(itemIcon.getAttribute("data-part")).toBe("icon");
    expect(itemIcon.getAttribute("aria-hidden")).toBe("true");
    expect(itemIcon.nextElementSibling?.getAttribute("data-slot")).toBe("combobox-item-text");

    const indicator = one(document, "combobox-item-indicator");
    expect(indicator.getAttribute("data-part")).toBe("indicator");
    expect(indicator.closest('[role="option"]')?.getAttribute("data-value")).toBe("apple");

    const valueIcon = one(instance.element, "combobox-value-icon");
    expect(valueIcon.getAttribute("data-part")).toBe("icon");
    expect(valueIcon.querySelector("[data-icon='star']")).not.toBeNull();
  });

  it("renders a polite status region in the panel", () => {
    mount(combobox({ options, label: "Fruit", defaultOpen: true, status: "2 results" }));
    const status = one(document, "combobox-status");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toBe("2 results");
  });
});

describe("autocomplete parts", () => {
  it("renders the label part pointing at the field", () => {
    const instance = mount(
      autocomplete({ options: ["alpha"], label: "Search", showLabel: true }),
    );
    const label = one(instance.element, "autocomplete-label");
    const input = one(instance.element, "autocomplete-input");
    expect(label.tagName).toBe("LABEL");
    expect(label.getAttribute("data-part")).toBe("label");
    expect(label.textContent).toBe("Search");
    expect(label.getAttribute("for")).toBe(input.getAttribute("id"));
  });

  it("opens the suggestions from the trigger and keeps focus in the field", () => {
    const instance = mount(autocomplete({ options: ["alpha"], label: "Search", trigger: true }));
    const trigger = one(instance.element, "autocomplete-trigger") as HTMLButtonElement;
    const input = one(instance.element, "autocomplete-input") as HTMLInputElement;
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    trigger.click();
    flush();
    expect(instance.api.isOpen()).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(input);
    trigger.click();
    flush();
    expect(instance.api.isOpen()).toBe(false);
  });

  it("clears the value and the text, reporting the empty string", () => {
    const changes: string[] = [];
    const instance = mount(
      autocomplete({
        options: ["alpha"],
        label: "Search",
        defaultValue: "alpha",
        onChange: (value) => changes.push(value),
      }),
    );
    const clear = one(instance.element, "autocomplete-clear") as HTMLButtonElement;
    expect(clear.getAttribute("data-part")).toBe("clear");
    clear.click();
    flush();
    expect(changes).toEqual([""]);
    expect(instance.api.value()).toBe("");
    expect(instance.api.text()).toBe("");
    expect(all(instance.element, "autocomplete-clear")).toHaveLength(0);
  });

  it("puts the host's icon before a suggestion's text", () => {
    const instance = mount(
      autocomplete({
        options: ["alpha"],
        label: "Search",
        optionIcons: { alpha: icon },
      }),
    );
    instance.api.open();
    flush();
    const itemIcon = one(document, "autocomplete-item-icon");
    expect(itemIcon.getAttribute("data-part")).toBe("icon");
    expect(itemIcon.getAttribute("aria-hidden")).toBe("true");
    expect(itemIcon.querySelector("[data-icon='star']")).not.toBeNull();
    expect(itemIcon.nextElementSibling?.getAttribute("data-slot")).toBe(
      "autocomplete-item-text",
    );
  });
});

describe("calendar frame parts", () => {
  const month = { year: 2024, month: 1, day: 15 };

  it("wraps the grid in the calendar frame with a heading when asked", () => {
    const instance = mount(calendar({ month, header: true }));
    const frame = instance.element;
    expect(frame.getAttribute("data-slot")).toBe("calendar");
    const heading = one(frame, "calendar-heading");
    expect(heading.tagName).toBe("H2");
    expect(heading.getAttribute("data-part")).toBe("heading");
    expect(heading.textContent).toBe("January 2024");
    expect(one(frame, "calendar-grid")).not.toBeNull();
  });

  it("reports a month picked from the month and year select parts", () => {
    const changes: { year: number; month: number; day: number }[] = [];
    const instance = mount(
      calendar({ month, header: true, onMonthChange: (next) => changes.push(next) }),
    );
    const monthSelect = one(instance.element, "calendar-month-select") as HTMLSelectElement;
    const yearSelect = one(instance.element, "calendar-year-select") as HTMLSelectElement;
    expect(monthSelect.tagName).toBe("SELECT");
    expect(monthSelect.getAttribute("data-part")).toBe("month");
    expect(yearSelect.getAttribute("data-part")).toBe("year");
    expect(monthSelect.value).toBe("1");
    expect(yearSelect.value).toBe("2024");

    monthSelect.value = "3";
    monthSelect.dispatchEvent(new Event("change", { bubbles: true }));
    flush();
    expect(changes).toEqual([{ year: 2024, month: 3, day: 1 }]);

    yearSelect.value = "2023";
    yearSelect.dispatchEvent(new Event("change", { bubbles: true }));
    flush();
    expect(changes[1]).toEqual({ year: 2023, month: 1, day: 1 });
  });

  it("offers only the years the bounds allow", () => {
    const instance = mount(
      calendar({
        month,
        header: true,
        min: { year: 2022, month: 6, day: 1 },
        max: { year: 2025, month: 6, day: 1 },
      }),
    );
    const yearSelect = one(instance.element, "calendar-year-select") as HTMLSelectElement;
    const years = [...yearSelect.options].map((option) => option.value);
    expect(years[0]).toBe("2022");
    expect(years[years.length - 1]).toBe("2025");
  });
});

describe("date-picker parts", () => {
  it("describes the field with the hint part", () => {
    const instance = mount(datePicker({ label: "Due date", hint: "MM/DD/YYYY" }));
    const hint = one(instance.element, "date-picker-hint");
    expect(hint.getAttribute("data-part")).toBe("hint");
    expect(hint.textContent).toBe("MM/DD/YYYY");
    const input = one(instance.element, "date-picker-input");
    expect(input.getAttribute("aria-describedby")).toBe(hint.getAttribute("id"));
  });

  it("clears the value and its text with the clear part", () => {
    const changes: unknown[] = [];
    const instance = mount(
      datePicker({
        label: "Due date",
        defaultValue: { year: 2026, month: 3, day: 18 },
        clearable: true,
        onChange: (value) => changes.push(value),
      }),
    );
    const clear = one(instance.element, "date-picker-clear") as HTMLButtonElement;
    expect(clear.getAttribute("data-part")).toBe("clear");
    expect(clear.hasAttribute("data-empty")).toBe(false);
    clear.click();
    flush();
    expect(changes).toEqual([undefined]);
    expect(instance.api.value()).toBeUndefined();
    const input = one(instance.element, "date-picker-input") as HTMLInputElement;
    expect(input.value).toBe("");
    expect(one(instance.element, "date-picker-clear").hasAttribute("data-empty")).toBe(true);
  });

  it("selects a preset's value and marks the one in effect", () => {
    const changes: unknown[] = [];
    const instance = mount(
      datePicker({
        label: "Due date",
        defaultOpen: true,
        defaultValue: { year: 2026, month: 3, day: 18 },
        presets: [
          { label: "In a week", value: { year: 2026, month: 3, day: 25 } },
          { label: "Last week", value: { year: 2026, month: 3, day: 11 } },
        ],
        onChange: (value) => changes.push(value),
      }),
    );
    const presets = all(instance.element, "date-picker-preset");
    expect(presets).toHaveLength(2);
    expect(presets[0]?.tagName).toBe("BUTTON");
    expect(presets[0]?.getAttribute("data-part")).toBe("preset");
    expect(presets[0]?.getAttribute("aria-pressed")).toBe("false");
    expect(presets[0]?.textContent).toBe("In a week");

    presets[0]?.click();
    flush();
    expect(changes).toEqual([{ year: 2026, month: 3, day: 25 }]);
    expect(instance.api.value()).toEqual({ year: 2026, month: 3, day: 25 });
    expect(instance.api.isOpen()).toBe(false);
  });
});
