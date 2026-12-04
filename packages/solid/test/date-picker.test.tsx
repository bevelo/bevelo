// The date picker on Solid's headless path: the inline panel mounts the real
// calendar, a chosen day writes and closes, and Escape returns focus to the
// control that opened the panel.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { DatePicker } from "../src/date-picker";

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

const date = (year: number, month: number, day: number) => ({ year, month, day });

const fieldOf = (root: HTMLElement): HTMLInputElement =>
  root.querySelector<HTMLInputElement>('input[data-slot="date-picker-input"]') as HTMLInputElement;

const triggerOf = (root: HTMLElement): HTMLButtonElement =>
  root.querySelector<HTMLButtonElement>("button[data-picker-toggle]") as HTMLButtonElement;

const panelOf = (root: HTMLElement): HTMLElement | null =>
  root.querySelector<HTMLElement>('[role="dialog"]');

const cellFor = (root: HTMLElement, iso: string): HTMLElement | null =>
  root.querySelector<HTMLElement>(`[data-date="${iso}"]`);

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function key(element: Element, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  element.dispatchEvent(event);
  return event;
}

describe("Solid DatePicker", () => {
  it("renders the labelled field, the trigger and no panel while closed", () => {
    const view = renderView(() => <DatePicker label="Start date" />);
    const field = fieldOf(view);
    expect(field.getAttribute("type")).toBe("text");
    expect(field.getAttribute("inputmode")).toBe("numeric");
    expect(field.getAttribute("aria-label")).toBe("Start date");
    expect(field.getAttribute("aria-haspopup")).toBe("dialog");
    expect(field.getAttribute("aria-expanded")).toBe("false");
    expect(panelOf(view)).toBeNull();
    expect(view.firstElementChild?.getAttribute("data-state")).toBe("closed");
    expect(triggerOf(view).getAttribute("aria-label")).toBe("Choose date");
  });

  it("opens from the field with Alt+ArrowDown and shows the real calendar", () => {
    const view = renderView(() => <DatePicker today={date(2024, 1, 15)} />);
    expect(key(fieldOf(view), "ArrowDown", { altKey: true }).defaultPrevented).toBe(true);
    const panel = panelOf(view);
    expect(panel?.getAttribute("aria-modal")).toBe("false");
    expect(panel?.querySelector('[role="grid"]')).not.toBeNull();
    expect(panel?.querySelectorAll('[role="gridcell"]')).toHaveLength(35);
    expect(cellFor(view, "2024-01-15")?.getAttribute("aria-current")).toBe("date");
    expect(fieldOf(view).getAttribute("aria-expanded")).toBe("true");
  });

  it("commits typed text on Enter, and opens on that month", () => {
    const onChange = vi.fn();
    const view = renderView(() => <DatePicker onChange={onChange} />);
    type(fieldOf(view), "06/20/2024");
    key(fieldOf(view), "Enter");
    expect(onChange).toHaveBeenCalledWith(date(2024, 6, 20));
    expect(panelOf(view)).toBeNull();
    key(fieldOf(view), "ArrowDown", { altKey: true });
    expect(panelOf(view)).not.toBeNull();
    expect(cellFor(view, "2024-06-20")?.getAttribute("aria-selected")).toBe("true");
    expect(cellFor(view, "2024-05-26")).not.toBeNull();
  });

  it("chooses a day, writes it, closes and returns focus to the field", () => {
    const onChange = vi.fn();
    const onOpenChange = vi.fn();
    const view = renderView(() => (
      <DatePicker
        defaultOpen
        today={date(2024, 1, 15)}
        onChange={onChange}
        onOpenChange={onOpenChange}
      />
    ));
    cellFor(view, "2024-01-20")?.click();
    expect(onChange).toHaveBeenCalledWith(date(2024, 1, 20));
    expect(onOpenChange).toHaveBeenLastCalledWith(false, { reason: "item-press" });
    expect(panelOf(view)).toBeNull();
    expect(fieldOf(view).value).toBe("01/20/2024");
    expect(document.activeElement).toBe(fieldOf(view));
  });

  it("closes on Escape and returns focus to the field", () => {
    const view = renderView(() => <DatePicker defaultOpen today={date(2024, 1, 15)} />);
    const field = fieldOf(view);
    field.focus();
    const event = key(panelOf(view) as HTMLElement, "Escape");
    expect(event.defaultPrevented).toBe(true);
    expect(panelOf(view)).toBeNull();
    expect(document.activeElement).toBe(fieldOf(view));
  });

  it("toggles from the trigger and returns focus to it", () => {
    const onOpenChange = vi.fn();
    const view = renderView(() => (
      <DatePicker label="Start date" today={date(2024, 1, 15)} onOpenChange={onOpenChange} />
    ));
    const trigger = triggerOf(view);
    trigger.focus();
    trigger.click();
    expect(panelOf(view)).not.toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(true, { reason: "trigger-press" });
    triggerOf(view).click();
    expect(panelOf(view)).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, { reason: "trigger-press" });
    expect(document.activeElement).toBe(triggerOf(view));
  });

  it("obeys a controlled open signal and still reports the request", () => {
    const [open, setOpen] = createSignal(false);
    const onOpenChange = vi.fn();
    const view = renderView(() => (
      <DatePicker open={open()} today={date(2024, 1, 15)} onOpenChange={onOpenChange} />
    ));
    expect(panelOf(view)).toBeNull();
    setOpen(true);
    expect(panelOf(view)).not.toBeNull();
    key(fieldOf(view), "Escape");
    expect(onOpenChange).toHaveBeenLastCalledWith(false, { reason: "escape-key" });
    expect(panelOf(view)).not.toBeNull();
    setOpen(false);
    expect(panelOf(view)).toBeNull();
  });

  it("does not open while disabled", () => {
    const onOpenChange = vi.fn();
    const view = renderView(() => <DatePicker disabled onOpenChange={onOpenChange} />);
    expect(fieldOf(view).hasAttribute("disabled")).toBe(true);
    key(fieldOf(view), "Enter");
    expect(panelOf(view)).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("moves the panel's calendar with the navigation buttons", () => {
    const view = renderView(() => <DatePicker defaultOpen today={date(2024, 1, 15)} />);
    const next = view.querySelector<HTMLButtonElement>('button[aria-label="Next month"]')!;
    next.click();
    expect(cellFor(view, "2024-02-15")).not.toBeNull();
    const previous = view.querySelector<HTMLButtonElement>('button[aria-label="Previous month"]')!;
    previous.click();
    previous.click();
    expect(cellFor(view, "2023-12-15")).not.toBeNull();
  });

  it("renders the hidden ISO carrier only when named", () => {
    const named = renderView(() => (
      <DatePicker label="Start" name="start" required defaultValue={date(2024, 5, 12)} />
    ));
    const carrier = named.querySelector<HTMLInputElement>('input[type="hidden"][name="start"]');
    expect(carrier?.value).toBe("2024-05-12");
    expect(fieldOf(named).hasAttribute("required")).toBe(true);
    expect(carrier?.getAttribute("data-slot")).toBe("date-picker-input");
    dispose?.();

    const unnamed = renderView(() => <DatePicker />);
    expect(unnamed.querySelector('input[type="hidden"]')).toBeNull();
  });

  it("links the hint to the field's aria-describedby", () => {
    const view = renderView(() => <DatePicker hint="YYYY-MM-DD" />);
    const hint = view.querySelector<HTMLElement>('[data-part="hint"]');
    expect(hint?.textContent).toBe("YYYY-MM-DD");
    expect(fieldOf(view).getAttribute("aria-describedby")).toBe(hint?.id);
  });

  it("selects a preset and closes onto the field", () => {
    const presets = [{ label: "Today", value: date(2024, 1, 15) }] as const;
    const onChange = vi.fn();
    const view = renderView(() => (
      <DatePicker defaultOpen today={date(2024, 1, 15)} presets={presets} onChange={onChange} />
    ));
    const preset = view.querySelector<HTMLButtonElement>('button[data-part="preset"]');
    expect(preset?.textContent).toBe("Today");
    preset?.click();
    expect(onChange).toHaveBeenCalledWith(date(2024, 1, 15));
    expect(panelOf(view)).toBeNull();
    expect(document.activeElement).toBe(fieldOf(view));
  });

  it("clears the field and marks unparseable text invalid", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <DatePicker defaultValue={date(2024, 1, 5)} clearable onChange={onChange} />
    ));
    const clear = view.querySelector<HTMLButtonElement>('button[data-part="clear"]');
    expect(clear?.getAttribute("aria-label")).toBe("Clear date");
    clear?.click();
    expect(onChange).toHaveBeenCalledWith(undefined);
    expect(fieldOf(view).value).toBe("");
    expect(document.activeElement).toBe(fieldOf(view));
    dispose?.();

    const invalid = renderView(() => <DatePicker />);
    type(fieldOf(invalid), "soon");
    fieldOf(invalid).dispatchEvent(new Event("blur"));
    expect(fieldOf(invalid).getAttribute("aria-invalid")).toBe("true");
    expect(invalid.firstElementChild?.hasAttribute("data-invalid")).toBe(true);
  });
});
