// The compound NumberInput: group, control, step buttons and a scrub area the
// host composes. Clicks and drags step the value, the step buttons report when
// they sit at a bound, a format object formats with Intl, and the controller
// steps and sets the value.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
  NumberInputScrubArea,
  NumberInputScrubAreaCursor,
  createNumberInputController,
} from "../src/number-input";

let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return { container, rerender: (next: ReactNode) => act(() => root.render(next)) };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 }));
  });
}

function pointer(target: Element, type: string, clientX: number, clientY = 0): void {
  act(() => {
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, button: 0 }));
  });
}

function Stepper(props: Record<string, unknown>) {
  return (
    <NumberInput label="Width" {...props}>
      <NumberInputGroup>
        <NumberInputScrubArea pixelsPerStep={4} data-testid="scrub">
          <span>W</span>
          <NumberInputScrubAreaCursor />
        </NumberInputScrubArea>
        <NumberInputDecrement>{({ atBound }) => (atBound ? "min" : "-")}</NumberInputDecrement>
        <NumberInputControl />
        <NumberInputIncrement>{({ atBound }) => (atBound ? "max" : "+")}</NumberInputIncrement>
      </NumberInputGroup>
    </NumberInput>
  );
}

const control = (root: ParentNode) => root.querySelector<HTMLInputElement>('[role="spinbutton"]') as HTMLInputElement;
const scrub = (root: ParentNode) => root.querySelector<HTMLElement>('[data-slot="scrub-area"]') as HTMLElement;

describe("compound NumberInput", () => {
  it("renders the composed parts around a spinbutton", () => {
    const view = render(<Stepper defaultValue={5} />);
    expect(control(view.container).value).toBe("5");
    expect(control(view.container).getAttribute("aria-valuenow")).toBe("5");
    expect(view.container.querySelector('[data-slot="number-input-increment"]')?.textContent).toBe("+");
    expect(view.container.querySelector('[data-slot="number-input-decrement"]')?.textContent).toBe("-");
  });

  it("steps from its buttons and marks the bound it reaches", () => {
    const onChange = vi.fn();
    const view = render(<Stepper defaultValue={9} max={10} min={8} onChange={onChange} />);
    click(view.container.querySelector('[data-slot="number-input-increment"]') as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith(10);
    expect(view.container.querySelector('[data-slot="number-input-increment"]')?.textContent).toBe("max");
    click(view.container.querySelector('[data-slot="number-input-decrement"]') as HTMLElement);
    click(view.container.querySelector('[data-slot="number-input-decrement"]') as HTMLElement);
    expect(control(view.container).value).toBe("8");
    expect(view.container.querySelector('[data-slot="number-input-decrement"]')?.textContent).toBe("min");
  });

  it("scrubs the value by dragging horizontally and shows a cursor while dragging", () => {
    const onChange = vi.fn();
    const view = render(<Stepper defaultValue={0} onChange={onChange} />);
    const area = scrub(view.container);
    expect(view.container.querySelector('[data-slot="scrub-area-cursor"]')).toBeNull();
    pointer(area, "pointerdown", 100);
    expect(area.hasAttribute("data-scrubbing")).toBe(true);
    pointer(area, "pointermove", 110, 20);
    expect(control(view.container).value).toBe("2");
    const cursor = view.container.querySelector<HTMLElement>('[data-slot="scrub-area-cursor"]') as HTMLElement;
    expect(cursor.style.left).toBe("110px");
    expect(cursor.style.top).toBe("20px");
    pointer(area, "pointermove", 98);
    expect(control(view.container).value).toBe("0");
    pointer(area, "pointerup", 98);
    expect(area.hasAttribute("data-scrubbing")).toBe(false);
    pointer(area, "pointermove", 200);
    expect(control(view.container).value).toBe("0");
  });

  it("scrubs vertically with upward drags increasing the value", () => {
    const view = render(
      <NumberInput defaultValue={0}>
        <NumberInputScrubArea direction="vertical" pixelsPerStep={5} />
        <NumberInputControl />
      </NumberInput>,
    );
    const area = scrub(view.container);
    pointer(area, "pointerdown", 0, 100);
    pointer(area, "pointermove", 0, 90);
    expect(control(view.container).value).toBe("2");
    pointer(area, "pointercancel", 0, 90);
    expect(area.hasAttribute("data-scrubbing")).toBe(false);
  });

  it("does not scrub while disabled or read-only", () => {
    const view = render(<Stepper defaultValue={1} disabled />);
    pointer(scrub(view.container), "pointerdown", 0);
    expect(scrub(view.container).hasAttribute("data-scrubbing")).toBe(false);
    view.rerender(<Stepper defaultValue={1} readOnly />);
    pointer(scrub(view.container), "pointerdown", 0);
    pointer(scrub(view.container), "pointermove", 50);
    expect(control(view.container).value).toBe("1");
  });

  it("formats with an Intl options object", () => {
    const view = render(<Stepper defaultValue={1234.5} format={{ style: "currency", currency: "USD" }} locale="en-US" />);
    expect(control(view.container).value).toBe("$1,234.50");
  });

  it("steps and sets the value through its controller", () => {
    const controller = createNumberInputController();
    const onChange = vi.fn();
    const view = render(<Stepper controller={controller} defaultValue={0} step={2} largeStep={10} onChange={onChange} />);
    act(() => controller.increment());
    expect(controller.getValue()).toBe(2);
    act(() => controller.increment({ large: true }));
    expect(controller.getValue()).toBe(12);
    act(() => controller.decrement(3));
    expect(controller.getValue()).toBe(6);
    act(() => controller.decrement({ large: true }));
    expect(controller.getValue()).toBe(-4);
    act(() => controller.setValue(42));
    expect(control(view.container).value).toBe("42");
    expect(onChange).toHaveBeenLastCalledWith(42);
  });
});
