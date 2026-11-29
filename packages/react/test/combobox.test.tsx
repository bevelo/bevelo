// The Combobox wrapper on the headless path: the primitive owns the query, the
// selection, the filter, the create row and the open transitions; React owns the
// portal, positioning, dismissals and focus. These pin the markup, the aliases,
// the controlled text, the filter, the create row, the clear and the escape/
// outside-press restoration.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Combobox } from "../src/combobox";
import type { ListboxOption } from "@ui-kit/core";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;
let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => {
    act(() => root.unmount());
  };
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
  };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

const fruit: ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
  { value: "date", label: "Date", disabled: true },
];

const inputOf = (root: HTMLElement): HTMLInputElement => {
  const found = root.querySelector<HTMLInputElement>('[data-slot="combobox-input"]');
  if (found === null) {
    throw new Error("no input");
  }
  return found;
};

const panel = (): HTMLElement | null => document.querySelector("[data-combobox-panel]");

const optionElements = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[data-combobox-panel] [role="option"]'),
];

const type = (input: HTMLInputElement, text: string): void => {
  act(() => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const press = (element: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    element.dispatchEvent(event);
  });
  return event;
};

const click = (element: Element): void => {
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
};

const outsidePress = (target: EventTarget): Event => {
  const event = new Event("pointerdown", {
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
};

describe("React Combobox", () => {
  it("renders with no options (the default options array is stable)", () => {
    const view = render(<Combobox />);
    expect(inputOf(view.container).value).toBe("");
  });

  it("renders the input contract and the selected label", () => {
    const view = render(<Combobox options={fruit} defaultValue="apple" label="Fruit" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-slot")).toBe("combobox");
    expect(root.getAttribute("data-value")).toBe("apple");
    expect(root.getAttribute("data-state")).toBe("closed");
    const input = inputOf(root);
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-autocomplete")).toBe("list");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(input.hasAttribute("aria-controls")).toBe(false);
    expect(input.value).toBe("Apple");
    expect(panel()).toBeNull();
  });

  it("opens on typing, filters the rows and chooses with Enter", () => {
    const onChange = vi.fn();
    const onInput = vi.fn();
    const view = render(<Combobox options={fruit} onChange={onChange} onInput={onInput} />);
    const input = inputOf(view.container);
    type(input, "an");
    expect(panel()).not.toBeNull();
    expect(onInput).toHaveBeenLastCalledWith("an");
    expect(optionElements().map((row) => row.getAttribute("data-value"))).toEqual(["banana"]);
    expect(input.getAttribute("aria-activedescendant")).toBe(optionElements()[0]?.id ?? null);

    press(input, "Enter");
    expect(onChange).toHaveBeenCalledWith(
      "banana",
      expect.objectContaining({ reason: "item-press" }),
    );
    expect(onInput).toHaveBeenLastCalledWith("Banana");
    expect(input.value).toBe("Banana");
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it("treats the selected label as idle, not as a query", () => {
    const view = render(<Combobox options={fruit} defaultValue="banana" />);
    const input = inputOf(view.container);
    type(input, "Banana");
    // The field shows the selected label, so the panel shows every option.
    expect(optionElements()).toHaveLength(4);
    press(input, "Escape");
    expect(panel()).toBeNull();
    click(input);
    expect(optionElements()).toHaveLength(4);
  });

  it("reports the older onValueChange and onInputChange names", () => {
    const onValueChange = vi.fn();
    const onInputChange = vi.fn();
    const view = render(
      <Combobox options={fruit} onValueChange={onValueChange} onInputChange={onInputChange} />,
    );
    const input = inputOf(view.container);
    type(input, "che");
    expect(onInputChange).toHaveBeenLastCalledWith("che");
    press(input, "Enter");
    expect(onValueChange).toHaveBeenCalledWith(
      "cherry",
      expect.objectContaining({ reason: "item-press" }),
    );
  });

  it("restores the selected label on Escape and on an outside press", () => {
    const view = render(<Combobox options={fruit} defaultValue="apple" />);
    const input = inputOf(view.container);
    type(input, "ban");
    expect(panel()).not.toBeNull();
    const escape = press(input, "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(panel()).toBeNull();
    expect(input.value).toBe("Apple");

    type(input, "ban");
    outsidePress(document.body);
    expect(panel()).toBeNull();
    expect(input.value).toBe("Apple");
  });

  it("declines a press on the input", () => {
    const view = render(<Combobox options={fruit} />);
    const input = inputOf(view.container);
    click(input);
    expect(panel()).not.toBeNull();
    outsidePress(input);
    expect(panel()).not.toBeNull();
  });

  it("offers a create row that reports onCreate before onChange", () => {
    const order: string[] = [];
    const view = render(
      <Combobox
        options={fruit}
        create
        onCreate={(value) => order.push("create:" + value)}
        onChange={(value) => order.push("change:" + value)}
      />,
    );
    const input = inputOf(view.container);
    type(input, "dragonfruit");
    const create = document.querySelector<HTMLElement>('[data-part="create"]');
    expect(create?.getAttribute("data-slot")).toBe("combobox-create");
    expect(create?.textContent).toBe("Create \u201cdragonfruit\u201d");
    click(create as HTMLElement);
    expect(order).toEqual(["create:dragonfruit", "change:dragonfruit"]);
    expect(input.value).toBe("dragonfruit");
    expect(panel()).toBeNull();
  });

  it("shows the empty status when nothing matches", () => {
    const view = render(<Combobox options={fruit} />);
    const input = inputOf(view.container);
    type(input, "zzz");
    const empty = panel()?.querySelector('[data-empty]');
    expect(empty?.getAttribute("role")).toBe("status");
    expect(empty?.textContent).toBe("No results");
    expect(optionElements()).toHaveLength(0);
  });

  it("clears the value and the query, reporting the empty string", () => {
    const onChange = vi.fn();
    const onInput = vi.fn();
    const view = render(
      <Combobox
        options={fruit}
        defaultValue="apple"
        clearable
        onChange={onChange}
        onInput={onInput}
      />,
    );
    const clear = view.container.querySelector<HTMLElement>('[data-part="clear"]');
    expect(clear?.getAttribute("data-slot")).toBe("combobox-clear");
    click(clear as HTMLElement);
    expect(onChange).toHaveBeenCalledWith(
      "",
      expect.objectContaining({ reason: "clear-press" }),
    );
    expect(onInput).toHaveBeenCalledWith("");
    expect(inputOf(view.container).value).toBe("");
    expect(document.activeElement).toBe(inputOf(view.container));
  });

  it("shows a controlled inputValue and reasserts it after typing", () => {
    const onInput = vi.fn();
    const view = render(
      <Combobox options={fruit} value="apple" inputValue="Ap" onInput={onInput} />,
    );
    const input = inputOf(view.container);
    expect(input.value).toBe("Ap");
    type(input, "App");
    expect(onInput).toHaveBeenLastCalledWith("App");
    // The host's text did not change, so the field goes back to it.
    expect(input.value).toBe("Ap");
  });

  it("renders the trigger and the visible label", () => {
    const view = render(
      <Combobox options={fruit} label="Fruit" showLabel trigger />,
    );
    const root = view.container.firstElementChild as HTMLElement;
    const label = root.querySelector("label");
    expect(label?.getAttribute("data-slot")).toBe("combobox-label");
    expect(label?.textContent).toBe("Fruit");
    const input = inputOf(root);
    expect(label?.getAttribute("for")).toBe(input.id);
    const trigger = root.querySelector<HTMLElement>('[data-part="trigger"]');
    expect(trigger?.getAttribute("data-slot")).toBe("combobox-trigger");
    click(trigger as HTMLElement);
    expect(panel()).not.toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it("honours a controlled open", () => {
    const onOpenChange = vi.fn();
    const view = render(<Combobox options={fruit} open={false} onOpenChange={onOpenChange} />);
    click(inputOf(view.container));
    expect(onOpenChange).toHaveBeenCalledWith(
      true,
      expect.objectContaining({ reason: "imperative" }),
    );
    expect(panel()).toBeNull();
    view.rerender(<Combobox options={fruit} open onOpenChange={onOpenChange} />);
    expect(panel()).not.toBeNull();
  });

  it("passes host class and data attributes to the root", () => {
    const view = render(<Combobox options={fruit} className="mine" data-testid="combo" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.className).toBe("mine");
    expect(root.getAttribute("data-testid")).toBe("combo");
  });

  it("submits the selected value through a named carrier", () => {
    const view = render(
      <Combobox options={fruit} defaultValue="banana" name="fruit" form="order" required />,
    );
    const carrier = view.container.querySelector<HTMLInputElement>(
      'input[type="hidden"][name="fruit"]',
    );
    expect(carrier?.getAttribute("form")).toBe("order");
    expect(carrier?.value).toBe("banana");
    const input = inputOf(view.container);
    expect(input.getAttribute("aria-required")).toBe("true");
    expect(input.required).toBe(true);
  });
});
