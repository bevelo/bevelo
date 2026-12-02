// The OTP input's cell machine, focus movement, completion, and carrier in svelte.
import { flushSync, mount, unmount } from "svelte";
import type { Component } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import OtpInput from "../src/otp-input.svelte";
import BindHarness from "./form-bind-harness.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountOtp(
  props: Record<string, unknown>,
  component: Component<never> = OtpInput as Component<never>,
): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component, { target, props: props as never }) as never);
  flushSync();
  return target;
}
const cellsOf = (root: ParentNode): HTMLInputElement[] => [...root.querySelectorAll<HTMLInputElement>("[data-index]")];
const focusedIndex = (): number => Number((document.activeElement as HTMLElement | null)?.getAttribute("data-index"));
const typeInto = (element: HTMLInputElement, value: string): void => {
  element.value = value;
  element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  flushSync();
};
const key = (element: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  flushSync();
  return event;
};

describe("svelte otp input", () => {
  it("renders one cell per position with a single tab stop", () => {
    const view = mountOtp({ label: "Code", length: 6 });
    expect((view.firstElementChild as HTMLElement).getAttribute("role")).toBe("group");
    expect(cellsOf(view)).toHaveLength(6);
    expect(cellsOf(view)[0]?.getAttribute("aria-label")).toBe("Digit 1 of 6");
    expect(cellsOf(view)[0]?.getAttribute("tabindex")).toBe("0");
    expect(cellsOf(view)[1]?.getAttribute("tabindex")).toBe("-1");
  });

  it("fills a cell, reports the code, and advances the caret", () => {
    const onChange = vi.fn();
    const view = mountOtp({ onChange });
    typeInto(cellsOf(view)[0]!, "1");
    expect(onChange).toHaveBeenLastCalledWith("1");
    expect(cellsOf(view)[0]?.value).toBe("1");
    expect(focusedIndex()).toBe(1);
    expect(cellsOf(view)[1]?.getAttribute("tabindex")).toBe("0");
  });

  it("reports completion once when the last cell is filled", () => {
    const onChange = vi.fn();
    const onComplete = vi.fn();
    const view = mountOtp({ onChange, onComplete });
    cellsOf(view)[0]!.focus();
    for (const digit of ["1", "2", "3", "4", "5"]) typeInto(document.activeElement as HTMLInputElement, digit);
    expect(onComplete).not.toHaveBeenCalled();
    typeInto(document.activeElement as HTMLInputElement, "6");
    expect(onChange).toHaveBeenLastCalledWith("123456");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(view.firstElementChild?.getAttribute("data-state")).toBe("complete");
  });

  it("refuses a character a numeric code does not accept", () => {
    const onChange = vi.fn();
    const view = mountOtp({ onChange });
    const first = cellsOf(view)[0]!;
    expect(key(first, "a").defaultPrevented).toBe(true);
    typeInto(first, "a");
    expect(onChange).not.toHaveBeenCalled();
    expect(cellsOf(view)[0]?.value).toBe("");
  });

  it("accepts letters when the code is alphanumeric", () => {
    const onChange = vi.fn();
    const view = mountOtp({ type: "alphanumeric", onChange });
    expect(cellsOf(view)[0]?.getAttribute("inputmode")).toBe("text");
    typeInto(cellsOf(view)[0]!, "a");
    expect(onChange).toHaveBeenLastCalledWith("a");
    expect(cellsOf(view)[0]?.value).toBe("a");
  });

  it("walks back with Backspace through an empty cell", () => {
    const onChange = vi.fn();
    const view = mountOtp({ onChange });
    typeInto(cellsOf(view)[0]!, "1");
    expect(focusedIndex()).toBe(1);
    key(document.activeElement as Element, "Backspace");
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(cellsOf(view)[0]?.value).toBe("");
    expect(focusedIndex()).toBe(0);
  });

  it("groups the cells and renders separators", () => {
    const view = mountOtp({ length: 6, groupSize: 3 });
    const groups = view.querySelectorAll('[data-part="group"]');
    expect(groups).toHaveLength(2);
    expect(groups[0]?.querySelectorAll("[data-index]")).toHaveLength(3);
    expect(view.querySelectorAll('[data-part="separator"]')).toHaveLength(1);
  });

  it("carries the code into a named form field and keeps a controlled code", () => {
    const onChange = vi.fn();
    const view = mountOtp(
      { kind: "otp-input", initial: "", refuse: true, props: { name: "code", onChange, id: "otp" } },
      BindHarness,
    );
    const carrier = view.querySelector<HTMLInputElement>('[data-slot="otp-input-input"]');
    expect(carrier?.type).toBe("hidden");
    expect(carrier?.name).toBe("code");
    expect(cellsOf(view)[0]?.id).toBe("otp-cell-0");
    typeInto(cellsOf(view)[0]!, "1");
    expect(onChange).toHaveBeenCalledWith("1");
    expect(cellsOf(view)[0]?.value).toBe("");
  });

  it("locks a disabled code", () => {
    const view = mountOtp({ disabled: true, value: ["1", "2"] });
    expect(cellsOf(view)[0]?.disabled).toBe(true);
    expect(cellsOf(view)[0]?.getAttribute("tabindex")).toBe("-1");
    expect(view.firstElementChild?.getAttribute("aria-disabled")).toBe("true");
  });
});
