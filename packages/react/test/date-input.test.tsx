// The date field on the headless path: typing stays raw until a commit, the
// picker button only reports a request, and the controller's api still focuses
// the input.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { DateInput, createDateInputController } from "../src/date-input";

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
  root.querySelector<HTMLInputElement>("input") as HTMLInputElement;

const pickerOf = (root: HTMLElement): HTMLButtonElement | null =>
  root.querySelector<HTMLButtonElement>("button[data-picker-toggle]");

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

function blur(input: HTMLInputElement): void {
  act(() => {
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
}

describe("DateInput", () => {
  it("renders a labelled numeric text field and a picker button", () => {
    const view = render(<DateInput label="Start date" />);
    const field = fieldOf(view.container);
    expect(field.getAttribute("type")).toBe("text");
    expect(field.getAttribute("inputmode")).toBe("numeric");
    expect(field.getAttribute("autocomplete")).toBe("off");
    expect(field.getAttribute("aria-label")).toBe("Start date");
    expect(view.container.firstElementChild?.getAttribute("data-slot")).toBe("date-input");
    expect(view.container.firstElementChild?.getAttribute("data-part")).toBe("input");
    expect(view.container.firstElementChild?.getAttribute("data-state")).toBe("empty");
    expect(pickerOf(view.container)?.getAttribute("aria-label")).toBe(
      "Choose date, Start date",
    );
    expect(pickerOf(view.container)?.querySelector("[data-picker-icon]")?.textContent).toBe("▾");
    view.unmount();
  });

  it("shows the default value as ISO", () => {
    const view = render(<DateInput defaultValue={date(2024, 3, 5)} />);
    expect(fieldOf(view.container).value).toBe("2024-03-05");
    expect(view.container.firstElementChild?.getAttribute("data-state")).toBe("filled");
    view.unmount();
  });

  it("keeps raw text while typing and commits on blur", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    const view = render(<DateInput onChange={onChange} onValueChange={onValueChange} />);
    const field = fieldOf(view.container);
    type(field, "3/5/2024");
    expect(onChange).not.toHaveBeenCalled();
    expect(field.value).toBe("3/5/2024");
    blur(field);
    expect(onChange).toHaveBeenCalledWith(date(2024, 3, 5));
    expect(onValueChange).not.toHaveBeenCalled();
    expect(fieldOf(view.container).value).toBe("2024-03-05");
    view.unmount();
  });

  it("commits on Enter as well", () => {
    const onChange = vi.fn();
    const view = render(<DateInput onChange={onChange} />);
    type(fieldOf(view.container), "2024-12-31");
    act(() => {
      fieldOf(view.container).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
    });
    expect(onChange).toHaveBeenCalledWith(date(2024, 12, 31));
    view.unmount();
  });

  it("marks unparseable text invalid and keeps it visible", () => {
    const onInvalid = vi.fn();
    const onChange = vi.fn();
    const view = render(<DateInput onInvalid={onInvalid} onChange={onChange} />);
    type(fieldOf(view.container), "not a date");
    blur(fieldOf(view.container));
    expect(onInvalid).toHaveBeenCalledWith("not a date");
    expect(onChange).not.toHaveBeenCalled();
    expect(fieldOf(view.container).value).toBe("not a date");
    expect(fieldOf(view.container).getAttribute("aria-invalid")).toBe("true");
    expect(view.container.firstElementChild?.hasAttribute("data-invalid")).toBe(true);
    view.unmount();
  });

  it("steps with the arrows, a week with Shift", () => {
    const onChange = vi.fn();
    const view = render(<DateInput defaultValue={date(2024, 3, 10)} onChange={onChange} />);
    act(() => {
      fieldOf(view.container).dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }),
      );
    });
    expect(onChange).toHaveBeenLastCalledWith(date(2024, 3, 11));
    act(() => {
      fieldOf(view.container).dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowUp",
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(onChange).toHaveBeenLastCalledWith(date(2024, 3, 18));
    expect(fieldOf(view.container).value).toBe("2024-03-18");
    view.unmount();
  });

  it("reports a picker request and renders no panel", () => {
    const onOpenPicker = vi.fn();
    const view = render(<DateInput onOpenPicker={onOpenPicker} />);
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    act(() => pickerOf(view.container)?.dispatchEvent(event));
    expect(onOpenPicker).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(view.container.querySelector('[role="dialog"]')).toBeNull();
    view.unmount();
  });

  it("omits the picker when it is not pickable", () => {
    const view = render(<DateInput pickable={false} />);
    expect(pickerOf(view.container)).toBeNull();
    expect(view.container.firstElementChild?.hasAttribute("data-pickable")).toBe(false);
    view.unmount();
  });

  it("mirrors disabled and readOnly into the field", () => {
    const disabled = render(<DateInput disabled />);
    expect(fieldOf(disabled.container).hasAttribute("disabled")).toBe(true);
    expect(disabled.container.firstElementChild?.hasAttribute("data-disabled")).toBe(true);
    disabled.unmount();

    const readOnly = render(<DateInput readOnly />);
    expect(fieldOf(readOnly.container).hasAttribute("readonly")).toBe(true);
    expect(readOnly.container.firstElementChild?.hasAttribute("data-readonly")).toBe(true);
    readOnly.unmount();
  });

  it("exposes the api through its controller, and focus reaches the input", () => {
    const controller = createDateInputController();
    let element: HTMLElement | null = null;
    const view = render(
      <DateInput
        defaultValue={date(2024, 3, 5)}
        controller={controller}
        ref={(value) => {
          element = value;
        }}
      />,
    );
    expect(element).toBe(view.container.firstElementChild);
    expect(controller.text()).toBe("2024-03-05");
    expect(controller.value()).toEqual(date(2024, 3, 5));
    controller.focus();
    expect(document.activeElement).toBe(fieldOf(view.container));
    view.unmount();
  });
});
