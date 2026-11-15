import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { CivilDate } from "@ui-kit/date";
import { datePicker } from "../src/components/date-picker";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

const date = (year: number, month: number, day: number): CivilDate => ({ year, month, day });

function mount(options: Parameters<typeof datePicker>[0] = {}) {
  const instance = datePicker(options);
  document.body.append(instance.element);
  return instance;
}

const fieldOf = (instance: ReturnType<typeof datePicker>): HTMLInputElement =>
  instance.element.querySelector("input") as HTMLInputElement;

const panelOf = (instance: ReturnType<typeof datePicker>): HTMLElement | null =>
  instance.element.querySelector<HTMLElement>('[role="dialog"]');

const gridOf = (instance: ReturnType<typeof datePicker>): HTMLElement | null =>
  instance.element.querySelector<HTMLElement>('[role="grid"]');

const cellsOf = (instance: ReturnType<typeof datePicker>): HTMLElement[] => [
  ...instance.element.querySelectorAll<HTMLElement>('[role="gridcell"]'),
];

const isoList = (instance: ReturnType<typeof datePicker>): (string | null)[] =>
  cellsOf(instance).map((cell) => cell.getAttribute("data-date"));

const cellFor = (instance: ReturnType<typeof datePicker>, iso: string): HTMLElement | null =>
  instance.element.querySelector<HTMLElement>('[data-date="' + iso + '"]');

const navButton = (instance: ReturnType<typeof datePicker>, label: string): HTMLButtonElement =>
  instance.element.querySelector<HTMLButtonElement>('button[aria-label="' + label + '"]') as HTMLButtonElement;

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function key(element: Element, name: string): boolean {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event.defaultPrevented;
}

function blur(input: HTMLInputElement): void {
  input.dispatchEvent(new Event("blur"));
  settle();
}

describe("date-picker rendering", () => {
  it("renders a labelled text field and no panel while closed", () => {
    const instance = mount({ label: "Start date" });
    const field = fieldOf(instance);
    expect(field.getAttribute("type")).toBe("text");
    expect(field.getAttribute("inputmode")).toBe("numeric");
    expect(field.getAttribute("aria-label")).toBe("Start date");
    expect(field.getAttribute("aria-haspopup")).toBe("dialog");
    expect(field.getAttribute("aria-expanded")).toBe("false");
    expect(panelOf(instance)).toBeNull();
    expect(instance.element.getAttribute("data-state")).toBe("closed");
  });

  it("renders the inline calendar panel when defaultOpen", () => {
    const instance = mount({ defaultOpen: true, today: date(2024, 1, 15) });
    const panel = panelOf(instance);
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute("role")).toBe("dialog");
    expect(panel?.getAttribute("aria-modal")).toBe("false");
    expect(panel?.parentElement).toBe(instance.element);
    expect(panel?.hasAttribute("style")).toBe(false);
    expect(fieldOf(instance).getAttribute("aria-expanded")).toBe("true");
    expect(instance.element.getAttribute("data-state")).toBe("open");
    expect(gridOf(instance)).not.toBeNull();
    expect(cellsOf(instance)).toHaveLength(35);
    expect(isoList(instance)[0]).toBe("2023-12-31");
  });

  it("opens from the field with Enter and Space", () => {
    const enter = mount({ today: date(2024, 1, 15) });
    const enterField = fieldOf(enter);
    expect(key(enterField, "Enter")).toBe(true);
    settle();
    expect(panelOf(enter)).not.toBeNull();
    expect(enterField.getAttribute("aria-expanded")).toBe("true");

    const space = mount({ today: date(2024, 1, 15) });
    const spaceField = fieldOf(space);
    key(spaceField, " ");
    settle();
    expect(panelOf(space)).not.toBeNull();
    expect(space.element.getAttribute("data-state")).toBe("open");
  });

  it("opens and closes from its picker button and returns focus to it on Escape", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ label: "Start date", today: date(2024, 1, 15), onOpenChange });
    const trigger = instance.element.querySelector<HTMLButtonElement>(
      "button[data-picker-toggle]",
    ) as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    expect(trigger.getAttribute("type")).toBe("button");
    expect(trigger.getAttribute("aria-label")).toBe("Choose date, Start date");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    trigger.focus();
    trigger.click();
    settle();
    expect(panelOf(instance)).not.toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    // Escape from inside the panel gives focus back to the control that opened
    // it, not to the field.
    key(panelOf(instance) as HTMLElement, "Escape");
    settle();
    expect(panelOf(instance)).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(document.activeElement).toBe(trigger);

    // The button toggles as well, and a second press closes.
    trigger.click();
    settle();
    expect(panelOf(instance)).not.toBeNull();
    trigger.click();
    settle();
    expect(panelOf(instance)).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("names the picker button from the field label, or generically", () => {
    const labelled = mount({ label: "Start date" });
    const generic = mount({ label: "" });
    expect(
      labelled.element
        .querySelector("button[data-picker-toggle]")
        ?.getAttribute("aria-label"),
    ).toBe("Choose date, Start date");
    expect(
      generic.element
        .querySelector("button[data-picker-toggle]")
        ?.getAttribute("aria-label"),
    ).toBe("Choose date");
  });

  it("keeps the picker button disabled with the field", () => {
    const instance = mount({ disabled: true });
    const trigger = instance.element.querySelector<HTMLButtonElement>(
      "button[data-picker-toggle]",
    ) as HTMLButtonElement;
    expect(trigger.hasAttribute("disabled")).toBe(true);
    trigger.click();
    settle();
    expect(panelOf(instance)).toBeNull();
  });

  it("closes on Escape and returns focus to the field", () => {
    const instance = mount({ defaultOpen: true, today: date(2024, 1, 15) });
    const field = fieldOf(instance);
    field.focus();
    expect(key(field, "Escape")).toBe(true);
    settle();
    expect(panelOf(instance)).toBeNull();
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute("aria-expanded")).toBe("false");
  });

  it("moves the visible month with the navigation buttons", () => {
    const instance = mount({ defaultOpen: true, today: date(2024, 1, 15) });
    expect(isoList(instance)[0]).toBe("2023-12-31");

    navButton(instance, "Next month").click();
    settle();
    expect(isoList(instance)[0]).toBe("2024-01-28");
    expect(instance.api.visibleMonth()).toEqual(date(2024, 2, 1));

    navButton(instance, "Previous month").click();
    navButton(instance, "Previous month").click();
    settle();
    expect(isoList(instance)[0]).toBe("2023-11-26");
  });
});

describe("date-picker selection", () => {
  it("reports a chosen day, closes the panel and fills the field", () => {
    const onValueChange = vi.fn();
    const onOpenChange = vi.fn();
    const instance = mount({
      defaultOpen: true,
      today: date(2024, 1, 15),
      onValueChange,
      onOpenChange,
    });
    cellFor(instance, "2024-01-20")?.click();
    settle();
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith(date(2024, 1, 20));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(panelOf(instance)).toBeNull();
    expect(fieldOf(instance).value).toBe("2024-01-20");
    expect(instance.api.value()).toEqual(date(2024, 1, 20));
    expect(document.activeElement).toBe(fieldOf(instance));
  });

  it("moves the visible month to a day chosen from the next month", () => {
    const instance = mount({ defaultOpen: true, today: date(2024, 1, 15) });
    cellFor(instance, "2024-02-01")?.click();
    settle();
    expect(instance.api.visibleMonth()).toEqual(date(2024, 2, 1));

    key(fieldOf(instance), "Enter");
    settle();
    expect(isoList(instance)[0]).toBe("2024-01-28");
    expect(cellFor(instance, "2024-02-01")?.getAttribute("aria-selected")).toBe("true");
  });

  it("marks a chosen day as selected in the panel", () => {
    const instance = mount({ defaultValue: date(2024, 1, 12), defaultOpen: true });
    expect(cellFor(instance, "2024-01-12")?.getAttribute("aria-selected")).toBe("true");
  });
});

describe("date-picker bounds", () => {
  it("disables calendar days outside min and max", () => {
    const instance = mount({
      defaultOpen: true,
      today: date(2024, 1, 15),
      min: date(2024, 1, 10),
      max: date(2024, 1, 20),
    });
    expect(cellFor(instance, "2024-01-05")?.getAttribute("aria-disabled")).toBe("true");
    expect(cellFor(instance, "2024-01-15")?.hasAttribute("aria-disabled")).toBe(false);
    cellFor(instance, "2024-01-05")?.click();
    settle();
    expect(panelOf(instance)).not.toBeNull();
    expect(instance.api.value()).toBeUndefined();
  });

  it("passes isDateDisabled through to the calendar", () => {
    const onValueChange = vi.fn();
    const instance = mount({
      defaultOpen: true,
      today: date(2024, 1, 15),
      isDateDisabled: (day) => day.day === 12,
      onValueChange,
    });
    expect(cellFor(instance, "2024-01-12")?.getAttribute("data-disabled")).toBe("");
    cellFor(instance, "2024-01-12")?.click();
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(panelOf(instance)).not.toBeNull();
  });

  it("refuses a typed date outside the bounds but keeps it visible", () => {
    const onValueChange = vi.fn();
    const instance = mount({
      min: date(2024, 1, 10),
      max: date(2024, 1, 20),
      onValueChange,
    });
    const field = fieldOf(instance);
    type(field, "2024-01-05");
    blur(field);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(field.value).toBe("2024-01-05");
    expect(field.getAttribute("aria-invalid")).toBe("true");
  });
});

describe("date-picker field", () => {
  it("commits typed text on blur and normalises it", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    const field = fieldOf(instance);
    type(field, "2024-03-05");
    expect(onValueChange).not.toHaveBeenCalled();
    blur(field);
    expect(onValueChange).toHaveBeenCalledWith(date(2024, 3, 5));
    expect(field.value).toBe("2024-03-05");
    expect(field.getAttribute("aria-invalid")).toBeNull();
  });

  it("parses the locale's numeric order", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange, locale: "en-GB" });
    const field = fieldOf(instance);
    type(field, "05/03/2024");
    blur(field);
    expect(onValueChange).toHaveBeenCalledWith(date(2024, 3, 5));
    expect(field.value).toBe("2024-03-05");
  });

  it("keeps unparseable text and marks it invalid", () => {
    const instance = mount();
    const field = fieldOf(instance);
    type(field, "soon");
    blur(field);
    expect(field.value).toBe("soon");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(instance.element.hasAttribute("data-invalid")).toBe(true);
  });

  it("commits typed text before opening with Enter and shows that month", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    const field = fieldOf(instance);
    type(field, "2024-06-20");
    key(field, "Enter");
    settle();
    expect(onValueChange).toHaveBeenCalledWith(date(2024, 6, 20));
    expect(panelOf(instance)).not.toBeNull();
    expect(isoList(instance)[0]).toBe("2024-05-26");
    expect(cellFor(instance, "2024-06-20")?.getAttribute("aria-selected")).toBe("true");
  });

  it("does not open while disabled", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ disabled: true, onOpenChange });
    const field = fieldOf(instance);
    expect(field.hasAttribute("disabled")).toBe(true);
    key(field, "Enter");
    settle();
    expect(panelOf(instance)).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe("date-picker props", () => {
  it("marks today from the today prop and never from the clock", () => {
    const marked = mount({ defaultOpen: true, today: date(2024, 1, 15) });
    const todayCells = [...marked.element.querySelectorAll("[data-today]")];
    expect(todayCells).toHaveLength(1);
    expect(todayCells[0]?.getAttribute("data-date")).toBe("2024-01-15");
    expect(todayCells[0]?.getAttribute("aria-current")).toBe("date");

    // With no today and no value the panel shows the epoch month, so the
    // default today (the epoch) is the one marked day — never the host clock.
    const fallback = mount({ defaultOpen: true });
    const fallbackMarked = [...fallback.element.querySelectorAll("[data-today]")];
    expect(fallbackMarked).toHaveLength(1);
    expect(fallbackMarked[0]?.getAttribute("data-date")).toBe("1970-01-01");
  });

  it("orders the calendar from weekStartsOn", () => {
    const instance = mount({ defaultOpen: true, today: date(2024, 1, 15), weekStartsOn: 1 });
    const headers = [...instance.element.querySelectorAll('[role="columnheader"]')].map(
      (header) => header.textContent,
    );
    expect(headers).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  });

  it("passes the locale through to the calendar", () => {
    const english = mount({ defaultOpen: true, today: date(2024, 1, 15), locale: "en-US" });
    const french = mount({ defaultOpen: true, today: date(2024, 1, 15), locale: "fr-FR" });
    const names = (instance: ReturnType<typeof datePicker>): (string | null)[] =>
      [...instance.element.querySelectorAll('[role="columnheader"]')].map(
        (header) => header.textContent,
      );
    expect(names(french)).toHaveLength(7);
    expect(names(french)).not.toEqual(names(english));
  });

  it("follows a controlled value", () => {
    const instance = mount({ value: date(2024, 1, 1) });
    expect(fieldOf(instance).value).toBe("2024-01-01");
    instance.update({ value: date(2024, 2, 2) });
    settle();
    expect(fieldOf(instance).value).toBe("2024-02-02");
    expect(instance.api.value()).toEqual(date(2024, 2, 2));
  });

  it("obeys the controlled open prop and reports the request", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ open: false, today: date(2024, 1, 15), onOpenChange });
    expect(panelOf(instance)).toBeNull();

    instance.update({ open: true, today: date(2024, 1, 15), onOpenChange });
    settle();
    expect(panelOf(instance)).not.toBeNull();

    const field = fieldOf(instance);
    field.focus();
    key(field, "Escape");
    settle();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    // The host still says open, so the panel stays until the prop changes.
    expect(panelOf(instance)).not.toBeNull();

    instance.update({ open: false, today: date(2024, 1, 15), onOpenChange });
    settle();
    expect(panelOf(instance)).toBeNull();
  });

  it("opens and closes through the api", () => {
    const instance = mount({ today: date(2024, 1, 15) });
    instance.api.open();
    settle();
    expect(instance.api.isOpen()).toBe(true);
    expect(panelOf(instance)).not.toBeNull();

    instance.api.close();
    settle();
    expect(instance.api.isOpen()).toBe(false);
    expect(panelOf(instance)).toBeNull();
    expect(document.activeElement).toBe(fieldOf(instance));
  });

  it("syncs a controlled open into the state graph", () => {
    const instance = mount({ open: false, today: date(2024, 1, 15) });
    expect(instance.api.isOpen()).toBe(false);
    expect(panelOf(instance)).toBeNull();

    instance.update({ open: true, today: date(2024, 1, 15) });
    settle();
    expect(instance.api.isOpen()).toBe(true);
    expect(panelOf(instance)).not.toBeNull();
    expect(instance.element.getAttribute("data-state")).toBe("open");
    expect(fieldOf(instance).getAttribute("aria-expanded")).toBe("true");

    // The graph followed the prop, so dropping host control leaves the panel
    // where the user sees it instead of snapping it shut.
    instance.update({ open: undefined, today: date(2024, 1, 15) });
    settle();
    expect(instance.api.isOpen()).toBe(true);
    expect(panelOf(instance)).not.toBeNull();

    instance.update({ open: false, today: date(2024, 1, 15) });
    settle();
    expect(instance.api.isOpen()).toBe(false);
    expect(panelOf(instance)).toBeNull();
  });

  it("does not open when open is passed with disabled", () => {
    const onOpenChange = vi.fn();
    const instance = mount({
      open: true,
      disabled: true,
      today: date(2024, 1, 15),
      onOpenChange,
    });
    settle();
    expect(instance.api.isOpen()).toBe(false);
    expect(panelOf(instance)).toBeNull();
    expect(fieldOf(instance).getAttribute("aria-expanded")).toBe("false");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("opens when disabled lifts while open stays true", () => {
    const instance = mount({ open: true, disabled: true, today: date(2024, 1, 15) });
    settle();
    expect(panelOf(instance)).toBeNull();

    instance.update({ open: true, disabled: false, today: date(2024, 1, 15) });
    settle();
    expect(instance.api.isOpen()).toBe(true);
    expect(panelOf(instance)).not.toBeNull();
  });

  it("stays inert after dispose", () => {
    const instance = mount({ defaultOpen: true, today: date(2024, 1, 15) });
    const field = fieldOf(instance);
    instance.dispose();
    instance.update({ open: false, today: date(2024, 1, 15), label: "After" });
    settle();
    expect(panelOf(instance)).not.toBeNull();
    expect(field.getAttribute("aria-label")).toBe("Date");
    expect(field.getAttribute("aria-expanded")).toBe("true");
  });
});