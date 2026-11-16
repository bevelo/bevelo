import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { select } from "../src/components/select";
import type { ListboxOption } from "../src/components/listbox";
import { flush } from "../src/signal";

type Options = Parameters<typeof select>[0];
type Instance = ReturnType<typeof select>;

const fruit: ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
  { value: "date", label: "Date", disabled: true },
];

let instances: Instance[] = [];

function mount(options: Options = {}): Instance {
  const instance = select({ options: fruit, ...options });
  instances.push(instance);
  document.body.append(instance.element);
  return instance;
}

function trigger(instance: Instance): HTMLButtonElement {
  const element = instance.element.querySelector("button[role=combobox]");
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error("select has no trigger");
  }
  return element;
}

function panel(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-select-panel]");
}

function listboxElement(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-select-panel] [role="listbox"]');
}

function optionElements(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-select-panel] [role="option"]')];
}

function settle(): void {
  flush();
}

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const target = instances[instances.length - 1];
  if (target === undefined) {
    throw new Error("nothing mounted");
  }
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  trigger(target).dispatchEvent(event);
  settle();
  return event;
}

function pointer(target: EventTarget): PointerEvent {
  const event = new PointerEvent("pointerdown", {
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  settle();
  return event;
}

function click(element: Element): void {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  settle();
}

afterEach(() => {
  for (const instance of instances) {
    instance.dispose();
  }
  instances = [];
  document.body.innerHTML = "";
});

describe("select rendering", () => {
  it("renders a closed combobox trigger showing the placeholder", () => {
    const instance = mount();
    const button = trigger(instance);
    expect(instance.element.getAttribute("data-state")).toBe("closed");
    expect(button.getAttribute("role")).toBe("combobox");
    expect(button.getAttribute("aria-haspopup")).toBe("listbox");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.hasAttribute("aria-controls")).toBe(false);
    expect(button.textContent).toContain("Select");
    expect(button.hasAttribute("data-placeholder")).toBe(true);
    expect(panel()).toBeNull();
  });

  it("puts the label on the trigger's accessible name", () => {
    const instance = mount({ label: "Fruit" });
    expect(trigger(instance).getAttribute("aria-label")).toBe("Fruit");
  });

  it("shows the defaultValue's label", () => {
    const instance = mount({ defaultValue: "banana" });
    expect(trigger(instance).textContent).toContain("Banana");
    expect(trigger(instance).hasAttribute("data-placeholder")).toBe(false);
  });

  it("shows every controlled label in multiple mode", () => {
    const instance = mount({ multiple: true, defaultValue: ["apple", "cherry"] });
    expect(trigger(instance).textContent).toContain("Apple, Cherry");
  });

  it("re-renders when the controlled value prop changes", () => {
    const instance = mount({ value: "apple" });
    expect(trigger(instance).textContent).toContain("Apple");
    instance.update({ options: fruit, value: "cherry" });
    settle();
    expect(trigger(instance).textContent).toContain("Cherry");
  });

  it("points aria-controls at the listbox only while it is open", () => {
    const instance = mount();
    expect(trigger(instance).hasAttribute("aria-controls")).toBe(false);

    click(trigger(instance));
    expect(trigger(instance).getAttribute("aria-controls")).toBe(listboxElement()?.id);
    expect(listboxElement()?.id).not.toBe("");

    click(trigger(instance));
    expect(trigger(instance).hasAttribute("aria-controls")).toBe(false);
  });

  it("renders the panel under the layer root with a listbox and options", () => {
    const instance = mount({ defaultOpen: true });
    const host = panel();
    expect(host).not.toBeNull();
    expect(host?.parentElement?.hasAttribute("data-ui-kit-layer-root")).toBe(true);
    expect(host?.style.position).toBe("fixed");
    expect(host?.style.transform).toContain("translate(");
    expect(host?.getAttribute("data-placement")).toBe("bottom");
    expect(listboxElement()?.getAttribute("role")).toBe("listbox");
    expect(optionElements()).toHaveLength(4);
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("true");
    expect(trigger(instance).getAttribute("aria-controls")).toBe(listboxElement()?.id);
  });
});

describe("select opening and closing", () => {
  it("opens on a trigger click and closes on the next one", () => {
    const instance = mount();
    click(trigger(instance));
    expect(panel()).not.toBeNull();
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("true");
    expect(instance.api.isOpen()).toBe(true);
    click(trigger(instance));
    expect(panel()).toBeNull();
    expect(instance.api.isOpen()).toBe(false);
  });

  it("refuses to open a disabled trigger", () => {
    const instance = mount({ disabled: true });
    expect(trigger(instance).hasAttribute("disabled")).toBe(true);
    expect(trigger(instance).getAttribute("aria-disabled")).toBe("true");
    click(trigger(instance));
    instance.api.open();
    settle();
    expect(panel()).toBeNull();
    expect(instance.api.isOpen()).toBe(false);
  });

  it("opens on ArrowDown with the selection active, then moves", () => {
    const instance = mount({ defaultValue: "banana" });
    const event = press("ArrowDown");
    expect(event.defaultPrevented).toBe(true);
    const rows = optionElements();
    expect(panel()).not.toBeNull();
    expect(trigger(instance).getAttribute("aria-activedescendant")).toBe(rows[1]?.id);
    press("ArrowDown");
    expect(trigger(instance).getAttribute("aria-activedescendant")).toBe(rows[2]?.id);
    // "Date" is disabled, so the next press clamps on "Cherry".
    press("ArrowDown");
    expect(trigger(instance).getAttribute("aria-activedescendant")).toBe(rows[2]?.id);
  });

  it("opens on ArrowUp with the last usable option active", () => {
    const instance = mount();
    press("ArrowUp");
    const rows = optionElements();
    expect(panel()).not.toBeNull();
    expect(trigger(instance).getAttribute("aria-activedescendant")).toBe(rows[2]?.id);
  });

  it("selects the active option with Enter, closes and returns focus", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    press("ArrowDown");
    press("ArrowDown");
    press("Enter");
    expect(onValueChange).toHaveBeenLastCalledWith("banana");
    expect(panel()).toBeNull();
    expect(trigger(instance).textContent).toContain("Banana");
    expect(document.activeElement).toBe(trigger(instance));
    expect(instance.api.value()).toBe("banana");
  });

  it("selects with Space", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    press(" ");
    expect(panel()).not.toBeNull();
    press(" ");
    expect(onValueChange).toHaveBeenLastCalledWith("apple");
  });

  it("closes on Escape, keeping the value and returning focus", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: "apple", onValueChange });
    press("ArrowDown");
    press("Escape");
    expect(panel()).toBeNull();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(trigger(instance).textContent).toContain("Apple");
    expect(document.activeElement).toBe(trigger(instance));
  });

  it("closes on an outside press without changing the value", () => {
    const onValueChange = vi.fn();
    mount({ defaultValue: "apple", onValueChange });
    trigger(instances[0] as Instance).click();
    settle();
    expect(panel()).not.toBeNull();
    pointer(document.body);
    expect(panel()).toBeNull();
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("declines a press on the trigger so its own click owns the toggle", () => {
    const instance = mount();
    click(trigger(instance));
    expect(panel()).not.toBeNull();
    // A press on the trigger must not be treated as an outside press.
    pointer(trigger(instance));
    expect(panel()).not.toBeNull();
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("true");
  });

  it("selects on an option click and returns focus to the trigger", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    click(trigger(instance));
    optionElements()[1]?.click();
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith("banana");
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger(instance));
  });

  it("does not select a disabled option", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    click(trigger(instance));
    optionElements()[3]?.click();
    settle();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(panel()).not.toBeNull();
  });

  it("reports open and close once each through onOpenChange", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ onOpenChange });
    click(trigger(instance));
    click(trigger(instance));
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  });

  it("leaves the panel open while toggling in multiple mode", () => {
    const onValueChange = vi.fn();
    const instance = mount({ multiple: true, onValueChange });
    click(trigger(instance));
    optionElements()[0]?.click();
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith(["apple"]);
    expect(panel()).not.toBeNull();
    optionElements()[0]?.click();
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith([]);
    expect(panel()).not.toBeNull();
    expect(trigger(instance).textContent).toContain("Select");
  });

  it("honours a controlled open prop", () => {
    const instance = mount({ open: true });
    expect(panel()).not.toBeNull();
    expect(instance.api.isOpen()).toBe(true);
    instance.update({ options: fruit, open: false });
    settle();
    expect(panel()).toBeNull();
    expect(instance.api.isOpen()).toBe(false);
  });

  it("uses the requested placement when the engine can honour it", () => {
    mount({ defaultOpen: true, placement: "bottom-start" });
    expect(panel()?.getAttribute("data-placement")).toBe("bottom-start");
  });
});

describe("select search", () => {
  it("folds accents in the search field", () => {
    mount({
      options: [
        { value: "cafe", label: "Café" },
        { value: "tea", label: "Tea" },
      ],
      searchable: true,
      defaultOpen: true,
    });
    const input = document.querySelector<HTMLInputElement>('[data-slot="select-input"]');
    expect(input).not.toBeNull();
    if (input === null) {
      return;
    }
    input.value = "cafe";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    settle();
    // filter.ts folds both sides, so the reader never has to type the accent.
    expect(optionElements().map((row) => row.getAttribute("data-value"))).toEqual(["cafe"]);
  });
});

describe("select clear", () => {
  it("renders a clear button inside the trigger when clearable and selected", () => {
    const instance = mount({ defaultValue: "apple", clearable: true });
    const clear = trigger(instance).querySelector('[aria-label="Clear"]');
    expect(clear).not.toBeNull();
    expect(trigger(instance).contains(clear)).toBe(true);
  });

  it("does not render the clear button when nothing is selected", () => {
    const instance = mount({ clearable: true });
    expect(trigger(instance).querySelector('[aria-label="Clear"]')).toBeNull();
  });

  it("does not render a clear button by default", () => {
    const instance = mount({ defaultValue: "apple" });
    expect(trigger(instance).querySelector('[aria-label="Clear"]')).toBeNull();
  });

  it("clears the value, reports it, and does not toggle the panel", () => {
    const onValueChange = vi.fn();
    const onClear = vi.fn();
    const instance = mount({ defaultValue: "apple", clearable: true, onValueChange, onClear });
    const clear = trigger(instance).querySelector<HTMLButtonElement>('[aria-label="Clear"]');
    click(clear as Element);
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith(undefined);
    expect(trigger(instance).textContent).toContain("Select");
    expect(trigger(instance).getAttribute("aria-expanded")).toBe("false");
    expect(panel()).toBeNull();
    expect(instance.api.value()).toBeUndefined();
  });

  it("clears a multiple selection to an empty list", () => {
    const onValueChange = vi.fn();
    const instance = mount({
      multiple: true,
      defaultValue: ["apple", "cherry"],
      clearable: true,
      onValueChange,
    });
    click(trigger(instance).querySelector('[aria-label="Clear"]') as Element);
    expect(onValueChange).toHaveBeenLastCalledWith([]);
    expect(instance.api.values()).toEqual([]);
  });
});

describe("select controlled value", () => {
  it("treats a controlled null as the empty selection and refuses internal writes", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: null, onValueChange });
    expect(trigger(instance).textContent).toContain("Select");
    expect(trigger(instance).hasAttribute("data-placeholder")).toBe(true);
    expect(instance.element.getAttribute("data-value")).toBeNull();
    expect(instance.api.values()).toEqual([]);

    click(trigger(instance));
    optionElements()[0]?.click();
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith("apple");
    // The host did not write the value back, so nothing changed on screen: the
    // component never writes its own copy over a controlled value.
    expect(trigger(instance).textContent).toContain("Select");
    expect(trigger(instance).hasAttribute("data-placeholder")).toBe(true);
    expect(instance.api.values()).toEqual([]);
  });

  it("treats a controlled null as empty in multiple mode", () => {
    const onValueChange = vi.fn();
    const instance = mount({ multiple: true, value: null, onValueChange });
    expect(instance.api.values()).toEqual([]);
    expect(trigger(instance).textContent).toContain("Select");
  });

  it("reports null from a controlled clear and keeps the value until the host updates", () => {
    const onValueChange = vi.fn();
    const onClear = vi.fn();
    const instance = mount({ value: "apple", clearable: true, onValueChange, onClear });
    instance.api.clear();
    settle();
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith(null);
    expect(instance.api.value()).toBe("apple");
    expect(trigger(instance).textContent).toContain("Apple");

    instance.update({ options: fruit, value: null, clearable: true, onValueChange, onClear });
    settle();
    expect(trigger(instance).textContent).toContain("Select");
    expect(instance.api.values()).toEqual([]);
    expect(trigger(instance).querySelector('[aria-label="Clear"]')).toBeNull();
  });

  it("reports an empty list from a controlled multiple clear", () => {
    const onValueChange = vi.fn();
    const instance = mount({
      multiple: true,
      value: ["apple", "cherry"],
      clearable: true,
      onValueChange,
    });
    instance.api.clear();
    settle();
    expect(onValueChange).toHaveBeenLastCalledWith([]);
    // Still controlled: the host's array is what renders.
    expect(instance.api.values()).toEqual(["apple", "cherry"]);
  });
});

describe("select keyboard clear", () => {
  it("clears an uncontrolled clearable select with Delete", () => {
    const onValueChange = vi.fn();
    const onClear = vi.fn();
    const instance = mount({ defaultValue: "apple", clearable: true, onValueChange, onClear });
    const event = press("Delete");
    expect(event.defaultPrevented).toBe(true);
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenLastCalledWith(undefined);
    expect(trigger(instance).textContent).toContain("Select");
    expect(panel()).toBeNull();
  });

  it("leaves Delete to the host when nothing is clearable", () => {
    const onValueChange = vi.fn();
    const instance = mount({ defaultValue: "apple", onValueChange });
    expect(press("Delete").defaultPrevented).toBe(false);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(trigger(instance).textContent).toContain("Apple");

    const empty = mount({ clearable: true, onValueChange });
    expect(press("Delete").defaultPrevented).toBe(false);
    expect(empty.api.values()).toEqual([]);
  });
});

describe("select api and lifecycle", () => {
  it("drives open, close and toggle through the api", () => {
    const instance = mount();
    instance.api.open();
    settle();
    expect(instance.api.isOpen()).toBe(true);
    instance.api.toggle();
    settle();
    expect(instance.api.isOpen()).toBe(false);
    instance.api.open();
    settle();
    instance.api.close();
    settle();
    expect(instance.api.isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger(instance));
  });

  it("exposes the current values and reports clicks", () => {
    const onValueChange = vi.fn();
    const instance = mount({ multiple: true, onValueChange });
    instance.api.open();
    settle();
    optionElements()[0]?.click();
    settle();
    expect(instance.api.values()).toEqual(["apple"]);
    expect(onValueChange).toHaveBeenLastCalledWith(["apple"]);
  });

  it("removes the portalled panel and stops responding after dispose", () => {
    const onOpenChange = vi.fn();
    const instance = mount({ defaultOpen: true, onOpenChange });
    expect(panel()).not.toBeNull();
    instance.dispose();
    settle();
    expect(panel()).toBeNull();
    click(trigger(instance));
    instance.api.open();
    settle();
    expect(panel()).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
