// The number input on Solid's headless path.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { NumberInput } from "../src/number-input";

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

const controlOf = (root: HTMLElement): HTMLInputElement => {
  const found = root.querySelector<HTMLInputElement>('[role="spinbutton"]');
  if (found === null) {
    throw new Error("no number field");
  }
  return found;
};

const typeInto = (input: HTMLInputElement, text: string): void => {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

const key = (element: Element, name: string, shiftKey = false): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", {
    key: name,
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  element.dispatchEvent(event);
  return event;
};

const blur = (input: HTMLInputElement): void => {
  input.focus();
  input.blur();
};

const clickWithDetail = (element: Element, detail: number): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail }));
};

describe("Solid NumberInput", () => {
  it("renders the root, the group, the spinbutton and both step buttons", () => {
    const view = renderView(() => (
      <NumberInput label="Seats" defaultValue={3} min={1} max={8} />
    ));
    const root = view.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-slot")).toBe("number-input");
    expect(root.getAttribute("data-state")).toBe("filled");
    expect(root.getAttribute("data-value")).toBe("3");
    expect(view.querySelector('[data-part="group"]')?.getAttribute("data-slot")).toBe(
      "number-input-group",
    );
    const control = controlOf(view);
    expect(control.value).toBe("3");
    expect(control.getAttribute("role")).toBe("spinbutton");
    expect(control.getAttribute("aria-valuemin")).toBe("1");
    expect(control.getAttribute("aria-valuemax")).toBe("8");
    expect(control.getAttribute("aria-valuenow")).toBe("3");
    expect(control.getAttribute("aria-label")).toBe("Seats");
    expect(view.querySelector('[data-step="down"]')?.getAttribute("aria-label")).toBe(
      "Decrease",
    );
    expect(view.querySelector('[data-step="up"]')?.getAttribute("aria-label")).toBe("Increase");
    expect(view.querySelector('[data-slot="number-input-hidden-input"]')).toBeNull();
  });

  it("steps from a programmatic click and leaves a pointer press to the repeat", () => {
    const onChange = vi.fn();
    const view = renderView(() => <NumberInput defaultValue={3} onChange={onChange} />);
    clickWithDetail(view.querySelector('[data-step="up"]')!, 0);
    expect(onChange).toHaveBeenCalledWith(4);
    expect(controlOf(view).value).toBe("4");
    clickWithDetail(view.querySelector('[data-step="up"]')!, 1);
    expect(onChange).toHaveBeenCalledTimes(1);
    clickWithDetail(view.querySelector('[data-step="down"]')!, 0);
    expect(onChange).toHaveBeenLastCalledWith(3);
  });

  it("commits on blur and Enter, clamping to the bounds", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <NumberInput defaultValue={3} min={1} max={8} onChange={onChange} />
    ));
    const control = controlOf(view);
    typeInto(control, "99");
    expect(controlOf(view).value).toBe("99");
    blur(control);
    expect(onChange).toHaveBeenLastCalledWith(8);
    expect(controlOf(view).value).toBe("8");

    typeInto(controlOf(view), "5");
    key(controlOf(view), "Enter");
    expect(onChange).toHaveBeenLastCalledWith(5);
    expect(controlOf(view).value).toBe("5");
  });

  it("steps with the arrows, pages and edges", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <NumberInput defaultValue={3} min={1} max={8} onChange={onChange} />
    ));
    const control = controlOf(view);
    expect(key(control, "ArrowUp").defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(4);
    key(control, "PageUp");
    expect(onChange).toHaveBeenLastCalledWith(8);
    key(control, "Home");
    expect(onChange).toHaveBeenLastCalledWith(1);
    key(control, "End");
    expect(onChange).toHaveBeenLastCalledWith(8);
    key(control, "ArrowUp", true);
    expect(onChange).toHaveBeenLastCalledWith(8);
  });

  it("carries the formatted value into a named form field", () => {
    const view = renderView(() => <NumberInput defaultValue={3} name="seats" />);
    const carrier = view.querySelector<HTMLInputElement>(
      '[data-slot="number-input-hidden-input"]',
    );
    expect(carrier?.type).toBe("hidden");
    expect(carrier?.name).toBe("seats");
    expect(carrier?.value).toBe("3");
    expect(carrier?.getAttribute("data-part")).toBe("input");
    expect(carrier?.getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps a controlled value and reports through a lone alias", () => {
    const onChange = vi.fn();
    const [value, setValue] = createSignal(3);
    const view = renderView(() => (
      <NumberInput value={value()} onChange={onChange} />
    ));
    clickWithDetail(view.querySelector('[data-step="up"]')!, 0);
    expect(onChange).toHaveBeenCalledWith(4);
    expect(controlOf(view).value).toBe("3");
    setValue(4);
    expect(controlOf(view).value).toBe("4");

    const onValueChange = vi.fn();
    dispose?.();
    dispose = undefined;
    document.body.innerHTML = "";
    const aliased = renderView(() => (
      <NumberInput defaultValue={1} onValueChange={onValueChange} />
    ));
    clickWithDetail(aliased.querySelector('[data-step="up"]')!, 0);
    expect(onValueChange).toHaveBeenCalledWith(2);
  });

  it("locks a readOnly field against gestures", () => {
    const onValueChange = vi.fn();
    const view = renderView(() => (
      <NumberInput readOnly defaultValue={3} onValueChange={onValueChange} />
    ));
    const control = controlOf(view);
    expect(control.readOnly).toBe(true);
    key(control, "ArrowUp");
    clickWithDetail(view.querySelector('[data-step="up"]')!, 0);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(controlOf(view).value).toBe("3");
  });
});
