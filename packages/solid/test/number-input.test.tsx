// The number input on Solid: a group around a plain text field and its step
// buttons, typing that settles on commit, keys, a controlled value, and the
// form value.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  NumberInput,
  NumberInputControl,
  NumberInputGroup,
  NumberInputIncrement,
} from "../src/number-input";

let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

const field = (host: HTMLElement) => host.querySelector<HTMLInputElement>('[data-slot="number-input-control"]')!;

function type(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const key = (target: Element, name: string, kind: "keydown" | "keyup" = "keydown") =>
  target.dispatchEvent(new KeyboardEvent(kind, { key: name, bubbles: true, cancelable: true }));

describe("Solid NumberInput", () => {
  it("renders a group with the decrement button, a text field and the increment button", () => {
    const host = renderView(() => <NumberInput defaultValue={1} min={1} max={99} label="Quantity" name="quantity" />);
    const group = host.querySelector('[data-slot="number-input-group"]')!;
    expect(group.getAttribute("role")).toBe("group");
    expect([...group.children].map((child) => child.getAttribute("data-slot"))).toEqual([
      "number-input-decrement",
      "number-input-control",
      "number-input-increment",
    ]);
    expect(field(host).type).toBe("text");
    expect(field(host).value).toBe("1");
    expect(host.querySelector<HTMLInputElement>('input[type="hidden"]')?.value).toBe("1");
  });

  it("follows typing and settles it when focus leaves", () => {
    const onCommit = vi.fn();
    const host = renderView(() => <NumberInput defaultValue={1} min={1} max={99} onCommit={onCommit} />);
    type(field(host), "150");
    field(host).dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(field(host).value).toBe("99");
    expect(onCommit).toHaveBeenCalledWith(99, expect.objectContaining({ reason: "input-commit" }));
  });

  it("steps with the keys and commits as the key comes up", () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();
    const host = renderView(() => <NumberInput defaultValue={1} min={1} max={99} onChange={onChange} onCommit={onCommit} />);
    key(field(host), "End");
    expect(field(host).value).toBe("99");
    expect(onChange).toHaveBeenLastCalledWith(99, expect.objectContaining({ reason: "step-key" }));
    key(field(host), "End", "keyup");
    expect(onCommit).toHaveBeenCalledWith(99, expect.anything());
  });

  it("follows a controlled value and reports the next one", () => {
    const [value, setValue] = createSignal<number | null>(3);
    const onChange = vi.fn();
    const host = renderView(() => <NumberInput value={value()} onChange={onChange} />);
    key(field(host), "ArrowUp");
    expect(onChange).toHaveBeenCalledWith(4, expect.anything());
    setValue(4);
    expect(field(host).value).toBe("4");
    setValue(null);
    expect(field(host).value).toBe("");
  });

  it("composes the parts the host places, with a step button's state", () => {
    const host = renderView(() => (
      <NumberInput defaultValue={8} max={9}>
        <NumberInputGroup>
          <NumberInputControl aria-label="Count" />
          <NumberInputIncrement aria-label="More">
            {(state: Record<string, unknown>) => (state["disabled"] === true ? "At most" : "More")}
          </NumberInputIncrement>
        </NumberInputGroup>
      </NumberInput>
    ));
    const more = host.querySelector<HTMLButtonElement>('[aria-label="More"]')!;
    expect(more.textContent).toBe("More");
    more.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));
    expect(field(host).value).toBe("9");
    expect(more.textContent).toBe("At most");
  });
});
