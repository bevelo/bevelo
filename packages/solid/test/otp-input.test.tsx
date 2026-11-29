// The OTP input on Solid's headless path: the primitive owns the code and the
// roving tab stop and *asks* for focus; Solid owns the cells and carries the
// request out.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { OtpInput } from "../src/otp-input";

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

const cellsOf = (root: HTMLElement): HTMLInputElement[] => [
  ...root.querySelectorAll<HTMLInputElement>("[data-index]"),
];

const typeInto = (input: HTMLInputElement, text: string): void => {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

const key = (element: Element, name: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
  });
  element.dispatchEvent(event);
  return event;
};

const paste = (input: HTMLInputElement, text: string): void => {
  const event = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, "clipboardData", {
    value: { getData: (type: string) => (type === "text" ? text : "") },
  });
  input.dispatchEvent(event);
};

const focusedIndex = (root: HTMLElement): number | undefined => {
  const active = root.ownerDocument.activeElement;
  if (!(active instanceof HTMLInputElement)) {
    return undefined;
  }
  const index = active.getAttribute("data-index");
  return index === null ? undefined : Number(index);
};

describe("Solid OtpInput", () => {
  it("renders one cell per position with a single tab stop", () => {
    const view = renderView(() => <OtpInput label="Code" length={6} />);
    const root = view.firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("data-slot")).toBe("otp-input");
    expect(root.getAttribute("aria-label")).toBe("Code");
    expect(root.getAttribute("data-length")).toBe("6");
    const cells = cellsOf(view);
    expect(cells).toHaveLength(6);
    expect(cells[0]?.getAttribute("aria-label")).toBe("Digit 1 of 6");
    expect(cells[0]?.getAttribute("maxlength")).toBe("1");
    expect(cells[0]?.getAttribute("tabindex")).toBe("0");
    expect(cells[1]?.getAttribute("tabindex")).toBe("-1");
    expect(cells[0]?.getAttribute("autocomplete")).toBe("one-time-code");
  });

  it("fills a cell, reports the code and advances the caret", () => {
    const onChange = vi.fn();
    const view = renderView(() => <OtpInput onChange={onChange} />);
    typeInto(cellsOf(view)[0]!, "1");
    expect(onChange).toHaveBeenLastCalledWith("1");
    expect(cellsOf(view)[0]?.value).toBe("1");
    expect(focusedIndex(view)).toBe(1);
    expect(cellsOf(view)[1]?.getAttribute("tabindex")).toBe("0");
  });

  it("reports completion once when the last cell is filled", () => {
    const onChange = vi.fn();
    const onComplete = vi.fn();
    const view = renderView(() => (
      <OtpInput onChange={onChange} onComplete={onComplete} />
    ));
    cellsOf(view)[0]!.focus();
    for (const digit of ["1", "2", "3", "4", "5"]) {
      typeInto(document.activeElement as HTMLInputElement, digit);
    }
    expect(onComplete).not.toHaveBeenCalled();
    typeInto(document.activeElement as HTMLInputElement, "6");
    expect(onChange).toHaveBeenLastCalledWith("123456");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(view.firstElementChild?.getAttribute("data-state")).toBe("complete");
  });

  it("refuses a character a numeric code does not accept", () => {
    const onChange = vi.fn();
    const view = renderView(() => <OtpInput onChange={onChange} />);
    const first = cellsOf(view)[0]!;
    expect(key(first, "a").defaultPrevented).toBe(true);
    typeInto(first, "a");
    expect(onChange).not.toHaveBeenCalled();
    // The state is the truth: the refused letter does not stay in the cell.
    expect(cellsOf(view)[0]?.value).toBe("");
  });

  it("walks back with Backspace through an empty cell", () => {
    const onChange = vi.fn();
    const view = renderView(() => <OtpInput onChange={onChange} />);
    typeInto(cellsOf(view)[0]!, "1");
    expect(focusedIndex(view)).toBe(1);
    key(document.activeElement as Element, "Backspace");
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(cellsOf(view)[0]?.value).toBe("");
    expect(focusedIndex(view)).toBe(0);
  });

  it("distributes a pasted code and groups the cells", () => {
    const onChange = vi.fn();
    const onComplete = vi.fn();
    const view = renderView(() => (
      <OtpInput length={6} groupSize={3} onChange={onChange} onComplete={onComplete} />
    ));
    const groups = view.querySelectorAll('[data-part="group"]');
    expect(groups).toHaveLength(2);
    expect(groups[0]?.querySelectorAll("[data-index]")).toHaveLength(3);
    const separators = view.querySelectorAll('[data-part="separator"]');
    expect(separators).toHaveLength(1);
    expect(separators[0]?.textContent).toBe("\u2013");

    paste(cellsOf(view)[0]!, "123456");
    expect(onChange).toHaveBeenLastCalledWith("123456");
    expect(onComplete).toHaveBeenCalledWith("123456");
    expect(cellsOf(view).map((cell) => cell.value)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
    ]);
  });

  it("carries the code into a named form field and keeps a controlled code", () => {
    const onChange = vi.fn();
    const [value, setValue] = createSignal<readonly string[]>([]);
    const view = renderView(() => (
      <OtpInput name="code" value={value()} onChange={onChange} id="otp" />
    ));
    const carrier = view.querySelector<HTMLInputElement>('[data-slot="otp-input-input"]');
    expect(carrier?.type).toBe("hidden");
    expect(carrier?.name).toBe("code");
    expect(cellsOf(view)[0]?.id).toBe("otp-cell-0");

    typeInto(cellsOf(view)[0]!, "1");
    expect(onChange).toHaveBeenCalledWith("1");
    expect(cellsOf(view)[0]?.value).toBe("");
    setValue(["4", "2"]);
    expect(cellsOf(view)[0]?.value).toBe("4");
    expect(cellsOf(view)[1]?.value).toBe("2");
    expect(carrier?.value).toBe("42");
  });

  it("locks a disabled code", () => {
    const view = renderView(() => <OtpInput disabled value="12" />);
    expect(cellsOf(view)[0]?.disabled).toBe(true);
    expect(cellsOf(view)[0]?.getAttribute("tabindex")).toBe("-1");
    expect(view.firstElementChild?.getAttribute("aria-disabled")).toBe("true");
  });
});
