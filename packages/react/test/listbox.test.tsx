// The Listbox wrapper on the headless path: the primitive owns the option model,
// the selection, the active row and the keyboard; React owns the elements. These
// pin the markup, the controlled
// contract and the controller.

import { act, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Listbox, createListboxController } from "../src/listbox";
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

const rows = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="option"]'),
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

describe("React Listbox", () => {
  it("renders with no options at all (the default options array is stable)", () => {
    const view = render(<Listbox />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBe("listbox");
    expect(rows(root)).toHaveLength(0);
  });

  it("renders the listbox and one row per option", () => {
    const view = render(<Listbox options={fruit} label="Fruit" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("role")).toBe("listbox");
    expect(root.getAttribute("data-slot")).toBe("listbox");
    expect(root.getAttribute("aria-label")).toBe("Fruit");
    expect(root.getAttribute("aria-multiselectable")).toBe("false");
    expect(root.getAttribute("tabindex")).toBe("-1");
    const all = rows(root);
    expect(all[0]?.getAttribute("tabindex")).toBe("0");
    expect(all[1]?.getAttribute("tabindex")).toBe("-1");
    expect(all).toHaveLength(4);
    expect(all[0]?.getAttribute("data-slot")).toBe("listbox-item");
    expect(all[0]?.getAttribute("data-value")).toBe("apple");
    expect(all[3]?.getAttribute("aria-disabled")).toBe("true");
  });

  it("selects on a click and focuses the option", () => {
    const onChange = vi.fn();
    const view = render(<Listbox options={fruit} onChange={onChange} />);
    const root = view.container.firstElementChild as HTMLDivElement;
    click(rows(root)[1] as HTMLElement);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("banana", expect.objectContaining({ reason: "item-press" }));
    expect(root.getAttribute("data-value")).toBe("banana");
    expect(rows(root)[1]?.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(rows(root)[1]);
  });

  it("with virtual focus, moves the active row with the keyboard and selects it with Enter", () => {
    const onChange = vi.fn();
    const view = render(<Listbox options={fruit} virtualFocus activation="manual" onChange={onChange} />);
    const root = view.container.firstElementChild as HTMLElement;
    act(() => root.focus());
    expect(root.getAttribute("aria-activedescendant")).toBe(rows(root)[0]?.id);
    press(root, "ArrowDown");
    press(root, "Enter");
    expect(onChange).toHaveBeenLastCalledWith("banana", expect.objectContaining({ reason: "item-press" }));
    expect(root.getAttribute("aria-activedescendant")).toBe(rows(root)[1]?.id);
  });

  it("keeps a controlled value and still reports the gesture", () => {
    const onChange = vi.fn();
    const view = render(
      <Listbox options={fruit} value="apple" onChange={onChange} />,
    );
    const root = view.container.firstElementChild as HTMLElement;
    click(rows(root)[1] as HTMLElement);
    expect(onChange).toHaveBeenCalledWith("banana", expect.anything());
    expect(root.getAttribute("data-value")).toBe("apple");
    expect(rows(root)[1]?.getAttribute("aria-selected")).toBe("false");
  });

  it("follows a changed controlled value", () => {
    const view = render(<Listbox options={fruit} value="apple" />);
    view.rerender(<Listbox options={fruit} value="cherry" />);
    const root = view.container.firstElementChild as HTMLElement;
    expect(rows(root)[2]?.getAttribute("aria-selected")).toBe("true");
    expect(root.getAttribute("data-value")).toBe("cherry");
  });

  it("wraps a grouped run and renders the indicator for a selected row", () => {
    const view = render(
      <Listbox
        indicator
        defaultValue="a"
        options={[
          { value: "a", label: "A", group: "Citrus" },
          { value: "b", label: "B", group: "Citrus" },
          { value: "c", label: "C", group: "Berries" },
        ]}
      />,
    );
    const root = view.container.firstElementChild as HTMLElement;
    const groups = [...root.querySelectorAll<HTMLElement>('[role="group"]')];
    expect(groups).toHaveLength(2);
    expect(groups[0]?.getAttribute("data-slot")).toBe("listbox-group");
    expect(groups[0]?.getAttribute("aria-label")).toBe("Citrus");
    expect(groups[0]?.querySelectorAll('[role="option"]')).toHaveLength(2);
    const indicator = root.querySelector('[data-part="indicator"]');
    expect(indicator?.getAttribute("data-slot")).toBe("listbox-item-indicator");
    expect(indicator?.textContent).toBe("\u2713");
    expect(indicator?.getAttribute("aria-hidden")).toBe("true");
  });

  it("renders an option icon from a description", () => {
    const view = render(
      <Listbox
        options={[
          {
            value: "star",
            label: "Starred",
            icon: { tag: "svg", attrs: { viewBox: "0 0 1 1" }, children: [] },
          },
        ]}
      />,
    );
    const root = view.container.firstElementChild as HTMLElement;
    const icon = root.querySelector('[data-part="icon"]');
    expect(icon?.tagName).toBe("SPAN");
    expect(icon?.querySelector("svg")).not.toBeNull();
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
  });

  it("exposes the api through its controller and lets it select", () => {
    const controller = createListboxController();
    const ref = createRef<HTMLElement>();
    const onChange = vi.fn();
    const view = render(
      <Listbox ref={ref} options={fruit} onChange={onChange} controller={controller} />,
    );
    expect(ref.current).toBe(view.container.firstElementChild);
    act(() => controller.select("cherry"));
    expect(onChange).toHaveBeenCalledWith("cherry", expect.objectContaining({ reason: "item-press" }));
    expect(controller.values()).toEqual(["cherry"]);
    act(() => controller.focus());
    expect(document.activeElement).toBe(rows(view.container.firstElementChild as HTMLElement)[2]);
  });

  it("passes host class, style and data attributes to the root", () => {
    const view = render(
      <Listbox options={fruit} className="mine" data-testid="box" style={{ width: 40 }} />,
    );
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.className).toBe("mine");
    expect(root.getAttribute("data-testid")).toBe("box");
    expect(root.style.width).toBe("40px");
  });

  it("lets a render prop replace the root element", () => {
    const view = render(
      <Listbox
        options={fruit}
        render={(props) => <ul {...(props as Record<string, unknown>)} />}
      />,
    );
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.tagName).toBe("UL");
    expect(root.getAttribute("role")).toBe("listbox");
    expect(root.querySelectorAll('[role="option"]')).toHaveLength(4);
  });
});
