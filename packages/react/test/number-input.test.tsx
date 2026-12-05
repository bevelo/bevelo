// The number input on React: a group around a plain text field and its step
// buttons, typing that settles on commit, held buttons, scrub areas inside and
// outside it, the controller, and the form value.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Field, FieldLabel } from "../src/field";
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
  NumberInputScrubArea,
  createNumberInputController,
} from "../src/number-input";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly isPrimary = true;
    readonly pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? "mouse";
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

function render(node: ReactNode): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  return container;
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const field = (host: HTMLElement) => host.querySelector<HTMLInputElement>('[data-slot="number-input-control"]')!;
const button = (host: HTMLElement, label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;

function type(input: HTMLInputElement, text: string): void {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const pointer = (target: EventTarget, kind: string, init: PointerEventInit = {}) =>
  act(() => {
    target.dispatchEvent(new PointerEvent(kind, { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: "mouse", ...init }));
  });

describe("NumberInput", () => {
  it("renders a group with the decrement button, a text field and the increment button", () => {
    const host = render(<NumberInput defaultValue={1} min={1} max={99} label="Quantity" />);
    const group = host.querySelector('[data-slot="number-input-group"]')!;
    expect(group.getAttribute("role")).toBe("group");
    expect([...group.children].map((child) => child.getAttribute("data-slot"))).toEqual([
      "number-input-decrement",
      "number-input-control",
      "number-input-increment",
    ]);
    expect(field(host).type).toBe("text");
    expect(field(host).hasAttribute("role")).toBe(false);
    expect(field(host).value).toBe("1");
    expect(button(host, "Decrease").disabled).toBe(true);
    expect(button(host, "Increase").getAttribute("aria-controls")).toBe(field(host).id);
  });

  it("follows typing, settles it when focus leaves and commits once", () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();
    const host = render(<NumberInput defaultValue={1} min={1} max={99} onChange={onChange} onCommit={onCommit} />);
    type(field(host), "150");
    expect(onChange).not.toHaveBeenCalled();
    type(field(host), "42");
    expect(onChange).toHaveBeenLastCalledWith(42, expect.objectContaining({ reason: "input-change" }));
    expect(onCommit).not.toHaveBeenCalled();
    act(() => field(host).dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(onCommit).toHaveBeenCalledWith(42, expect.objectContaining({ reason: "input-change" }));
  });

  it("steps with the keys and commits as the key comes up", () => {
    const onCommit = vi.fn();
    const host = render(<NumberInput defaultValue={1} min={1} max={99} onCommit={onCommit} />);
    act(() => field(host).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", shiftKey: true, bubbles: true })));
    expect(field(host).value).toBe("11");
    act(() => field(host).dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowUp", bubbles: true })));
    expect(onCommit).toHaveBeenCalledWith(11, expect.objectContaining({ reason: "step-key" }));
  });

  it("repeats a held button until it's released, then commits", () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();
    const host = render(<NumberInput defaultValue={1} onCommit={onCommit} />);
    const increase = button(host, "Increase");
    pointer(increase, "pointerdown");
    expect(field(host).value).toBe("2");
    act(() => vi.advanceTimersByTime(400 + 60 * 3));
    pointer(window, "pointerup");
    const settled = field(host).value;
    expect(Number(settled)).toBeGreaterThan(3);
    act(() => vi.advanceTimersByTime(1000));
    expect(field(host).value).toBe(settled);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("leaves a button the host disabled alone", () => {
    const host = render(
      <NumberInput defaultValue={5}>
        <NumberInputGroup>
          <NumberInputDecrement aria-label="Less" />
          <NumberInputControl />
          <NumberInputIncrement aria-label="More" disabled>
            {(state) => (state.disabled ? "Off" : "On")}
          </NumberInputIncrement>
        </NumberInputGroup>
      </NumberInput>,
    );
    const more = button(host, "More");
    expect(more.getAttribute("aria-disabled")).toBe("true");
    expect(more.textContent).toBe("Off");
    pointer(more, "pointerdown");
    expect(field(host).value).toBe("5");
  });

  it("scrubs from an area inside it and from one outside through the controller", () => {
    const controller = createNumberInputController();
    const onCommit = vi.fn();
    const host = render(
      <>
        <NumberInputScrubArea controller={controller}>Outside</NumberInputScrubArea>
        <NumberInput defaultValue={100} controller={controller} onCommit={onCommit}>
          <NumberInputScrubArea>Inside</NumberInputScrubArea>
          <NumberInputControl aria-label="Width" />
        </NumberInput>
      </>,
    );
    const [outside, inside] = [...host.querySelectorAll<HTMLElement>('[data-slot="number-input-scrub-area"]')];
    pointer(inside!, "pointerdown", { clientX: 0 });
    pointer(document, "pointermove", { clientX: 10 });
    pointer(document, "pointerup", { clientX: 10 });
    expect(field(host).value).toBe("105");
    pointer(outside!, "pointerdown", { clientX: 0 });
    pointer(document, "pointermove", { clientX: -4 });
    pointer(document, "pointerup", { clientX: -4 });
    expect(field(host).value).toBe("103");
    expect(onCommit.mock.calls.map(([value]) => value)).toEqual([105, 103]);
    act(() => {
      controller.increment({ large: true });
    });
    expect(controller.getValue()).toBe(113);
  });

  it("takes its id and name from a Field and submits the number as is", () => {
    const host = render(
      <form>
        <Field name="amount">
          <FieldLabel>Amount</FieldLabel>
          <NumberInput defaultValue={1234.5} step={0.01} format={{ style: "currency", currency: "USD" }} locale="en-US" />
        </Field>
      </form>,
    );
    expect(field(host).value).toBe("$1,234.50");
    expect(new FormData(host.querySelector("form")!).get("amount")).toBe("1234.5");
    const label = host.querySelector("label")!;
    expect(label.htmlFor).toBe(field(host).id);
  });

  it("keeps the value when a change is canceled", () => {
    const host = render(<NumberInput defaultValue={1} onChange={(_value, details) => details.cancel()} />);
    act(() => field(host).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })));
    expect(field(host).value).toBe("1");
  });
});
