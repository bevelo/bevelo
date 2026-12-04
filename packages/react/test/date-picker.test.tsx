// The date picker on the headless path: the inline panel mounts the real calendar,
// a chosen day writes and closes, Escape returns focus to whichever control opened
// the panel, and the form carrier carries the ISO value.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { PortalTargetProvider } from "../src/portal-context";
import {
  DatePicker,
  DatePickerContent,
  DatePickerHint,
  DatePickerInput,
  DatePickerTrigger,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
} from "../src/date-picker";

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

const panelOf = (_root: HTMLElement): HTMLElement | null =>
  document.body.querySelector<HTMLElement>('[role="dialog"]');

const cellFor = (_root: HTMLElement, iso: string): HTMLElement | null =>
  document.body.querySelector<HTMLElement>(`[data-date="${iso}"]`);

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

function key(element: Element, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
    ...init,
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
    expect(triggerOf(view.container).getAttribute("aria-label")).toBe("Choose date");
    view.unmount();
  });

  it("opens from the field with Alt+ArrowDown and shows the real calendar", () => {
    const view = render(<DatePicker today={date(2024, 1, 15)} />);
    expect(key(fieldOf(view.container), "ArrowDown", { altKey: true }).defaultPrevented).toBe(true);
    const panel = panelOf(view.container);
    expect(panel?.getAttribute("aria-modal")).toBe("false");
    expect(panel?.querySelector('[role="grid"]')).not.toBeNull();
    expect(panel?.querySelectorAll('[role="gridcell"]')).toHaveLength(35);
    expect(cellFor(view.container, "2024-01-15")?.getAttribute("aria-current")).toBe("date");
    expect(fieldOf(view.container).getAttribute("aria-expanded")).toBe("true");
    view.unmount();
  });

  it("commits typed text on Enter, and opens on that month", () => {
    const onChange = vi.fn();
    const view = render(<DatePicker onChange={onChange} />);
    type(fieldOf(view.container), "06/20/2024");
    key(fieldOf(view.container), "Enter");
    expect(onChange).toHaveBeenCalledWith(date(2024, 6, 20));
    expect(panelOf(view.container)).toBeNull();
    key(fieldOf(view.container), "ArrowDown", { altKey: true });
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
    expect(onOpenChange).toHaveBeenLastCalledWith(false, { reason: "item-press" });
    expect(panelOf(view.container)).toBeNull();
    expect(fieldOf(view.container).value).toBe("01/20/2024");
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
    expect(onOpenChange).toHaveBeenLastCalledWith(true, { reason: "trigger-press" });
    act(() => triggerOf(view.container).click());
    expect(panelOf(view.container)).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, { reason: "trigger-press" });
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
    expect(onOpenChange).toHaveBeenLastCalledWith(false, { reason: "escape-key" });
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
    expect(fieldOf(named.container).hasAttribute("required")).toBe(true);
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
    const preset = document.body.querySelector<HTMLButtonElement>(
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

  it("opens on Alt+ArrowDown, renders month heading, and dismisses on outside pointerdown", () => {
    const view = render(<DatePicker today={date(2024, 3, 15)} />);
    const field = fieldOf(view.container);
    expect(key(field, "ArrowDown", { altKey: true }).defaultPrevented).toBe(true);
    const panel = panelOf(view.container);
    expect(panel).not.toBeNull();
    expect(panel?.querySelector('[data-slot="calendar-heading"]')?.textContent).toBe("March 2024");

    act(() => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(panelOf(view.container)).toBeNull();
    view.unmount();
  });

  it("opens compound DatePickerContent via DatePickerTrigger without infinite updates and selects a day", () => {
    const onChange = vi.fn();
    const view = render(
      <DatePicker defaultValue="2026-10-16" onChange={onChange}>
        <DatePickerInput aria-label="Due date" />
        <DatePickerTrigger />
        <DatePickerHint />
        <DatePickerContent>
          <div>
            <CalendarPrevious />
            <CalendarHeading />
            <CalendarNext />
          </div>
          <CalendarGrid>
            <CalendarWeekdays>{(index) => <CalendarWeekday index={index} />}</CalendarWeekdays>
            <CalendarWeeks>{(cell) => <CalendarDay value={cell.date} />}</CalendarWeeks>
          </CalendarGrid>
        </DatePickerContent>
      </DatePicker>,
    );

    const trigger = triggerOf(view.container);
    act(() => {
      trigger.click();
    });

    const panel = panelOf(view.container);
    expect(panel).not.toBeNull();
    expect(panel?.querySelector("table")).not.toBeNull();
    const day20 = [...(panel?.querySelectorAll('td[role="gridcell"]') ?? [])].find(
      (cell) => cell.textContent?.trim() === "20",
    ) as HTMLElement | undefined;
    expect(day20).toBeDefined();

    act(() => {
      day20?.click();
    });
    expect(onChange).toHaveBeenCalledWith("2026-10-20");
    view.unmount();
  });

  it("preserves outer PortalTargetProvider when DatePicker container prop is undefined", () => {
    const portalHost = document.createElement("div");
    document.body.append(portalHost);
    const view = render(
      <PortalTargetProvider container={portalHost}>
        <DatePicker defaultValue="2026-10-16">
          <DatePickerInput aria-label="Due date" />
          <DatePickerTrigger />
          <DatePickerContent>
            <CalendarGrid>
              <CalendarWeekdays>{(index) => <CalendarWeekday index={index} />}</CalendarWeekdays>
              <CalendarWeeks>{(cell) => <CalendarDay value={cell.date} />}</CalendarWeeks>
            </CalendarGrid>
          </DatePickerContent>
        </DatePicker>
      </PortalTargetProvider>,
    );

    act(() => {
      triggerOf(view.container).click();
    });
    expect(portalHost.querySelector("table")).not.toBeNull();
    view.unmount();
    portalHost.remove();
  });

  it("supports mode='range' with two months and start/end text inputs", () => {
    const onChange = vi.fn();
    const view = render(
      <DatePicker
        mode="range"
        months={2}
        defaultValue={["2026-10-12", "2026-10-16"]}
        onChange={onChange}
      >
        <div>
          <DatePickerInput aria-label="Check in" />
          <DatePickerInput end aria-label="Check out" />
          <DatePickerTrigger />
        </div>
        <DatePickerContent>
          <div>
            <CalendarPrevious />
            <CalendarHeading />
            <CalendarNext />
          </div>
          <div>
            <CalendarGrid>
              <CalendarWeekdays>{(index) => <CalendarWeekday index={index} />}</CalendarWeekdays>
              <CalendarWeeks>{(cell) => <CalendarDay value={cell.date} />}</CalendarWeeks>
            </CalendarGrid>
            <CalendarGrid offset={1}>
              <CalendarWeekdays>{(index) => <CalendarWeekday index={index} />}</CalendarWeekdays>
              <CalendarWeeks>{(cell) => <CalendarDay value={cell.date} />}</CalendarWeeks>
            </CalendarGrid>
          </div>
        </DatePickerContent>
      </DatePicker>,
    );

    const inputs = [...view.container.querySelectorAll<HTMLInputElement>('input[data-slot="date-picker-input"]')];
    expect(inputs.length).toBe(2);
    expect(inputs[0]?.value).toBe("10/12/2026");
    expect(inputs[1]?.value).toBe("10/16/2026");

    // Typing a new start date updates the range start cleanly.
    type(inputs[0]!, "10/10/2026");
    blur(inputs[0]!);
    expect(onChange).toHaveBeenLastCalledWith(["2026-10-10", "2026-10-16"]);

    // Opening popup allows picking across both months and closes on completion.
    act(() => triggerOf(view.container).click());
    const panel = panelOf(view.container);
    expect(panel).not.toBeNull();
    onChange.mockClear();
    act(() => panel?.querySelector<HTMLElement>('[data-date="2026-10-28"]:not([data-outside])')?.click());
    // The first press starts the range in the start input; the value waits for its end.
    expect(onChange).not.toHaveBeenCalled();
    expect(inputs[0]?.value).toBe("10/28/2026");
    act(() => panel?.querySelector<HTMLElement>('[data-date="2026-11-04"]:not([data-outside])')?.click());
    expect(onChange).toHaveBeenLastCalledWith(["2026-10-28", "2026-11-04"]);
    expect(inputs[0]?.value).toBe("10/28/2026");
    expect(inputs[1]?.value).toBe("11/04/2026");
    expect(panelOf(view.container)).toBeNull();
    view.unmount();
  });
});
