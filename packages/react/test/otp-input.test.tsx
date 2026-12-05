// The OTP input on the headless path: the primitive owns the code, the roving
// tab stop and the focus *request*; React owns the cells and carries the request
// out. These pin the markup, the typing/backspace/paste contract, the completion
// report, the grouping and the form carrier.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { OtpInput } from "../src/otp-input";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

const cellsOf = (root: HTMLElement): HTMLInputElement[] => [
  ...root.querySelectorAll<HTMLInputElement>("[data-index]"),
];

const typeInto = (input: HTMLInputElement, text: string): void => {
  act(() => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const key = (element: Element, name: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    element.dispatchEvent(event);
  });
  return event;
};

const paste = (input: HTMLInputElement, text: string): void => {
  const event = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, "clipboardData", {
    value: { getData: (type: string) => (type === "text" ? text : "") },
  });
  act(() => {
    input.dispatchEvent(event);
  });
};

const focusedIndex = (root: HTMLElement): number | undefined => {
  const active = root.ownerDocument.activeElement;
  if (!(active instanceof HTMLInputElement)) {
    return undefined;
  }
  const index = active.getAttribute("data-index");
  return index === null ? undefined : Number(index);
};

describe("OtpInput", () => {
  it("renders one cell per position, with a single tab stop", () => {
    const view = render(<OtpInput label="Code" length={6} />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("data-slot")).toBe("otp-input");
    expect(root.getAttribute("aria-label")).toBe("Code");
    expect(root.getAttribute("data-length")).toBe("6");
    expect(root.getAttribute("data-state")).toBe("incomplete");
    expect(root.getAttribute("data-filled-count")).toBe("0");

    const cells = cellsOf(view.container);
    expect(cells).toHaveLength(6);
    expect(cells[0]?.getAttribute("aria-label")).toBe("Digit 1 of 6");
    expect(cells[0]?.getAttribute("data-slot")).toBe("otp-input-slot");
    expect(cells[0]?.getAttribute("maxlength")).toBe("1");
    expect(cells[0]?.getAttribute("inputmode")).toBe("numeric");
    expect(cells[0]?.getAttribute("autocomplete")).toBe("one-time-code");
    expect(cells[1]?.getAttribute("autocomplete")).toBe("off");
    expect(cells[0]?.getAttribute("tabindex")).toBe("0");
    expect(cells[1]?.getAttribute("tabindex")).toBe("-1");
    view.unmount();
  });

  it("fills a cell, reports the code and advances the caret", () => {
    const onChange = vi.fn();
    const view = render(<OtpInput onChange={onChange} />);
    typeInto(cellsOf(view.container)[0]!, "1");
    expect(onChange).toHaveBeenLastCalledWith("1");
    expect(cellsOf(view.container)[0]?.value).toBe("1");
    expect(cellsOf(view.container)[0]?.getAttribute("data-filled")).toBe("");
    expect(focusedIndex(view.container)).toBe(1);
    expect(cellsOf(view.container)[1]?.getAttribute("tabindex")).toBe("0");
    expect(cellsOf(view.container)[0]?.getAttribute("tabindex")).toBe("-1");
    view.unmount();
  });

  it("reports completion once, when the last cell is filled", () => {
    const onChange = vi.fn();
    const onComplete = vi.fn();
    const view = render(<OtpInput onChange={onChange} onComplete={onComplete} />);
    // The first cell is the tab stop; typing then moves the caret onward, so the
    // loop writes into whichever cell the previous keystroke left focused.
    act(() => cellsOf(view.container)[0]!.focus());
    for (const digit of ["1", "2", "3", "4", "5"]) {
      typeInto(document.activeElement as HTMLInputElement, digit);
    }
    expect(onComplete).not.toHaveBeenCalled();
    typeInto(document.activeElement as HTMLInputElement, "6");
    expect(onChange).toHaveBeenLastCalledWith("123456");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith("123456");
    expect(view.container.firstElementChild?.getAttribute("data-state")).toBe("complete");
    expect(view.container.firstElementChild?.getAttribute("data-filled-count")).toBe("6");
    view.unmount();
  });

  it("refuses a character the code does not accept", () => {
    const onChange = vi.fn();
    const view = render(<OtpInput onChange={onChange} />);
    const first = cellsOf(view.container)[0]!;
    const event = key(first, "a");
    expect(event.defaultPrevented).toBe(true);
    typeInto(first, "a");
    expect(onChange).not.toHaveBeenCalled();
    expect(cellsOf(view.container)[0]?.value).toBe("");

    // An accepted key is applied by the cell itself, so it replaces a filled cell.
    const alphanumeric = render(<OtpInput type="alphanumeric" />);
    expect(key(cellsOf(alphanumeric.container)[0]!, "a").defaultPrevented).toBe(true);
    expect(cellsOf(alphanumeric.container)[0]?.value).toBe("a");
    view.unmount();
    alphanumeric.unmount();
  });

  it("walks back with Backspace through an empty cell", () => {
    const onChange = vi.fn();
    const view = render(<OtpInput onChange={onChange} />);
    typeInto(cellsOf(view.container)[0]!, "1");
    expect(focusedIndex(view.container)).toBe(1);
    key(document.activeElement as Element, "Backspace");
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(cellsOf(view.container)[0]?.value).toBe("");
    expect(focusedIndex(view.container)).toBe(0);
    view.unmount();
  });

  it("moves with the arrow keys and Home/End", () => {
    const view = render(<OtpInput />);
    const first = cellsOf(view.container)[0]!;
    first.focus();
    key(first, "ArrowRight");
    expect(focusedIndex(view.container)).toBe(1);
    key(document.activeElement as Element, "End");
    expect(focusedIndex(view.container)).toBe(5);
    key(document.activeElement as Element, "ArrowRight");
    expect(focusedIndex(view.container)).toBe(5);
    key(document.activeElement as Element, "Home");
    expect(focusedIndex(view.container)).toBe(0);
    view.unmount();
  });

  it("distributes a pasted code across the cells", () => {
    const onChange = vi.fn();
    const onComplete = vi.fn();
    const view = render(<OtpInput onChange={onChange} onComplete={onComplete} />);
    paste(cellsOf(view.container)[0]!, "123456");
    expect(onChange).toHaveBeenLastCalledWith("123456");
    expect(onComplete).toHaveBeenCalledWith("123456");
    expect(cellsOf(view.container).map((cell) => cell.value)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
    ]);
    view.unmount();
  });

  it("groups the cells in runs with a hidden separator", () => {
    const view = render(<OtpInput length={6} groupSize={3} />);
    const groups = view.container.querySelectorAll('[data-part="group"]');
    expect(groups).toHaveLength(2);
    expect(groups[0]?.getAttribute("data-slot")).toBe("otp-input-group");
    expect(groups[0]?.querySelectorAll("[data-index]")).toHaveLength(3);
    const separators = view.container.querySelectorAll('[data-part="separator"]');
    expect(separators).toHaveLength(1);
    expect(separators[0]?.textContent).toBe("\u2013");
    expect(separators[0]?.getAttribute("aria-hidden")).toBe("true");
    view.unmount();
  });

  it("carries the code into a named form field", () => {
    // A controlled code, because an OTP has no defaultValue: the code is the
    // host's or the instance's, and a host that starts it writes `value`.
    const view = render(<OtpInput name="code" value="123" />);
    const carrier = view.container.querySelector<HTMLInputElement>(
      '[data-slot="otp-input-input"]',
    );
    expect(carrier?.type).toBe("hidden");
    expect(carrier?.name).toBe("code");
    expect(carrier?.value).toBe("123");
    expect(carrier?.getAttribute("data-part")).toBe("input");
    expect(view.container.firstElementChild?.getAttribute("data-filled-count")).toBe("3");
    view.unmount();
  });

  it("keeps a controlled code the host did not accept", () => {
    const onChange = vi.fn();
    const view = render(<OtpInput value="" onChange={onChange} />);
    typeInto(cellsOf(view.container)[0]!, "1");
    expect(onChange).toHaveBeenCalledWith("1");
    expect(cellsOf(view.container)[0]?.value).toBe("");

    view.rerender(<OtpInput value="42" onChange={onChange} />);
    const cells = cellsOf(view.container);
    expect(cells[0]?.value).toBe("4");
    expect(cells[1]?.value).toBe("2");
    view.unmount();
  });

  it("passes a stable id prefix to the cells and locks a disabled code", () => {
    const view = render(<OtpInput id="otp" disabled value="12" />);
    const cells = cellsOf(view.container);
    expect(cells[0]?.id).toBe("otp-cell-0");
    expect(cells[5]?.id).toBe("otp-cell-5");
    expect(cells[0]?.disabled).toBe(true);
    expect(cells[0]?.getAttribute("tabindex")).toBe("-1");
    expect(view.container.firstElementChild?.getAttribute("aria-disabled")).toBe("true");
    view.unmount();
  });

  it("does not warn about a controlled value without a change handler", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const view = render(<OtpInput value="1" />);
    typeInto(cellsOf(view.container)[0]!, "1");
    const warnings = error.mock.calls
      .map((call) => String(call[0]))
      .filter((message) => /value prop to a form field/iu.test(message));
    expect(warnings).toEqual([]);
    error.mockRestore();
    view.unmount();
  });
});
