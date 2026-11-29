// Sixteenth composition proof: a listbox with no primitive. The host owns the
// rows; bindListbox owns the one tab stop, aria-activedescendant, keyboard,
// typeahead, selection attributes and click gestures.

import { bindListbox } from "@ui-kit/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

function press(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function click(target: Element, init: MouseEventInit = {}): MouseEvent {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function render(values: Array<string | { value: string; label?: string; disabled?: boolean }> = ["apple", "banana", "cherry", "date"]) {
  const root = document.createElement("div");
  document.body.append(root);
  const rows: HTMLElement[] = [];
  values.forEach((entry) => {
    const row = document.createElement("div");
    const item = typeof entry === "string" ? { value: entry, label: entry } : entry;
    row.dataset["value"] = item.value;
    row.textContent = item.label ?? item.value;
    row.setAttribute("role", "option");
    if (item.disabled === true) row.setAttribute("aria-disabled", "true");
    root.append(row);
    rows.push(row);
  });
  return { root, rows };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("listbox composition", () => {
  it("writes the listbox contract to host markup before interaction", () => {
    const { root, rows } = render();
    bindListbox(root, { label: "Fruit" });

    expect(root.getAttribute("role")).toBe("listbox");
    expect(root.getAttribute("tabindex")).toBe("0");
    expect(root.getAttribute("aria-label")).toBe("Fruit");
    expect(root.getAttribute("aria-multiselectable")).toBe("false");
    expect(rows[0]?.id).not.toBe("");
    expect(rows[0]?.getAttribute("aria-selected")).toBe("false");
  });

  it("focus opens on the first enabled row and arrows move the active descendant", () => {
    const { root, rows } = render(["apple", { value: "banana", disabled: true }, "cherry"]);
    const listbox = bindListbox(root);
    root.focus();

    expect(root.getAttribute("aria-activedescendant")).toBe(rows[0]?.id);
    press(root, "ArrowDown");
    expect(root.getAttribute("aria-activedescendant")).toBe(rows[2]?.id);
    expect(rows[2]?.hasAttribute("data-active")).toBe(true);
    expect(listbox.activeValue()).toBe("cherry");
  });

  it("Enter selects the active row, writes row state and keeps focus on the list", () => {
    const onChange = vi.fn();
    const { root, rows } = render();
    bindListbox(root, { onChange });
    root.focus();
    press(root, "ArrowDown");
    const enter = press(root, "Enter");

    expect(enter.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith("banana");
    expect(rows[1]?.getAttribute("aria-selected")).toBe("true");
    expect(rows[1]?.getAttribute("data-state")).toBe("selected");
    expect(root.getAttribute("data-value")).toBe("banana");
    expect(document.activeElement).toBe(root);
  });

  it("click activates and selects while DOM focus stays on the container", () => {
    const onChange = vi.fn();
    const { root, rows } = render();
    bindListbox(root, { onChange });
    click(rows[2] as HTMLElement);

    expect(document.activeElement).toBe(root);
    expect(root.getAttribute("aria-activedescendant")).toBe(rows[2]?.id);
    expect(onChange).toHaveBeenCalledWith("cherry");
  });

  it("typeahead folds case and accents, and an unmatched printable key falls through", () => {
    const { root, rows } = render(["alpha", "Café", "gamma"]);
    bindListbox(root);
    root.focus();

    const matched = press(root, "c");
    expect(matched.defaultPrevented).toBe(true);
    expect(root.getAttribute("aria-activedescendant")).toBe(rows[1]?.id);

    const unmatched = press(root, "z");
    expect(unmatched.defaultPrevented).toBe(false);
    expect(root.getAttribute("aria-activedescendant")).toBe(rows[1]?.id);
  });

  it("multiple mode toggles activation, ranges shift clicks and claims ctrl+a", () => {
    const onChange = vi.fn();
    const { root, rows } = render(["a", "b", "c", "d"]);
    const listbox = bindListbox(root, { multiple: true, onChange });
    root.focus();

    press(root, "Enter");
    expect(onChange).toHaveBeenLastCalledWith(["a"]);
    press(root, "ArrowDown");
    press(root, " ");
    expect(onChange).toHaveBeenLastCalledWith(["a", "b"]);

    click(rows[3] as HTMLElement, { shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(["b", "c", "d"]);

    const selectAll = press(root, "a", { ctrlKey: true });
    expect(selectAll.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(["b", "c", "d", "a"]);
    expect(listbox.values()).toEqual(["b", "c", "d", "a"]);
  });

  it("typing the same letter again cycles to the next matching row", () => {
    const { root, rows } = render(["alpha", "alpine", "beta"]);
    bindListbox(root);

    press(root, "a");
    expect(root.getAttribute("aria-activedescendant")).toBe(rows[0]?.id);
    press(root, "a");
    expect(root.getAttribute("aria-activedescendant")).toBe(rows[1]?.id);
    press(root, "a");
    expect(root.getAttribute("aria-activedescendant")).toBe(rows[0]?.id);
  });

  it("refresh adopts host-rendered rows and drops an active row that disappeared", () => {
    const { root, rows } = render(["a", "b"]);
    const listbox = bindListbox(root);
    root.focus();
    press(root, "ArrowDown");
    expect(listbox.activeValue()).toBe("b");

    rows[1]?.remove();
    const added = document.createElement("div");
    added.dataset["value"] = "c";
    added.textContent = "c";
    added.setAttribute("role", "option");
    root.append(added);
    listbox.refresh();

    expect(listbox.activeValue()).toBeUndefined();
    expect(root.hasAttribute("aria-activedescendant")).toBe(false);
    expect(added.getAttribute("aria-selected")).toBe("false");
  });

  it("keydown can be forwarded from a combobox input without moving DOM focus", () => {
    const input = document.createElement("input");
    const { root, rows } = render();
    document.body.prepend(input);
    const listbox = bindListbox(root, { focusOwner: input });
    input.focus();

    const event = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
    expect(listbox.keydown(event)).toBe(true);

    expect(document.activeElement).toBe(input);
    expect(root.getAttribute("tabindex")).toBe("-1");
    expect(root.hasAttribute("aria-activedescendant")).toBe(false);
    expect(input.getAttribute("aria-activedescendant")).toBe(rows[0]?.id);
    expect(listbox.activeId()).toBe(rows[0]?.id);

    click(rows[1] as HTMLElement);
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute("aria-activedescendant")).toBe(rows[1]?.id);
  });

  it("a controlled value rejects the gesture until the host refreshes the getter", () => {
    let controlled: string | null = "apple";
    const onChange = vi.fn((next: string | string[] | undefined) => {
      controlled = typeof next === "string" ? next : null;
    });
    const { root, rows } = render();
    const listbox = bindListbox(root, { value: () => controlled, onChange });

    click(rows[1] as HTMLElement);
    expect(onChange).toHaveBeenCalledWith("banana");
    expect(rows[0]?.getAttribute("aria-selected")).toBe("true");
    expect(rows[1]?.getAttribute("aria-selected")).toBe("false");

    listbox.refresh();
    expect(rows[1]?.getAttribute("aria-selected")).toBe("true");
    expect(root.getAttribute("data-value")).toBe("banana");
  });

  it("a disabled listbox has no tab stop and consumes no gesture", () => {
    const onChange = vi.fn();
    const { root, rows } = render();
    bindListbox(root, { disabled: true, onChange });
    const arrow = press(root, "ArrowDown");
    click(rows[0] as HTMLElement);

    expect(root.getAttribute("tabindex")).toBe("-1");
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(arrow.defaultPrevented).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("setSelection is the host-controlled synchronization path and does not report", () => {
    const onChange = vi.fn();
    const { root, rows } = render();
    const listbox = bindListbox(root, { onChange });
    listbox.setSelection({ ids: ["cherry"], anchor: "cherry" });

    expect(rows[2]?.getAttribute("aria-selected")).toBe("true");
    expect(root.getAttribute("data-value")).toBe("cherry");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("prevents no keys twice: prevented and composing keydowns fall through", () => {
    const { root } = render();
    bindListbox(root);

    const prevented = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
    prevented.preventDefault();
    expect(root.dispatchEvent(prevented)).toBe(false);
    expect(root.hasAttribute("aria-activedescendant")).toBe(false);

    const composing = new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true });
    Object.defineProperty(composing, "isComposing", { value: true });
    root.dispatchEvent(composing);
    expect(composing.defaultPrevented).toBe(false);
    expect(root.hasAttribute("aria-activedescendant")).toBe(false);
  });

  it("dispose removes keyboard and click behavior", () => {
    const { root, rows } = render();
    const listbox = bindListbox(root);
    listbox.dispose();
    root.focus();
    const arrow = press(root, "ArrowDown");
    click(rows[0] as HTMLElement);

    expect(arrow.defaultPrevented).toBe(false);
    expect(rows[0]?.getAttribute("aria-selected")).toBe("false");
  });
});
