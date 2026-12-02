// The number input's stepping, commit, bounds, and hidden carrier behavior in svelte.
import { flushSync, mount, unmount } from "svelte";
import type { Component } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import NumberInput from "../src/number-input.svelte";
import BindHarness from "./form-bind-harness.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountNumber(
  props: Record<string, unknown>,
  component: Component<never> = NumberInput as Component<never>,
): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component, { target, props: props as never }) as never);
  flushSync();
  return target;
}
const controlOf = (root: ParentNode): HTMLInputElement => root.querySelector("[role='spinbutton']") as HTMLInputElement;
const click = (element: Element, detail = 0): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail }));
  flushSync();
};
const key = (element: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  flushSync();
  return event;
};
const typeInto = (element: HTMLInputElement, value: string): void => {
  element.value = value;
  element.dispatchEvent(new InputEvent("input", { bubbles: true }));
  flushSync();
};
const blur = (element: HTMLElement): void => {
  element.dispatchEvent(new FocusEvent("blur"));
  flushSync();
};

describe("svelte number input", () => {
  it("renders the spinbutton contract", () => {
    const view = mountNumber({ label: "Seats", defaultValue: 3, min: 1, max: 8 });
    expect((view.firstElementChild as HTMLElement).getAttribute("data-value")).toBe("3");
    const control = controlOf(view);
    expect(control.value).toBe("3");
    expect(control.getAttribute("aria-valuemin")).toBe("1");
    expect(control.getAttribute("aria-valuemax")).toBe("8");
    expect(control.getAttribute("aria-valuenow")).toBe("3");
    expect(view.querySelector("[data-step='up']")).not.toBeNull();
    expect(view.querySelector("[data-step='down']")).not.toBeNull();
  });

  it("steps on programmatic clicks but leaves pointer clicks to repeat", () => {
    const onChange = vi.fn();
    const view = mountNumber({ defaultValue: 3, onChange });
    click(view.querySelector("[data-step='up']")!, 0);
    expect(onChange).toHaveBeenCalledWith(4);
    expect(controlOf(view).value).toBe("4");
    click(view.querySelector("[data-step='up']")!, 1);
    expect(onChange).toHaveBeenCalledTimes(1);
    click(view.querySelector("[data-step='down']")!, 0);
    expect(onChange).toHaveBeenLastCalledWith(3);
  });

  it("commits on blur and Enter while clamping to bounds", () => {
    const onChange = vi.fn();
    const view = mountNumber({ defaultValue: 3, min: 1, max: 8, onChange });
    typeInto(controlOf(view), "99");
    blur(controlOf(view));
    expect(onChange).toHaveBeenLastCalledWith(8);
    expect(controlOf(view).value).toBe("8");
    typeInto(controlOf(view), "5");
    key(controlOf(view), "Enter");
    expect(onChange).toHaveBeenLastCalledWith(5);
    expect(controlOf(view).value).toBe("5");
  });

  it("steps with arrows, pages, and edges", () => {
    const onChange = vi.fn();
    const view = mountNumber({ defaultValue: 3, min: 1, max: 8, onChange });
    const control = controlOf(view);
    expect(key(control, "ArrowUp").defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(4);
    key(control, "PageUp");
    expect(onChange).toHaveBeenLastCalledWith(8);
    key(control, "Home");
    expect(onChange).toHaveBeenLastCalledWith(1);
    key(control, "End");
    expect(onChange).toHaveBeenLastCalledWith(8);
  });

  it("keeps a controlled value", () => {
    const onChange = vi.fn();
    const view = mountNumber({ kind: "number-input", initial: 3, refuse: true, props: { onChange } }, BindHarness);
    click(view.querySelector("[data-step='up']")!, 0);
    expect(onChange).toHaveBeenCalledWith(4);
    expect(controlOf(view).value).toBe("3");
  });

  it("carries the formatted value into a named form field", () => {
    const view = mountNumber({ defaultValue: 3, name: "seats" });
    const carrier = view.querySelector<HTMLInputElement>("[data-slot='number-input-hidden-input']");
    expect(carrier?.type).toBe("hidden");
    expect(carrier?.name).toBe("seats");
    expect(carrier?.value).toBe("3");
    expect(carrier?.getAttribute("aria-hidden")).toBe("true");
  });

  it("locks a readOnly field against gestures", () => {
    const onChange = vi.fn();
    const view = mountNumber({ readOnly: true, defaultValue: 3, onChange });
    key(controlOf(view), "ArrowUp");
    click(view.querySelector("[data-step='up']")!, 0);
    expect(onChange).not.toHaveBeenCalled();
    expect(controlOf(view).value).toBe("3");
  });
});
