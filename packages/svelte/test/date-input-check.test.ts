// The date input's parsing, committing, keyboard stepping, and picker contract in svelte.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import DateInput from "../src/date-input.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountDate(props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(DateInput, { target, props }) as never);
  flushSync();
  return target;
}
const fieldOf = (root: ParentNode): HTMLInputElement => root.querySelector("input") as HTMLInputElement;
const pickerOf = (root: ParentNode): HTMLElement | null => root.querySelector("button[data-picker-toggle]");
const day = (year: number, month: number, day: number): { year: number; month: number; day: number } => ({ year, month, day });
const typeInto = (element: HTMLInputElement, value: string): void => {
  element.value = value;
  element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  flushSync();
};
const key = (element: Element, key: string, shiftKey = false): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  flushSync();
  return event;
};
const blur = (element: HTMLElement): void => {
  element.dispatchEvent(new FocusEvent("blur"));
  flushSync();
};
const click = (element: Element): MouseEvent => {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  flushSync();
  return event;
};

describe("svelte date input", () => {
  it("renders the field row, input, and picker button", () => {
    const view = mountDate({ label: "Start date" });
    expect(fieldOf(view).getAttribute("inputmode")).toBe("numeric");
    expect(fieldOf(view).getAttribute("aria-label")).toBe("Start date");
    expect((view.firstElementChild as HTMLElement).getAttribute("data-state")).toBe("empty");
    expect(pickerOf(view)?.getAttribute("aria-label")).toBe("Choose date, Start date");
    expect(pickerOf(view)?.querySelector("[data-picker-icon]")?.textContent).toBe("▾");
  });

  it("clears a committed value on an unbound field", () => {
    const onChange = vi.fn();
    const view = mountDate({ onChange });
    typeInto(fieldOf(view), "2024-03-05");
    blur(fieldOf(view));
    expect(onChange).toHaveBeenLastCalledWith(day(2024, 3, 5));
    typeInto(fieldOf(view), "");
    blur(fieldOf(view));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    expect((view.firstElementChild as HTMLElement).getAttribute("data-state")).toBe("empty");
  });

  it("shows the default value as ISO", () => {
    const view = mountDate({ defaultValue: day(2024, 3, 5) });
    expect(fieldOf(view).value).toBe("2024-03-05");
    expect((view.firstElementChild as HTMLElement).getAttribute("data-state")).toBe("filled");
  });

  it("keeps raw text while typing and commits on blur", () => {
    const onChange = vi.fn();
    const view = mountDate({ onChange });
    typeInto(fieldOf(view), "3/5/2024");
    expect(onChange).not.toHaveBeenCalled();
    expect(fieldOf(view).value).toBe("3/5/2024");
    blur(fieldOf(view));
    expect(onChange).toHaveBeenCalledWith(day(2024, 3, 5));
    expect(fieldOf(view).value).toBe("2024-03-05");
  });

  it("commits on Enter", () => {
    const onChange = vi.fn();
    const view = mountDate({ onChange });
    typeInto(fieldOf(view), "2024-12-31");
    key(fieldOf(view), "Enter");
    expect(onChange).toHaveBeenCalledWith(day(2024, 12, 31));
  });

  it("marks unparseable text invalid and keeps it visible", () => {
    const onInvalid = vi.fn();
    const onChange = vi.fn();
    const view = mountDate({ onInvalid, onChange });
    typeInto(fieldOf(view), "not a date");
    blur(fieldOf(view));
    expect(onInvalid).toHaveBeenCalledWith("not a date");
    expect(onChange).not.toHaveBeenCalled();
    expect(fieldOf(view).value).toBe("not a date");
    expect(fieldOf(view).getAttribute("aria-invalid")).toBe("true");
  });

  it("steps with the arrows and a week with Shift", () => {
    const onChange = vi.fn();
    const view = mountDate({ defaultValue: day(2024, 3, 10), onChange });
    expect(key(fieldOf(view), "ArrowUp").defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(day(2024, 3, 11));
    key(fieldOf(view), "ArrowUp", true);
    expect(onChange).toHaveBeenLastCalledWith(day(2024, 3, 18));
    expect(fieldOf(view).value).toBe("2024-03-18");
  });

  it("reports a picker request and renders no panel", () => {
    const onOpenPicker = vi.fn();
    const view = mountDate({ onOpenPicker });
    const event = click(pickerOf(view)!);
    expect(onOpenPicker).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(view.querySelector("[role='dialog']")).toBeNull();
  });

  it("omits the picker when not pickable and mirrors disabled/readOnly", () => {
    const view = mountDate({ pickable: false });
    expect(pickerOf(view)).toBeNull();
    const disabled = mountDate({ disabled: true });
    expect(fieldOf(disabled).disabled).toBe(true);
    const readOnly = mountDate({ readOnly: true });
    expect(fieldOf(readOnly).readOnly).toBe(true);
  });
});
