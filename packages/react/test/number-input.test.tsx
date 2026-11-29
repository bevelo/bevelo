// The number input on the headless path: the primitive owns the value, the draft
// and the commit points; React owns the field, the step buttons and the carrier.
// These pin the markup, the step rules, the bounds, the formatted/parsed pair and
// the pointer-press handoff to the repeat.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { NumberInput } from "../src/number-input";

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

const controlOf = (root: HTMLElement): HTMLInputElement => {
  const found = root.querySelector<HTMLInputElement>('[role="spinbutton"]');
  if (found === null) {
    throw new Error("no number field");
  }
  return found;
};

const typeInto = (input: HTMLInputElement, text: string): void => {
  act(() => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const key = (element: Element, name: string, shiftKey = false): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", {
    key: name,
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    element.dispatchEvent(event);
  });
  return event;
};

const blur = (input: HTMLInputElement): void => {
  act(() => {
    input.focus();
    input.blur();
  });
};

const clickWithDetail = (element: Element, detail: number): void => {
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail }));
  });
};

describe("NumberInput", () => {
  it("renders the root, the group, the spinbutton and both step buttons", () => {
    const view = render(<NumberInput label="Seats" defaultValue={3} min={1} max={8} />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-slot")).toBe("number-input");
    expect(root.getAttribute("data-state")).toBe("filled");
    expect(root.getAttribute("data-value")).toBe("3");

    const group = view.container.querySelector('[data-part="group"]');
    expect(group?.tagName).toBe("DIV");
    expect(group?.getAttribute("data-slot")).toBe("number-input-group");

    const control = controlOf(view.container);
    expect(control.getAttribute("data-slot")).toBe("number-input-control");
    expect(control.getAttribute("role")).toBe("spinbutton");
    expect(control.value).toBe("3");
    expect(control.getAttribute("aria-valuemin")).toBe("1");
    expect(control.getAttribute("aria-valuemax")).toBe("8");
    expect(control.getAttribute("aria-valuenow")).toBe("3");
    expect(control.getAttribute("aria-label")).toBe("Seats");
    expect(control.getAttribute("inputmode")).toBe("decimal");

    const decrement = view.container.querySelector('[data-step="down"]');
    const increment = view.container.querySelector('[data-step="up"]');
    expect(decrement?.getAttribute("aria-label")).toBe("Decrease");
    expect(increment?.getAttribute("aria-label")).toBe("Increase");
    expect(decrement?.getAttribute("tabindex")).toBe("-1");
    // No name, so no form carrier.
    expect(view.container.querySelector('[data-slot="number-input-hidden-input"]')).toBeNull();
    view.unmount();
  });

  it("steps from a keyboard or programmatic click and reports once", () => {
    const onChange = vi.fn();
    const view = render(<NumberInput defaultValue={3} onChange={onChange} />);
    const increment = view.container.querySelector('[data-step="up"]')!;
    clickWithDetail(increment, 0);
    expect(onChange).toHaveBeenCalledWith(4);
    expect(controlOf(view.container).value).toBe("4");
    clickWithDetail(view.container.querySelector('[data-step="down"]')!, 0);
    expect(onChange).toHaveBeenLastCalledWith(3);
    view.unmount();
  });

  it("leaves pointer presses to the repeat", () => {
    const onChange = vi.fn();
    const view = render(<NumberInput defaultValue={3} onChange={onChange} />);
    // A real pointer press already stepped through the adapter's repeat; the
    // click that follows must not step a second time.
    clickWithDetail(view.container.querySelector('[data-step="up"]')!, 1);
    expect(onChange).not.toHaveBeenCalled();
    expect(controlOf(view.container).value).toBe("3");
    view.unmount();
  });

  it("commits on blur, clamps to the bounds and reports nothing for empty text", () => {
    const onChange = vi.fn();
    const view = render(<NumberInput defaultValue={3} min={1} max={8} onChange={onChange} />);
    const control = controlOf(view.container);
    typeInto(control, "99");
    expect(controlOf(view.container).value).toBe("99");
    blur(control);
    expect(onChange).toHaveBeenLastCalledWith(8);
    expect(controlOf(view.container).value).toBe("8");

    typeInto(controlOf(view.container), "abc");
    blur(controlOf(view.container));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    expect(controlOf(view.container).value).toBe("");
    expect(view.container.firstElementChild?.getAttribute("data-state")).toBe("empty");
    view.unmount();
  });

  it("commits on Enter without waiting for blur", () => {
    const onChange = vi.fn();
    const view = render(<NumberInput defaultValue={1} onChange={onChange} />);
    const control = controlOf(view.container);
    typeInto(control, "5");
    const event = key(control, "Enter");
    expect(event.defaultPrevented).toBe(false);
    expect(onChange).toHaveBeenLastCalledWith(5);
    expect(controlOf(view.container).value).toBe("5");
    view.unmount();
  });

  it("steps with the arrow, page and edge keys and prevents the caret move", () => {
    const onChange = vi.fn();
    const view = render(<NumberInput defaultValue={3} min={1} max={8} onChange={onChange} />);
    const control = controlOf(view.container);
    expect(key(control, "ArrowUp").defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(4);
    key(control, "ArrowDown");
    expect(onChange).toHaveBeenLastCalledWith(3);
    key(control, "PageUp");
    expect(onChange).toHaveBeenLastCalledWith(8);
    key(control, "ArrowUp");
    expect(onChange).toHaveBeenLastCalledWith(8);
    key(control, "Home");
    expect(onChange).toHaveBeenLastCalledWith(1);
    key(control, "End");
    expect(onChange).toHaveBeenLastCalledWith(8);
    key(control, "Tab");
    expect(onChange).toHaveBeenLastCalledWith(8);
    view.unmount();
  });

  it("uses ten-step strides for Shift and the arrow keys", () => {
    const onChange = vi.fn();
    const view = render(<NumberInput defaultValue={3} step={2} onChange={onChange} />);
    key(controlOf(view.container), "ArrowUp", true);
    expect(onChange).toHaveBeenLastCalledWith(23);
    view.unmount();
  });

  it("disables a step button at the bound it would cross", () => {
    const view = render(<NumberInput defaultValue={8} min={1} max={8} />);
    expect(view.container.querySelector('[data-step="up"]')?.hasAttribute("disabled")).toBe(true);
    expect(view.container.querySelector('[data-step="down"]')?.hasAttribute("disabled")).toBe(
      false,
    );
    view.unmount();
  });

  it("uses the host's format and parse at the commit points", () => {
    const onChange = vi.fn();
    const view = render(
      <NumberInput
        defaultValue={2.5}
        step={0.5}
        format={(value) => value.toFixed(1) + " kg"}
        parse={(text) => Number(text.replace(" kg", ""))}
        onChange={onChange}
      />,
    );
    expect(controlOf(view.container).value).toBe("2.5 kg");
    const control = controlOf(view.container);
    typeInto(control, "3.5 kg");
    blur(control);
    expect(onChange).toHaveBeenLastCalledWith(3.5);
    expect(controlOf(view.container).value).toBe("3.5 kg");
    view.unmount();
  });

  it("carries the formatted value into a named form field", () => {
    const view = render(<NumberInput defaultValue={3} name="seats" />);
    const carrier = view.container.querySelector<HTMLInputElement>(
      '[data-slot="number-input-hidden-input"]',
    );
    expect(carrier?.type).toBe("hidden");
    expect(carrier?.name).toBe("seats");
    expect(carrier?.value).toBe("3");
    expect(carrier?.getAttribute("data-part")).toBe("input");
    expect(carrier?.getAttribute("aria-hidden")).toBe("true");
    expect(carrier?.getAttribute("tabindex")).toBe("-1");
    view.unmount();
  });

  it("keeps a controlled value the host did not accept", () => {
    const onChange = vi.fn();
    const view = render(<NumberInput value={3} onChange={onChange} />);
    clickWithDetail(view.container.querySelector('[data-step="up"]')!, 0);
    expect(onChange).toHaveBeenCalledWith(4);
    expect(controlOf(view.container).value).toBe("3");

    view.rerender(<NumberInput value={4} onChange={onChange} />);
    expect(controlOf(view.container).value).toBe("4");
    view.unmount();
  });

  it("accepts the older onValueChange spelling and the readonly lock", () => {
    const onValueChange = vi.fn();
    const view = render(<NumberInput readOnly defaultValue={3} onValueChange={onValueChange} />);
    const control = controlOf(view.container);
    expect(control.readOnly).toBe(true);
    key(control, "ArrowUp");
    clickWithDetail(view.container.querySelector('[data-step="up"]')!, 0);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(controlOf(view.container).value).toBe("3");
    view.unmount();
  });

  it("reports through a lone onValueChange", () => {
    const onValueChange = vi.fn();
    const view = render(<NumberInput defaultValue={3} onValueChange={onValueChange} />);
    clickWithDetail(view.container.querySelector('[data-step="up"]')!, 0);
    expect(onValueChange).toHaveBeenCalledWith(4);
    view.unmount();
  });
});
