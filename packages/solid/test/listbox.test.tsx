// The Solid Listbox adapter: the primitive owns the option model, selection,
// active row and keyboard; Solid owns the elements. These pin the markup, the
// change report, the controlled contract and the ref handle.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Listbox } from "../src/listbox";
import type { ListboxHandle } from "../src/listbox";
import type { ListboxOption } from "@bevelo/core";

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

const fruit: ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
  { value: "date", label: "Date", disabled: true },
];

const rows = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="option"]'),
];

const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
};

const press = (element: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event;
};

describe("Solid Listbox", () => {
  it("renders with no options at all (the default options array is stable)", () => {
    const view = renderView(() => <Listbox />);
    const root = view.firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBe("listbox");
    expect(rows(root)).toHaveLength(0);
  });

  it("renders the listbox and one row per option", () => {
    const view = renderView(() => <Listbox options={fruit} label="Fruit" />);
    const root = view.firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBe("listbox");
    expect(root.getAttribute("data-slot")).toBe("listbox");
    expect(root.getAttribute("aria-label")).toBe("Fruit");
    expect(root.getAttribute("tabindex")).toBe("-1");
    expect(rows(root)).toHaveLength(4);
    expect(rows(root)[0]?.getAttribute("tabindex")).toBe("0");
    expect(rows(root)[0]?.getAttribute("data-slot")).toBe("listbox-item");
    expect(rows(root)[3]?.getAttribute("aria-disabled")).toBe("true");
  });

  it("selects on a click and focuses the option", async () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <Listbox options={fruit} onChange={onChange} />
    ));
    const root = view.firstElementChild as HTMLDivElement;
    click(rows(root)[1] as HTMLElement);
    await Promise.resolve();
    expect(onChange).toHaveBeenCalledWith("banana", expect.objectContaining({ reason: "item-press" }));
    expect(root.getAttribute("data-value")).toBe("banana");
    expect(rows(root)[1]?.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(rows(root)[1]);
  });

  it("with virtual focus, moves the active row with the keyboard and selects it with Enter", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <Listbox options={fruit} virtualFocus activation="manual" onChange={onChange} />
    ));
    const root = view.firstElementChild as HTMLElement;
    root.focus();
    expect(root.getAttribute("aria-activedescendant")).toBe(rows(root)[0]?.id);
    press(root, "ArrowDown");
    press(root, "Enter");
    expect(onChange).toHaveBeenLastCalledWith("banana", expect.objectContaining({ reason: "item-press" }));
  });

  it("follows a controlled value", () => {
    const onChange = vi.fn();
    const [value, setValue] = createSignal<string | readonly string[]>("apple");
    const view = renderView(() => (
      <Listbox options={fruit} value={value()} onChange={onChange} />
    ));
    const root = view.firstElementChild as HTMLElement;
    click(rows(root)[1] as HTMLElement);
    expect(onChange).toHaveBeenCalledWith("banana", expect.anything());
    expect(root.getAttribute("data-value")).toBe("apple");
    setValue("cherry");
    expect(root.getAttribute("data-value")).toBe("cherry");
    expect(rows(root)[2]?.getAttribute("aria-selected")).toBe("true");
  });

  it("wraps a grouped run and renders the indicator", () => {
    const view = renderView(() => (
      <Listbox
        indicator
        defaultValue="a"
        options={[
          { value: "a", label: "A", group: "Citrus" },
          { value: "b", label: "B", group: "Citrus" },
          { value: "c", label: "C", group: "Berries" },
        ]}
      />
    ));
    const root = view.firstElementChild as HTMLElement;
    const groups = [...root.querySelectorAll<HTMLElement>('[role="group"]')];
    expect(groups).toHaveLength(2);
    expect(groups[0]?.getAttribute("aria-label")).toBe("Citrus");
    const indicator = root.querySelector('[data-part="indicator"]');
    expect(indicator?.getAttribute("data-slot")).toBe("listbox-item-indicator");
    expect(indicator?.textContent).toBe("\u2713");
  });

  it("renders an option icon from a description", () => {
    const view = renderView(() => (
      <Listbox
        options={[
          {
            value: "star",
            label: "Starred",
            icon: { tag: "svg", attrs: {}, children: [] },
          },
        ]}
      />
    ));
    const icon = view.querySelector('[data-part="icon"]');
    expect(icon?.querySelector("svg")).not.toBeNull();
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
  });

  it("exposes the instance through the ref and lets it select", async () => {
    let handle: ListboxHandle | null = null;
    const onChange = vi.fn();
    const view = renderView(() => (
      <Listbox
        ref={(next) => {
          handle = next;
        }}
        options={fruit}
        onChange={onChange}
      />
    ));
    const current = handle as ListboxHandle | null;
    expect(current?.element).toBe(view.firstElementChild);
    current?.api.select("cherry");
    expect(onChange).toHaveBeenCalledWith("cherry", expect.objectContaining({ reason: "item-press" }));
    expect(current?.api.values()).toEqual(["cherry"]);
    current?.api.focus();
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement).toBe(rows(view.firstElementChild as HTMLElement)[2]);
  });

  it("passes host class and data attributes to the root", () => {
    const view = renderView(() => (
      <Listbox options={fruit} class="mine" data-testid="box" />
    ));
    const root = view.firstElementChild as HTMLElement;
    expect(root.className).toBe("mine");
    expect(root.getAttribute("data-testid")).toBe("box");
  });
});
