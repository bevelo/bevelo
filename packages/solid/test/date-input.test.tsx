// The date field on Solid's headless path: raw text until a commit, the picker
// button only reports a request, and the field's attrs follow the primitive.

import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { DateInput } from "../src/date-input";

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
  root.querySelector<HTMLInputElement>("input") as HTMLInputElement;

const pickerOf = (root: HTMLElement): HTMLButtonElement | null =>
  root.querySelector<HTMLButtonElement>("button[data-picker-toggle]");

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function blur(input: HTMLInputElement): void {
  input.dispatchEvent(new Event("blur", { bubbles: false }));
}

function press(input: Element, key: string, init: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  input.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("Solid DateInput", () => {
  it("renders the field row, the input and the picker button", () => {
    const view = renderView(() => <DateInput label="Start date" />);
    const field = fieldOf(view);
    expect(field.getAttribute("type")).toBe("text");
    expect(field.getAttribute("inputmode")).toBe("numeric");
    expect(field.getAttribute("aria-label")).toBe("Start date");
    expect(view.firstElementChild?.getAttribute("data-slot")).toBe("date-input");
    expect(view.firstElementChild?.getAttribute("data-part")).toBe("input");
    expect(view.firstElementChild?.getAttribute("data-state")).toBe("empty");
    expect(pickerOf(view)?.getAttribute("aria-label")).toBe("Choose date, Start date");
    expect(pickerOf(view)?.querySelector("[data-picker-icon]")?.textContent).toBe("▾");
  });

  it("shows the default value as ISO", () => {
    const view = renderView(() => <DateInput defaultValue={date(2024, 3, 5)} />);
    expect(fieldOf(view).value).toBe("2024-03-05");
    expect(view.firstElementChild?.getAttribute("data-state")).toBe("filled");
  });

  it("keeps raw text while typing and commits on blur", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    const view = renderView(() => (
      <DateInput onChange={onChange} onValueChange={onValueChange} />
    ));
    type(fieldOf(view), "3/5/2024");
    expect(onChange).not.toHaveBeenCalled();
    expect(fieldOf(view).value).toBe("3/5/2024");
    blur(fieldOf(view));
    expect(onChange).toHaveBeenCalledWith(date(2024, 3, 5));
    expect(onValueChange).not.toHaveBeenCalled();
    expect(fieldOf(view).value).toBe("2024-03-05");
  });

  it("commits on Enter", () => {
    const onChange = vi.fn();
    const view = renderView(() => <DateInput onChange={onChange} />);
    type(fieldOf(view), "2024-12-31");
    press(fieldOf(view), "Enter");
    expect(onChange).toHaveBeenCalledWith(date(2024, 12, 31));
  });

  it("marks unparseable text invalid and keeps it visible", () => {
    const onInvalid = vi.fn();
    const onChange = vi.fn();
    const view = renderView(() => <DateInput onInvalid={onInvalid} onChange={onChange} />);
    type(fieldOf(view), "not a date");
    blur(fieldOf(view));
    expect(onInvalid).toHaveBeenCalledWith("not a date");
    expect(onChange).not.toHaveBeenCalled();
    expect(fieldOf(view).value).toBe("not a date");
    expect(fieldOf(view).getAttribute("aria-invalid")).toBe("true");
    expect(view.firstElementChild?.hasAttribute("data-invalid")).toBe(true);
  });

  it("steps with the arrows, and a week with Shift", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <DateInput defaultValue={date(2024, 3, 10)} onChange={onChange} />
    ));
    expect(press(fieldOf(view), "ArrowUp")).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(date(2024, 3, 11));
    press(fieldOf(view), "ArrowUp", { shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(date(2024, 3, 18));
    expect(fieldOf(view).value).toBe("2024-03-18");
  });

  it("reports a picker request and renders no panel", () => {
    const onOpenPicker = vi.fn();
    const view = renderView(() => <DateInput onOpenPicker={onOpenPicker} />);
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    pickerOf(view)?.dispatchEvent(event);
    expect(onOpenPicker).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(view.querySelector('[role="dialog"]')).toBeNull();
  });

  it("omits the picker when it is not pickable", () => {
    const view = renderView(() => <DateInput pickable={false} />);
    expect(pickerOf(view)).toBeNull();
    expect(view.firstElementChild?.hasAttribute("data-pickable")).toBe(false);
  });

  it("mirrors disabled and readOnly into the field", () => {
    const disabled = renderView(() => <DateInput disabled />);
    expect(fieldOf(disabled).hasAttribute("disabled")).toBe(true);
    expect(disabled.firstElementChild?.hasAttribute("data-disabled")).toBe(true);
    dispose?.();

    const readOnly = renderView(() => <DateInput readOnly />);
    expect(fieldOf(readOnly).hasAttribute("readonly")).toBe(true);
    expect(readOnly.firstElementChild?.hasAttribute("data-readonly")).toBe(true);
  });

  it("forwards id to the input and class/data-* to the root", () => {
    const view = renderView(() => (
      <DateInput id="start" class="field" data-testid="date" aria-describedby="hint" />
    ));
    expect(fieldOf(view).id).toBe("start");
    expect(view.firstElementChild?.className).toBe("field");
    expect(view.firstElementChild?.getAttribute("data-testid")).toBe("date");
    expect(view.firstElementChild?.getAttribute("aria-describedby")).toBe("hint");
  });
});
