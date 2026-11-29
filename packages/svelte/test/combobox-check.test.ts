// The combobox's input/filter/overlay contract in svelte. Typing and selection
// are primitive behavior; positioning and outside dismissal are the content
// binding. The tests exercise both because either failure looks like a closed
// panel to a user.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Combobox from "../src/combobox.svelte";
import type { ListboxOption } from "@ui-kit/core";

const apps: Array<Record<string, never>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

function mountCombobox(props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Combobox, { target, props }) as never);
  flushSync();
  return target;
}

const fruit: ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
  { value: "date", label: "Date", disabled: true },
];

const inputOf = (root: ParentNode): HTMLInputElement => {
  const found = root.querySelector<HTMLInputElement>('[data-slot="combobox-input"]');
  if (found === null) throw new Error("no input");
  return found;
};
const panel = (): HTMLElement | null => document.querySelector("[data-combobox-panel]");
const optionElements = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[data-combobox-panel] [role="option"]'),
];
const type = (input: HTMLInputElement, text: string): void => {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
};
const press = (element: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  flushSync();
  return event;
};
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};
const outsidePress = (target: EventTarget): void => {
  target.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true, cancelable: true }));
  flushSync();
};

describe("svelte combobox", () => {
  it("renders the input contract and the selected label", () => {
    const view = mountCombobox({ options: fruit, defaultValue: "apple", label: "Fruit" });
    const root = view.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-slot")).toBe("combobox");
    expect(root.getAttribute("data-value")).toBe("apple");
    const input = inputOf(root);
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-autocomplete")).toBe("list");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(input.value).toBe("Apple");
    expect(panel()).toBeNull();
  });

  it("opens on typing, filters rows, and chooses with Enter", () => {
    const onChange = vi.fn();
    const onInput = vi.fn();
    const view = mountCombobox({ options: fruit, onChange, onInput });
    const input = inputOf(view);
    type(input, "an");
    expect(panel()).not.toBeNull();
    expect(onInput).toHaveBeenLastCalledWith("an");
    expect(optionElements().map((row) => row.getAttribute("data-value"))).toEqual(["banana"]);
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

  it("restores the selected label on Escape and outside press", () => {
    const view = mountCombobox({ options: fruit, defaultValue: "apple" });
    const input = inputOf(view);
    type(input, "ban");
    expect(panel()).not.toBeNull();
    expect(press(input, "Escape").defaultPrevented).toBe(true);
    expect(panel()).toBeNull();
    expect(input.value).toBe("Apple");

    type(input, "ban");
    outsidePress(document.body);
    expect(panel()).toBeNull();
    expect(input.value).toBe("Apple");
  });

  it("does not treat a press inside the input as an outside press", () => {
    const view = mountCombobox({ options: fruit });
    const input = inputOf(view);
    click(input);
    expect(panel()).not.toBeNull();
    outsidePress(input);
    expect(panel()).not.toBeNull();
  });

  it("offers a create row that reports onCreate before onChange", () => {
    const order: string[] = [];
    const view = mountCombobox({
      options: fruit,
      create: true,
      onCreate: (value: string) => order.push("create:" + value),
      onChange: (value: string) => order.push("change:" + value),
    });
    const input = inputOf(view);
    type(input, "dragonfruit");
    const create = document.querySelector<HTMLElement>('[data-part="create"]');
    expect(create?.getAttribute("data-slot")).toBe("combobox-create");
    expect(create?.textContent).toBe("Create “dragonfruit”");
    click(create as HTMLElement);
    expect(order).toEqual(["create:dragonfruit", "change:dragonfruit"]);
    expect(input.value).toBe("dragonfruit");
    expect(panel()).toBeNull();
  });

  it("shows the empty status when nothing matches", () => {
    const view = mountCombobox({ options: fruit });
    type(inputOf(view), "zzz");
    const empty = panel()?.querySelector("[data-empty]");
    expect(empty?.getAttribute("role")).toBe("status");
    expect(empty?.textContent).toBe("No results");
    expect(optionElements()).toHaveLength(0);
  });

  it("clears the value and query through the clear control", () => {
    const onChange = vi.fn();
    const onInput = vi.fn();
    const view = mountCombobox({
      options: fruit,
      defaultValue: "apple",
      clearable: true,
      onChange,
      onInput,
    });
    const clear = view.querySelector<HTMLElement>('[data-part="clear"]');
    expect(clear?.getAttribute("data-slot")).toBe("combobox-clear");
    click(clear as HTMLElement);
    expect(onChange).toHaveBeenCalledWith(
      "",
      expect.objectContaining({ reason: "clear-press" }),
    );
    expect(onInput).toHaveBeenCalledWith("");
    expect(inputOf(view).value).toBe("");
    expect(document.activeElement).toBe(inputOf(view));
  });

  it("renders the visible label and opens through the trigger", () => {
    const view = mountCombobox({ options: fruit, label: "Fruit", showLabel: true, trigger: true });
    const root = view.firstElementChild as HTMLElement;
    const label = root.querySelector("label");
    expect(label?.getAttribute("data-slot")).toBe("combobox-label");
    expect(label?.textContent).toBe("Fruit");
    const input = inputOf(root);
    expect(label?.getAttribute("for")).toBe(input.id);
    const trigger = root.querySelector<HTMLElement>('[data-part="trigger"]');
    click(trigger as HTMLElement);
    expect(panel()).not.toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it("passes host class and data attributes to the root", () => {
    const view = mountCombobox({ options: fruit, class: "mine", "data-testid": "combo" });
    const root = view.firstElementChild as HTMLElement;
    expect(root.className).toBe("mine");
    expect(root.getAttribute("data-testid")).toBe("combo");
  });
});
