// The segmented DateInput: one numeric input per date part, driven by the
// keyboard. Digits fill a segment and advance, arrows step and move, Backspace
// clears, and the committed ISO string reaches onChange and the form.

import { act, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { DateInput, DateInputSegment, createDateInputController } from "../src/date-input";

let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return { container, rerender: (next: ReactNode) => act(() => root.render(next)) };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

const group = (root: HTMLElement) => root.querySelector<HTMLElement>('[role="group"]') as HTMLElement;
const segment = (root: HTMLElement, type: string) =>
  root.querySelector<HTMLInputElement>(`input[data-type="${type}"]`) as HTMLInputElement;
const editable = (root: HTMLElement) => [...root.querySelectorAll<HTMLInputElement>("input[data-type]")];

function press(target: HTMLElement, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function typeDigits(target: HTMLElement, digits: string): void {
  for (const digit of digits) press(document.activeElement instanceof HTMLInputElement ? document.activeElement : target, digit);
}

describe("segmented DateInput", () => {
  it("renders month, day and year segments in en-US order with literals between", () => {
    const view = render(<DateInput defaultValue="2026-11-02" label="Start" />);
    const root = group(view.container);
    expect(root.getAttribute("aria-label")).toBe("Start");
    expect(root.getAttribute("data-state")).toBe("filled");
    expect(editable(view.container).map((input) => input.dataset.type)).toEqual(["month", "day", "year"]);
    expect(segment(view.container, "month").value).toBe("11");
    expect(segment(view.container, "day").value).toBe("02");
    expect(segment(view.container, "year").value).toBe("2026");
    const literals = view.container.querySelectorAll('[data-type="literal"]');
    expect(literals.length).toBe(2);
    expect(literals[0]?.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows placeholders and an empty state with no value", () => {
    const view = render(<DateInput value={null} />);
    expect(group(view.container).getAttribute("data-state")).toBe("empty");
    expect(segment(view.container, "month").value).toBe("");
    expect(segment(view.container, "month").placeholder).toBe("mm");
    expect(segment(view.container, "year").placeholder).toBe("yyyy");
  });

  it("orders segments by locale", () => {
    const view = render(<DateInput defaultValue="2026-11-02" locale="de-DE" />);
    expect(editable(view.container).map((input) => input.dataset.type)).toEqual(["day", "month", "year"]);
  });

  it("fills segments from typed digits, advancing focus, and reports the ISO date", () => {
    const onChange = vi.fn();
    const view = render(<DateInput value={null} onChange={onChange} />);
    const month = segment(view.container, "month");
    act(() => month.focus());
    typeDigits(month, "03");
    expect(document.activeElement).toBe(segment(view.container, "day"));
    typeDigits(month, "15");
    expect(document.activeElement).toBe(segment(view.container, "year"));
    typeDigits(month, "2027");
    expect(onChange).toHaveBeenLastCalledWith("2027-03-15");
  });

  it("advances after one digit when a second could not fit, and restarts on overflow", () => {
    const onChange = vi.fn();
    const view = render(<DateInput defaultValue="2026-01-10" onChange={onChange} />);
    const month = segment(view.container, "month");
    act(() => month.focus());
    press(month, "4");
    expect(month.value).toBe("04");
    expect(document.activeElement).toBe(segment(view.container, "day"));
    const day = segment(view.container, "day");
    press(day, "3");
    press(day, "9");
    expect(day.value).toBe("09");
    expect(onChange).toHaveBeenLastCalledWith("2026-04-09");
  });

  it("steps segments with the arrow keys, wrapping within each range", () => {
    const onChange = vi.fn();
    const view = render(<DateInput defaultValue="2026-12-31" onChange={onChange} />);
    const month = segment(view.container, "month");
    const up = press(month, "ArrowUp");
    expect(up.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith("2026-01-31");
    press(segment(view.container, "day"), "ArrowUp");
    expect(onChange).toHaveBeenLastCalledWith("2026-01-01");
    press(segment(view.container, "day"), "ArrowDown");
    expect(onChange).toHaveBeenLastCalledWith("2026-01-31");
    press(segment(view.container, "year"), "ArrowDown");
    expect(onChange).toHaveBeenLastCalledWith("2025-01-31");
  });

  it("starts an empty segment from a sensible default when stepped", () => {
    const onChange = vi.fn();
    const view = render(<DateInput value={null} onChange={onChange} />);
    press(segment(view.container, "year"), "ArrowUp");
    expect(segment(view.container, "year").value).toBe("2027");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("moves between segments with ArrowLeft and ArrowRight", () => {
    const view = render(<DateInput defaultValue="2026-11-02" />);
    const month = segment(view.container, "month");
    act(() => month.focus());
    press(month, "ArrowRight");
    expect(document.activeElement).toBe(segment(view.container, "day"));
    press(segment(view.container, "day"), "ArrowLeft");
    expect(document.activeElement).toBe(month);
    press(month, "ArrowLeft");
    expect(document.activeElement).toBe(month);
  });

  it("clears a segment with Backspace and reports null", () => {
    const onChange = vi.fn();
    const view = render(<DateInput defaultValue="2026-11-02" onChange={onChange} />);
    press(segment(view.container, "day"), "Backspace");
    expect(segment(view.container, "day").value).toBe("");
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(group(view.container).getAttribute("data-state")).toBe("empty");
  });

  it("ignores keys while disabled or read-only", () => {
    const onChange = vi.fn();
    const view = render(<DateInput defaultValue="2026-11-02" disabled onChange={onChange} />);
    expect(group(view.container).getAttribute("aria-disabled")).toBe("true");
    expect(segment(view.container, "month").disabled).toBe(true);
    press(segment(view.container, "month"), "ArrowUp");
    view.rerender(<DateInput defaultValue="2026-11-02" readOnly onChange={onChange} />);
    expect(group(view.container).hasAttribute("data-readonly")).toBe(true);
    press(segment(view.container, "month"), "ArrowUp");
    press(segment(view.container, "month"), "5");
    expect(onChange).not.toHaveBeenCalled();
    expect(segment(view.container, "month").value).toBe("11");
  });

  it("follows a controlled value", () => {
    const onChange = vi.fn();
    const view = render(<DateInput value="2026-11-02" onChange={onChange} />);
    press(segment(view.container, "month"), "ArrowUp");
    expect(onChange).toHaveBeenLastCalledWith("2026-12-02");
    view.rerender(<DateInput value="2030-05-06" onChange={onChange} />);
    expect(segment(view.container, "year").value).toBe("2030");
    expect(segment(view.container, "month").value).toBe("05");
  });

  it("marks values outside min and max as invalid", () => {
    const view = render(<DateInput defaultValue="2026-11-02" min="2026-12-01" max="2027-01-01" />);
    expect(group(view.container).getAttribute("aria-invalid")).toBe("true");
    view.rerender(<DateInput defaultValue="2026-11-02" min="2026-01-01" max="2026-10-01" />);
    expect(group(view.container).hasAttribute("data-invalid")).toBe(true);
    view.rerender(<DateInput defaultValue="2026-11-02" min="2026-01-01" max="2026-12-01" />);
    expect(group(view.container).hasAttribute("aria-invalid")).toBe(false);
  });

  it("marks unavailable weekdays and dates rejected by a predicate as invalid", () => {
    // 2026-11-01 is a Sunday.
    const view = render(<DateInput defaultValue="2026-11-01" unavailable={{ weekday: [0, 6] }} />);
    expect(group(view.container).getAttribute("aria-invalid")).toBe("true");
    view.rerender(<DateInput defaultValue="2026-11-01" unavailable={(iso) => iso === "2026-11-01"} />);
    expect(group(view.container).getAttribute("aria-invalid")).toBe("true");
    unmount?.();
    const next = render(<DateInput defaultValue="2026-11-02" unavailable={{ weekday: [0, 6] }} />);
    expect(group(next.container).hasAttribute("aria-invalid")).toBe(false);
  });

  it("submits the ISO value through a hidden input in a form", () => {
    const view = render(
      <form>
        <DateInput name="start" required defaultValue="2026-11-02" />
      </form>,
    );
    const form = view.container.querySelector("form") as HTMLFormElement;
    expect(new FormData(form).get("start")).toBe("2026-11-02");
    press(segment(view.container, "day"), "ArrowUp");
    expect(new FormData(form).get("start")).toBe("2026-11-03");
    const hidden = form.querySelector<HTMLInputElement>('input[type="hidden"]');
    expect(hidden?.required).toBe(true);
  });

  it("adds time segments for a minute granularity with a 12-hour day period", () => {
    const onChange = vi.fn();
    const view = render(<DateInput granularity="minute" defaultValue="2026-11-02T14:30" onChange={onChange} />);
    expect(editable(view.container).map((input) => input.dataset.type)).toEqual([
      "month",
      "day",
      "year",
      "hour",
      "minute",
      "dayPeriod",
    ]);
    expect(segment(view.container, "hour").value).toBe("02");
    expect(segment(view.container, "dayPeriod").value).toBe("PM");
    expect(segment(view.container, "dayPeriod").inputMode).toBe("text");
    press(segment(view.container, "dayPeriod"), "ArrowUp");
    expect(onChange).toHaveBeenLastCalledWith("2026-11-02T02:30");
    press(segment(view.container, "minute"), "ArrowDown");
    expect(onChange).toHaveBeenLastCalledWith("2026-11-02T02:29");
    press(segment(view.container, "hour"), "ArrowDown");
    expect(onChange).toHaveBeenLastCalledWith("2026-11-02T01:29");
  });

  it("types 12-hour digits into the current half of the day", () => {
    const onChange = vi.fn();
    const view = render(<DateInput granularity="minute" defaultValue="2026-11-02T14:30" onChange={onChange} />);
    const hour = segment(view.container, "hour");
    act(() => hour.focus());
    press(hour, "3");
    expect(onChange).toHaveBeenLastCalledWith("2026-11-02T15:30");
    expect(document.activeElement).toBe(segment(view.container, "minute"));
  });

  it("uses a 24-hour clock and seconds when asked", () => {
    const onChange = vi.fn();
    const view = render(
      <DateInput granularity="second" hourCycle={24} defaultValue="2026-11-02T14:30:05" onChange={onChange} />,
    );
    expect(view.container.querySelector('[data-type="dayPeriod"]')).toBeNull();
    expect(segment(view.container, "hour").value).toBe("14");
    expect(segment(view.container, "second").value).toBe("05");
    press(segment(view.container, "second"), "ArrowUp");
    expect(onChange).toHaveBeenLastCalledWith("2026-11-02T14:30:06");
    press(segment(view.container, "hour"), "ArrowUp");
    expect(onChange).toHaveBeenLastCalledWith("2026-11-02T15:30:06");
  });

  it("renders custom segments through a children function", () => {
    const view = render(
      <DateInput defaultValue="2026-11-02">
        {({ segments }) =>
          segments.map((item) =>
            item.editable ? (
              <DateInputSegment key={item.key} segment={item} className="seg" />
            ) : (
              <DateInputSegment key={item.key} segment={item}>
                -
              </DateInputSegment>
            ),
          )
        }
      </DateInput>,
    );
    expect(view.container.querySelectorAll("input.seg").length).toBe(3);
    expect(view.container.querySelector('[data-type="literal"]')?.textContent).toBe("-");
  });

  it("drives the value through its controller", () => {
    const controller = createDateInputController();
    const onChange = vi.fn();
    const ref = createRef<HTMLElement>();
    const view = render(<DateInput controller={controller} ref={ref} value={null} onChange={onChange} />);
    expect(ref.current).toBe(group(view.container));
    const api = controller;
    act(() => api.setValue("2026-02-03"));
    expect(onChange).toHaveBeenLastCalledWith("2026-02-03");
    expect(api.text()).toBe("");
    act(() => api.focus());
    expect(document.activeElement).toBe(segment(view.container, "month"));
    act(() => api.focus("year"));
    expect(document.activeElement).toBe(segment(view.container, "year"));
  });

  it("reports its value, text and validity through the controller", () => {
    const controller = createDateInputController();
    const onChange = vi.fn();
    render(<DateInput controller={controller} defaultValue="2026-11-02" max="2026-10-01" onChange={onChange} />);
    const api = () => controller;
    expect(api().value()).toEqual({ year: 2026, month: 11, day: 2 });
    expect(api().text()).toBe("2026-11-02");
    expect(api().isInvalid()).toBe(true);
    act(() => api().clear());
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(api().value()).toBeUndefined();
    act(() => api().setText("2026-09-09"));
    expect(api().commit()).toEqual({ year: 2026, month: 9, day: 9 });
    expect(api().isInvalid()).toBe(false);
  });
});
