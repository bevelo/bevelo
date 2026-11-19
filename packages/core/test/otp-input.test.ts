import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { otpInput, sanitizeOtp, toCells } from "../src/components/otp-input";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof otpInput>[0] = {}) {
  const instance = otpInput(options);
  document.body.append(instance.element);
  return instance;
}

type Instance = ReturnType<typeof otpInput>;

const cellsOf = (instance: Instance): HTMLInputElement[] => [
  ...instance.element.querySelectorAll("input"),
];

function typeCell(cell: HTMLInputElement, text: string): void {
  cell.value = text;
  cell.dispatchEvent(new Event("input", { bubbles: true }));
}

function press(cell: Element, key: string): boolean {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  cell.dispatchEvent(event);
  return event.defaultPrevented;
}

function paste(cell: Element, text: string): void {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { getData: () => text } });
  cell.dispatchEvent(event);
}

function fill(instance: Instance, code: string): void {
  const cells = cellsOf(instance);
  [...code].forEach((character, index) => {
    const cell = cells[index];
    if (cell) {
      typeCell(cell, character);
      settle();
    }
  });
}

describe("otp-input", () => {
  it("renders one labelled cell per length with a named group", () => {
    const instance = mount({ label: "Verify" });
    const cells = cellsOf(instance);
    expect(instance.element.getAttribute("role")).toBe("group");
    expect(instance.element.getAttribute("aria-label")).toBe("Verify");
    expect(cells.length).toBe(6);
    expect(cells[0]?.getAttribute("aria-label")).toBe("Digit 1 of 6");
    expect(cells[5]?.getAttribute("aria-label")).toBe("Digit 6 of 6");
    expect(cells.every((cell) => cell.getAttribute("maxlength") === "1")).toBe(true);
    expect(cells[0]?.getAttribute("inputmode")).toBe("numeric");
  });

  it("takes its cell count from length and its inputmode from type", () => {
    const instance = mount({ length: 4, type: "alphanumeric" });
    const cells = cellsOf(instance);
    expect(cells.length).toBe(4);
    expect(cells[0]?.getAttribute("aria-label")).toBe("Digit 1 of 4");
    expect(cells[0]?.getAttribute("inputmode")).toBe("text");
    expect(instance.element.getAttribute("data-length")).toBe("4");
  });

  it("keeps exactly one cell in the tab order", () => {
    const instance = mount({ length: 4 });
    const tabs = cellsOf(instance).filter((cell) => cell.getAttribute("tabindex") === "0");
    expect(tabs.length).toBe(1);
    expect(tabs[0]).toBe(cellsOf(instance)[0]);
  });

  it("types a digit, advances focus and reports the value", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    const cells = cellsOf(instance);
    cells[0]?.focus();
    typeCell(cells[0] as HTMLInputElement, "7");
    settle();
    expect(cells[0]?.value).toBe("7");
    expect(instance.api.value()).toBe("7");
    expect(onValueChange).toHaveBeenCalledWith("7");
    expect(document.activeElement).toBe(cells[1]);
    expect(cells[1]?.getAttribute("tabindex")).toBe("0");
    expect(cells[0]?.getAttribute("tabindex")).toBe("-1");
  });

  it("fills successive cells as more digits arrive", () => {
    const instance = mount();
    fill(instance, "123");
    const cells = cellsOf(instance);
    expect(cells.map((cell) => cell.value).slice(0, 3)).toEqual(["1", "2", "3"]);
    expect(instance.element.getAttribute("data-filled-count")).toBe("3");
    expect(instance.element.getAttribute("data-state")).toBe("incomplete");
  });

  it("reports completion exactly once for a complete code", () => {
    const onComplete = vi.fn();
    const onValueChange = vi.fn();
    const instance = mount({ onComplete, onValueChange });
    fill(instance, "123456");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith("123456");
    expect(instance.element.getAttribute("data-state")).toBe("complete");
    const last = cellsOf(instance)[5] as HTMLInputElement;
    typeCell(last, "6");
    settle();
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith("123456");
  });

  it("reports completion again after the code becomes incomplete", () => {
    const onComplete = vi.fn();
    const instance = mount({ onComplete });
    fill(instance, "123456");
    const last = cellsOf(instance)[5] as HTMLInputElement;
    last.focus();
    press(last, "Delete");
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("incomplete");
    typeCell(last, "9");
    settle();
    expect(onComplete).toHaveBeenCalledTimes(2);
    expect(onComplete).toHaveBeenLastCalledWith("123459");
  });

  it("clears a filled cell with Backspace and stays on it", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    const cells = cellsOf(instance);
    fill(instance, "1");
    cells[0]?.focus();
    expect(press(cells[0] as HTMLElement, "Backspace")).toBe(true);
    settle();
    expect(cells[0]?.value).toBe("");
    expect(document.activeElement).toBe(cells[0]);
    expect(onValueChange).toHaveBeenLastCalledWith("");
  });

  it("walks back through an empty cell on Backspace", () => {
    const instance = mount();
    fill(instance, "1");
    const cells = cellsOf(instance);
    expect(document.activeElement).toBe(cells[1]);
    press(cells[1] as HTMLElement, "Backspace");
    settle();
    expect(cells[0]?.value).toBe("");
    expect(document.activeElement).toBe(cells[0]);
    expect(instance.api.value()).toBe("");
  });

  it("clears the current cell with Delete without moving focus", () => {
    const instance = mount();
    const cells = cellsOf(instance);
    fill(instance, "12");
    cells[1]?.focus();
    expect(press(cells[1] as HTMLElement, "Delete")).toBe(true);
    settle();
    expect(cells[1]?.value).toBe("");
    expect(document.activeElement).toBe(cells[1]);
    expect(instance.api.value()).toBe("1");
  });

  it("moves with the arrow keys and Home/End", () => {
    const instance = mount({ length: 4 });
    const cells = cellsOf(instance);
    cells[0]?.focus();
    expect(press(cells[0] as HTMLElement, "ArrowRight")).toBe(true);
    expect(document.activeElement).toBe(cells[1]);
    press(cells[1] as HTMLElement, "End");
    expect(document.activeElement).toBe(cells[3]);
    press(cells[3] as HTMLElement, "ArrowLeft");
    expect(document.activeElement).toBe(cells[2]);
    press(cells[2] as HTMLElement, "Home");
    expect(document.activeElement).toBe(cells[0]);
    press(cells[0] as HTMLElement, "ArrowLeft");
    expect(document.activeElement).toBe(cells[0]);
  });

  it("distributes a pasted code across the cells and completes once", () => {
    const onComplete = vi.fn();
    const instance = mount({ onComplete });
    const cells = cellsOf(instance);
    cells[0]?.focus();
    paste(cells[0] as HTMLElement, "409867");
    settle();
    expect(cells.map((cell) => cell.value).join("")).toBe("409867");
    expect(instance.api.value()).toBe("409867");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith("409867");
  });

  it("distributes a paste that starts in the middle and strips separators", () => {
    const instance = mount();
    const cells = cellsOf(instance);
    cells[2]?.focus();
    paste(cells[2] as HTMLElement, "12-34");
    settle();
    expect(cells.map((cell) => cell.value)).toEqual(["", "", "1", "2", "3", "4"]);
    expect(instance.api.value()).toBe("1234");
  });

  it("refuses characters the type does not accept", () => {
    const instance = mount({ type: "numeric" });
    const cell = cellsOf(instance)[0] as HTMLInputElement;
    cell.focus();
    expect(press(cell, "a")).toBe(true);
    typeCell(cell, "a");
    settle();
    expect(cell.value).toBe("");
    expect(instance.api.value()).toBe("");
    expect(instance.element.getAttribute("data-filled-count")).toBe("0");
  });

  it("accepts letters when the type is alphanumeric", () => {
    const instance = mount({ type: "alphanumeric" });
    const cell = cellsOf(instance)[0] as HTMLInputElement;
    cell.focus();
    typeCell(cell, "A");
    settle();
    expect(cell.value).toBe("A");
    expect(instance.api.value()).toBe("A");
    expect(press(cell, "b")).toBe(false);
  });

  it("renders a controlled value and lets the host reject an edit", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: "123", onValueChange });
    const cells = cellsOf(instance);
    expect(cells.map((cell) => cell.value).slice(0, 3)).toEqual(["1", "2", "3"]);
    expect(instance.api.value()).toBe("123");
    typeCell(cells[3] as HTMLInputElement, "9");
    settle();
    expect(onValueChange).toHaveBeenCalledWith("1239");
    expect(cells[3]?.value).toBe("");
    expect(instance.api.value()).toBe("123");
  });

  it("follows a controlled value update and accepts an array", () => {
    const instance = mount({ value: "12" });
    instance.update({ value: ["9", "8", "7", "6", "5", "4"] });
    settle();
    expect(cellsOf(instance).map((cell) => cell.value).join("")).toBe("987654");
    expect(instance.element.getAttribute("data-state")).toBe("complete");
  });

  it("overwrites cells that were typed into when a controlled update arrives", () => {
    const instance = mount({ value: "12" });
    const cells = cellsOf(instance);
    // Typing marks the DOM value dirty; a patch of the value attribute alone
    // would not reach it.
    cells[2]?.focus();
    typeCell(cells[2] as HTMLInputElement, "3");
    settle();
    instance.update({ value: "987654" });
    settle();
    expect(cellsOf(instance).map((cell) => cell.value)).toEqual([
      "9",
      "8",
      "7",
      "6",
      "5",
      "4",
    ]);
  });

  it("refuses edits while readOnly but keeps the cells focusable", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: "12", readOnly: true, onValueChange });
    const cells = cellsOf(instance);
    expect(cells[0]?.hasAttribute("readonly")).toBe(true);
    expect(cells[0]?.hasAttribute("disabled")).toBe(false);
    expect(cells[0]?.getAttribute("aria-readonly")).toBe("true");
    cells[0]?.focus();
    expect(document.activeElement).toBe(cells[0]);
    typeCell(cells[0] as HTMLInputElement, "5");
    press(cells[0] as HTMLElement, "Backspace");
    settle();
    expect(instance.api.value()).toBe("12");
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("marks a disabled group and keeps every cell out of the tab order", () => {
    const onValueChange = vi.fn();
    const instance = mount({ disabled: true, onValueChange });
    const cells = cellsOf(instance);
    expect(instance.element.getAttribute("data-disabled")).toBe("");
    expect(instance.element.getAttribute("aria-disabled")).toBe("true");
    expect(cells.every((cell) => cell.disabled)).toBe(true);
    expect(cells.every((cell) => cell.getAttribute("tabindex") === "-1")).toBe(true);
    typeCell(cells[0] as HTMLInputElement, "1");
    press(cells[0] as HTMLElement, "ArrowRight");
    settle();
    expect(instance.api.value()).toBe("");
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("exposes value, setValue, clear and focus through its api", () => {
    const onComplete = vi.fn();
    const instance = mount({ onComplete });
    instance.api.setValue("123456");
    settle();
    expect(instance.api.value()).toBe("123456");
    expect(onComplete).toHaveBeenCalledWith("123456");
    instance.api.clear();
    settle();
    expect(instance.api.value()).toBe("");
    expect(cellsOf(instance).every((cell) => cell.value === "")).toBe(true);
    instance.api.focus(2);
    expect(document.activeElement).toBe(cellsOf(instance)[2]);
  });

  it("re-renders when length changes and normalizes the code", () => {
    const instance = mount({ length: 4, value: "1234" });
    expect(cellsOf(instance).length).toBe(4);
    instance.update({ length: 6, value: "1234" });
    settle();
    expect(cellsOf(instance).length).toBe(6);
    expect(cellsOf(instance).map((cell) => cell.value)).toEqual(["1", "2", "3", "4", "", ""]);
    expect(instance.element.getAttribute("data-length")).toBe("6");
  });

  it("stays inert after dispose", () => {
    const instance = mount({ value: "12", label: "Before" });
    instance.dispose();
    instance.update({ label: "After", length: 8 });
    settle();
    expect(instance.element.getAttribute("aria-label")).toBe("Before");
    expect(cellsOf(instance).length).toBe(6);
  });

  it("keeps its pure helpers honest", () => {
    expect(toCells("12", 4)).toEqual(["1", "2", "", ""]);
    expect(toCells(["a", "b"], 3)).toEqual(["a", "b", ""]);
    expect(toCells(undefined, 2)).toEqual(["", ""]);
    expect(sanitizeOtp("1a2 b", "numeric")).toBe("12");
    expect(sanitizeOtp("1a2-", "alphanumeric")).toBe("1a2");
  });
});
describe("otp-input ids", () => {
  it("derives one id per cell from the id prop on two instances", () => {
    const a = mount({ id: "code", length: 4 });
    const b = mount({ id: "code", length: 4 });
    for (const instance of [a, b]) {
      expect(cellsOf(instance).map((cell) => cell.id)).toEqual([
        "code-cell-0",
        "code-cell-1",
        "code-cell-2",
        "code-cell-3",
      ]);
    }
  });

  it("generates no cell ids when no id is passed, so nothing can collide", () => {
    const a = mount({ length: 4 });
    const b = mount({ length: 4 });
    for (const instance of [a, b]) {
      expect(instance.element.querySelectorAll("[id]")).toHaveLength(0);
    }
  });
});

describe("form participation", () => {
  it("submits the code through a hidden input when named", () => {
    const instance = mount({ name: "code", value: "123456" });
    const carrier = instance.element.querySelector<HTMLInputElement>(
      "input[data-form-value]",
    );
    expect(carrier?.type).toBe("hidden");
    expect(carrier?.name).toBe("code");
    expect(carrier?.value).toBe("123456");
  });
});
