// The Select wrapper on the headless path: the primitive owns the trigger's
// state, the panel's transitions, the option model and the ids; React owns the
// portal, the position binding, the dismissals and focus. These pin the markup,
// the alias, the controlled `null`, the search
// field, select-all, the clear button and the focus return.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Select, SelectTrigger, SelectContent, SelectValue } from "../src/select";
import { SelectListboxPart, SelectOptionPart, SelectRootPart } from "../src/select-parts";
import type { ListboxOption } from "@bevelo/core";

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

const triggerOf = (root: HTMLElement): HTMLButtonElement => {
  const found = root.querySelector<HTMLButtonElement>('[data-part="button"]');
  if (found === null) {
    throw new Error("no trigger");
  }
  return found;
};

const panel = (): HTMLElement | null => document.querySelector("[data-select-panel]");

const optionElements = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[data-select-panel] [role="option"]'),
];

const click = (element: Element): void => {
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
};

const press = (element: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    element.dispatchEvent(event);
  });
  return event;
};

const outsidePress = (target: EventTarget): Event => {
  // jsdom in this package has no PointerEvent; the dismissal handler only reads
  // the target and calls preventDefault, so the event type is what matters.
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

describe("React Select", () => {
  it("renders closed with no options (the default options array is stable)", () => {
    const view = render(<Select />);
    expect(triggerOf(view.container).getAttribute("aria-expanded")).toBe("false");
    expect(panel()).toBeNull();
  });

  it("renders a closed trigger with the selection contract", () => {
    const view = render(<Select options={fruit} label="Fruit" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-slot")).toBe("select");
    expect(root.getAttribute("data-state")).toBe("closed");
    const trigger = triggerOf(root);
    expect(trigger.getAttribute("role")).toBe("combobox");
    expect(trigger.getAttribute("data-part")).toBe("button");
    expect(trigger.getAttribute("data-slot")).toBe("select-trigger");
    expect(trigger.getAttribute("aria-haspopup")).toBe("listbox");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.hasAttribute("aria-controls")).toBe(false);
    expect(trigger.getAttribute("data-placeholder")).toBe("");
    expect(trigger.querySelector('[data-slot="select-value"]')?.textContent).toBe("Select");
    expect(panel()).toBeNull();
  });

  it("opens into the layer root and selects on a click, returning focus", () => {
    const onChange = vi.fn();
    const view = render(<Select options={fruit} onChange={onChange} />);
    const trigger = triggerOf(view.container);
    click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-controls")).not.toBeNull();
    const layer = panel();
    expect(layer).not.toBeNull();
    expect(layer?.querySelector('[data-slot="select-list"]')).not.toBeNull();
    expect(optionElements()).toHaveLength(4);
    expect(optionElements()[0]?.getAttribute("data-slot")).toBe("select-item");
    expect(optionElements()[0]?.querySelector('[data-slot="select-item-text"]')?.textContent).toBe(
      "Apple",
    );

    click(optionElements()[1] as HTMLElement);
    expect(onChange).toHaveBeenCalledWith("banana", expect.objectContaining({ reason: "item-press" }));
    expect(panel()).toBeNull();
    expect(trigger.querySelector('[data-slot="select-value"]')?.textContent).toBe("Banana");
    expect(document.activeElement).toBe(trigger);
  });

  it("opens with the keyboard and selects the active row with Enter", () => {
    const onChange = vi.fn();
    const view = render(<Select options={fruit} onChange={onChange} />);
    const trigger = triggerOf(view.container);
    press(trigger, "ArrowDown");
    expect(panel()).not.toBeNull();
    // Opening focuses the first enabled row; a second ArrowDown moves on.
    expect(document.activeElement).toBe(optionElements()[0]);
    press(document.activeElement as HTMLElement, "ArrowDown");
    expect(document.activeElement).toBe(optionElements()[1]);
    press(document.activeElement as HTMLElement, "Enter");
    expect(onChange).toHaveBeenCalledWith("banana", expect.objectContaining({ reason: "item-press" }));
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes on Escape with focus and on an outside press without it", () => {
    const view = render(<Select options={fruit} defaultValue="apple" />);
    const trigger = triggerOf(view.container);
    click(trigger);
    const escape = press(trigger, "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger);

    click(trigger);
    const outside = document.createElement("button");
    document.body.append(outside);
    outsidePress(outside);
    expect(panel()).toBeNull();
    expect(trigger.querySelector('[data-slot="select-value"]')?.textContent).toBe("Apple");
  });

  it("declines a press on the trigger so its own click owns the toggle", () => {
    const view = render(<Select options={fruit} />);
    const trigger = triggerOf(view.container);
    click(trigger);
    outsidePress(trigger);
    // Still open: the press was declined, and no click followed it.
    expect(panel()).not.toBeNull();
  });

  it("keeps a controlled value and reports the clear as null", () => {
    const onChange = vi.fn();
    const onClear = vi.fn();
    const view = render(
      <Select
        options={fruit}
        value="apple"
        clearable
        onChange={onChange}
        onClear={onClear}
      />,
    );
    const trigger = triggerOf(view.container);
    const clear = view.container.querySelector<HTMLElement>('[data-clear]');
    expect(clear?.getAttribute("data-slot")).toBe("select-clear");
    click(clear as HTMLElement);
    expect(onChange).toHaveBeenCalledWith(null, expect.objectContaining({ reason: "clear-press" }));
    expect(onClear).toHaveBeenCalledTimes(1);
    // The host still owns the value, and the panel did not toggle.
    expect(trigger.querySelector('[data-slot="select-value"]')?.textContent).toBe("Apple");
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("clears an uncontrolled selection through the clear button", () => {
    const view = render(<Select options={fruit} defaultValue="apple" clearable />);
    const trigger = triggerOf(view.container);
    click(view.container.querySelector("[data-clear]") as HTMLElement);
    expect(trigger.querySelector('[data-slot="select-value"]')?.textContent).toBe("Select");
    expect(trigger.hasAttribute("data-clear")).toBe(false);
  });

  it("filters the rows from the search field and keeps the list contract", () => {
    const view = render(<Select options={fruit} searchable />);
    const trigger = triggerOf(view.container);
    click(trigger);
    const input = document.querySelector<HTMLInputElement>('[data-slot="select-input"]');
    expect(input?.getAttribute("role")).toBe("combobox");
    expect(input?.getAttribute("aria-autocomplete")).toBe("list");
    act(() => {
      if (input !== null) {
        input.value = "an";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    expect(optionElements().map((row) => row.getAttribute("data-value"))).toEqual(["banana"]);
    expect(input?.getAttribute("aria-activedescendant")).toBe(optionElements()[0]?.id ?? null);
  });

  it("renders the select-all row and toggles every covered row", () => {
    const onChange = vi.fn();
    const view = render(
      <Select options={fruit} multiple selectAll onChange={onChange} />,
    );
    const trigger = triggerOf(view.container);
    click(trigger);
    const all = document.querySelector<HTMLElement>('[data-part="all"]');
    expect(all?.getAttribute("data-slot")).toBe("select-select-all");
    expect(all?.getAttribute("aria-checked")).toBe("false");
    click(all as HTMLElement);
    expect(onChange).toHaveBeenCalledWith(["apple", "banana", "cherry"], expect.anything());
    // A multi-select stays open after a choice.
    expect(panel()).not.toBeNull();
    expect(all?.getAttribute("aria-checked")).toBe("true");
  });

  it("honours a controlled open and reports the request", () => {
    const onOpenChange = vi.fn();
    const view = render(<Select options={fruit} open={false} onOpenChange={onOpenChange} />);
    const trigger = triggerOf(view.container);
    click(trigger);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(panel()).toBeNull();
    view.rerender(<Select options={fruit} open onOpenChange={onOpenChange} />);
    expect(panel()).not.toBeNull();
  });

  it("copies the selected row's icon into the trigger", () => {
    const view = render(
      <Select
        valueIcon
        defaultValue="star"
        options={[
          {
            value: "star",
            label: "Starred",
            icon: { tag: "svg", attrs: {}, children: [] },
          },
        ]}
      />,
    );
    const icon = view.container.querySelector('[data-part="icon"]');
    expect(icon?.getAttribute("data-slot")).toBe("select-value-icon");
    expect(icon?.querySelector("svg")).not.toBeNull();
  });

  it("renders a polite status region only when asked", () => {
    const view = render(<Select options={fruit} status={"Loading\u2026"} />);
    click(triggerOf(view.container));
    const status = document.querySelector<HTMLElement>('[data-part="status"]');
    expect(status?.getAttribute("role")).toBe("status");
    expect(status?.getAttribute("aria-live")).toBe("polite");
    expect(status?.textContent).toBe("Loading\u2026");
  });

  it("passes host class and data attributes to the root", () => {
    const view = render(<Select options={fruit} className="mine" data-testid="pick" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.className).toBe("mine");
    expect(root.getAttribute("data-testid")).toBe("pick");
  });

  it("submits every selected value through hidden carriers", () => {
    const view = render(
      <Select
        multiple
        defaultValue={["apple", "banana"]}
        options={fruit}
        name="fruit"
        form="order"
        required
      />,
    );
    const carriers = [
      ...view.container.querySelectorAll<HTMLInputElement>('input[type="hidden"][name="fruit"]'),
    ];
    expect(carriers.map((carrier) => carrier.value)).toEqual(["apple", "banana"]);
    expect(carriers[0]?.getAttribute("form")).toBe("order");
    const trigger = triggerOf(view.container);
    expect(trigger.getAttribute("aria-required")).toBe("true");
  });

  it("supports typed SelectRootPart + SelectContent composition and moves highlight without re-rendering options", () => {
    let renders = 0;
    const view = render(
      <SelectRootPart options={fruit} label="Fruit" virtualFocus data-testid="composed-select">
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectListboxPart>
            {fruit.map((item, index) => (
              <SelectOptionPart key={item.value} index={index} render={(props) => {
                renders += 1;
                return <div {...props}>{item.label}</div>;
              }} />
            ))}
          </SelectListboxPart>
        </SelectContent>
      </SelectRootPart>,
    );

    const root = view.container.querySelector('[data-testid="composed-select"]');
    expect(root).not.toBeNull();
    const trigger = triggerOf(view.container);
    click(trigger);
    expect(panel()).not.toBeNull();

    const rendersAfterOpen = renders;
    expect(rendersAfterOpen).toBe(fruit.length);

    press(trigger, "ArrowDown");
    press(trigger, "ArrowDown");
    expect(renders).toBe(rendersAfterOpen);
    const active = optionElements().filter((row) => row.hasAttribute("data-active"));
    expect(active.map((row) => row.getAttribute("data-value"))).toEqual(["cherry"]);
    expect(trigger.getAttribute("aria-activedescendant")).toBe(active[0]?.id ?? null);

    press(trigger, "Enter");
    expect(panel()).toBeNull();
    expect(trigger.querySelector('[data-slot="select-value"]')?.textContent).toBe("Cherry");
  });
});
