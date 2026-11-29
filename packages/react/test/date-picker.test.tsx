// The date picker on the headless path: the inline panel mounts the real calendar,
// a chosen day writes and closes, Escape returns focus to whichever control opened
// the panel, and the form carrier carries the ISO value.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { DatePicker } from "../src/date-picker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const date = (year: number, month: number, day: number) => ({ year, month, day });

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

const fieldOf = (root: HTMLElement): HTMLInputElement =>
  root.querySelector<HTMLInputElement>('input[data-slot="date-picker-input"]') as HTMLInputElement;

const triggerOf = (root: HTMLElement): HTMLButtonElement =>
  root.querySelector<HTMLButtonElement>("button[data-picker-toggle]") as HTMLButtonElement;

const panelOf = (root: HTMLElement): HTMLElement | null =>
  root.querySelector<HTMLElement>('[role="dialog"]');

const cellFor = (root: HTMLElement, iso: string): HTMLElement | null =>
  root.querySelector<HTMLElement>(`[data-date="${iso}"]`);

function type(input: HTMLInputElement, value: string): void {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function key(element: Element, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    element.dispatchEvent(event);
  });
  return event;
}

function blur(input: HTMLInputElement): void {
  act(() => {
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
}

describe("DatePicker", () => {
  it("renders a labelled field and no panel while closed", () => {
    const view = render(<DatePicker label="Start date" />);
    const field = fieldOf(view.container);
    expect(field.getAttribute("type")).toBe("text");
    expect(field.getAttribute("inputmode")).toBe("numeric");
    expect(field.getAttribute("aria-label")).toBe("Start date");
    expect(field.getAttribute("aria-haspopup")).toBe("dialog");
    expect(field.getAttribute("aria-expanded")).toBe("false");
    expect(panelOf(view.container)).toBeNull();
    expect(view.container.firstElementChild?.getAttribute("data-state")).toBe("closed");
    expect(triggerOf(view.container).getAttribute("aria-label")).toBe("Choose date, Start date");
    view.unmount();
  });

  it("opens from the field with Enter and shows the real calendar", () => {
    const view = render(<DatePicker today={date(2024, 1, 15)} />);
    expect(key(fieldOf(view.container), "Enter").defaultPrevented).toBe(true);
    const panel = panelOf(view.container);
    expect(panel?.getAttribute("aria-modal")).toBe("false");
    expect(panel?.querySelector('[role="grid"]')).not.toBeNull();
    expect(panel?.querySelectorAll('[role="gridcell"]')).toHaveLength(35);
    expect(cellFor(view.container, "2024-01-15")?.getAttribute("aria-current")).toBe("date");
    expect(fieldOf(view.container).getAttribute("aria-expanded")).toBe("true");
    view.unmount();
  });

  it("commits typed text before opening, and shows that month", () => {
    const onChange = vi.fn();
    const view = render(<DatePicker onChange={onChange} />);
    type(fieldOf(view.container), "2024-06-20");
    key(fieldOf(view.container), "Enter");
    expect(onChange).toHaveBeenCalledWith(date(2024, 6, 20));
    expect(panelOf(view.container)).not.toBeNull();
    expect(cellFor(view.container, "2024-06-20")?.getAttribute("aria-selected")).toBe("true");
    expect(cellFor(view.container, "2024-05-26")).not.toBeNull();
    view.unmount();
  });

  it("chooses a day, writes it, closes and returns focus to the field", () => {
    const onChange = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(
      <DatePicker
        defaultOpen
        today={date(2024, 1, 15)}
        onChange={onChange}
        onOpenChange={onOpenChange}
      />,
    );
    act(() => cellFor(view.container, "2024-01-20")?.click());
    expect(onChange).toHaveBeenCalledWith(date(2024, 1, 20));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(panelOf(view.container)).toBeNull();
    expect(fieldOf(view.container).value).toBe("2024-01-20");
    expect(document.activeElement).toBe(fieldOf(view.container));
    view.unmount();
  });

  it("closes on Escape and returns focus to the field", () => {
    const view = render(<DatePicker defaultOpen today={date(2024, 1, 15)} />);
    const field = fieldOf(view.container);
    field.focus();
    const event = key(panelOf(view.container) as HTMLElement, "Escape");
    expect(event.defaultPrevented).toBe(true);
    expect(panelOf(view.container)).toBeNull();
    expect(document.activeElement).toBe(fieldOf(view.container));
    view.unmount();
  });

  it("toggles from the trigger and returns focus to it", () => {
    const onOpenChange = vi.fn();
    const view = render(
      <DatePicker label="Start date" today={date(2024, 1, 15)} onOpenChange={onOpenChange} />,
    );
    const trigger = triggerOf(view.container);
    trigger.focus();
    act(() => trigger.click());
    expect(panelOf(view.container)).not.toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    act(() => triggerOf(view.container).click());
    expect(panelOf(view.container)).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(document.activeElement).toBe(triggerOf(view.container));
    view.unmount();
  });

  it("obeys a controlled open and still reports the request", () => {
    const onOpenChange = vi.fn();
    const view = render(
      <DatePicker open={false} today={date(2024, 1, 15)} onOpenChange={onOpenChange} />,
    );
    expect(panelOf(view.container)).toBeNull();
    view.rerender(<DatePicker open today={date(2024, 1, 15)} onOpenChange={onOpenChange} />);
    expect(panelOf(view.container)).not.toBeNull();
    key(fieldOf(view.container), "Escape");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    // The host still says open, so the panel stays until the prop changes.
    expect(panelOf(view.container)).not.toBeNull();
    view.rerender(
      <DatePicker open={false} today={date(2024, 1, 15)} onOpenChange={onOpenChange} />,
    );
    expect(panelOf(view.container)).toBeNull();
    view.unmount();
  });

  it("does not open while disabled", () => {
    const onOpenChange = vi.fn();
    const view = render(<DatePicker disabled onOpenChange={onOpenChange} />);
    expect(fieldOf(view.container).hasAttribute("disabled")).toBe(true);
    key(fieldOf(view.container), "Enter");
    expect(panelOf(view.container)).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("renders the hidden ISO carrier only when named", () => {
    const named = render(
      <DatePicker label="Start" name="start" required defaultValue={date(2024, 5, 12)} />,
    );
    const carrier = named.container.querySelector<HTMLInputElement>(
      'input[type="hidden"][name="start"]',
    );
    expect(carrier?.value).toBe("2024-05-12");
    expect(carrier?.hasAttribute("required")).toBe(true);
    expect(carrier?.getAttribute("data-slot")).toBe("date-picker-input");
    named.unmount();

    const unnamed = render(<DatePicker />);
    expect(unnamed.container.querySelector('input[type="hidden"]')).toBeNull();
    unnamed.unmount();
  });

  it("links the hint to the field's aria-describedby", () => {
    const view = render(<DatePicker hint="YYYY-MM-DD" />);
    const hint = view.container.querySelector<HTMLElement>('[data-part="hint"]');
    expect(hint?.textContent).toBe("YYYY-MM-DD");
    expect(fieldOf(view.container).getAttribute("aria-describedby")).toBe(hint?.id);
    view.unmount();
  });

  it("selects a preset and closes onto the field", () => {
    const onChange = vi.fn();
    const view = render(
      <DatePicker
        defaultOpen
        today={date(2024, 1, 15)}
        presets={[{ label: "Today", value: date(2024, 1, 15) }]}
        onChange={onChange}
      />,
    );
    const preset = view.container.querySelector<HTMLButtonElement>(
      'button[data-part="preset"]',
    );
    expect(preset?.textContent).toBe("Today");
    act(() => preset?.click());
    expect(onChange).toHaveBeenCalledWith(date(2024, 1, 15));
    expect(panelOf(view.container)).toBeNull();
    expect(document.activeElement).toBe(fieldOf(view.container));
    view.unmount();
  });

  it("clears the field from the clear button and marks the value invalid", () => {
    const onChange = vi.fn();
    const view = render(
      <DatePicker defaultValue={date(2024, 1, 5)} clearable onChange={onChange} />,
    );
    const clear = view.container.querySelector<HTMLButtonElement>(
      'button[data-part="clear"]',
    );
    expect(clear?.getAttribute("aria-label")).toBe("Clear date");
    act(() => clear?.click());
    expect(onChange).toHaveBeenCalledWith(undefined);
    expect(fieldOf(view.container).value).toBe("");
    expect(document.activeElement).toBe(fieldOf(view.container));
    view.unmount();

    const invalid = render(<DatePicker />);
    type(fieldOf(invalid.container), "soon");
    blur(fieldOf(invalid.container));
    expect(fieldOf(invalid.container).getAttribute("aria-invalid")).toBe("true");
    expect(invalid.container.firstElementChild?.hasAttribute("data-invalid")).toBe(true);
    invalid.unmount();
  });
});
