// The autocomplete on Solid's headless path: the primitive owns the value/text
// split, the filter and the parts; Solid owns every element. These tests pin the
// markup the view-based adapter produced; Solid has no adapter container, so
// every element in the tree is a part.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Autocomplete } from "../src/autocomplete";
import type { AutocompleteHandle } from "../src/autocomplete";

const SUGGESTIONS = ["Apple", "Apricot", "Banana", "Blueberry"];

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

function field(root: HTMLElement): HTMLInputElement {
  const element = root.querySelector<HTMLInputElement>('input[role="combobox"]');
  if (element === null) {
    throw new Error("the autocomplete rendered no combobox");
  }
  return element;
}

function popup(root: HTMLElement): HTMLElement {
  const element = root.querySelector<HTMLElement>('[data-part="popup"]');
  if (element === null) {
    throw new Error("the autocomplete rendered no popup");
  }
  return element;
}

function rows(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[role="option"]')];
}

function rowTexts(root: HTMLElement): string[] {
  return rows(root).map((row) => row.textContent ?? "");
}

function type(element: HTMLInputElement, value: string): void {
  element.value = value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

function key(target: HTMLElement, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe("Solid Autocomplete", () => {
  it("renders a closed combobox whose popup is hidden", () => {
    const view = renderView(() => <Autocomplete label="Fruit" options={SUGGESTIONS} />);
    const input = field(view);
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-label")).toBe("Fruit");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(input.getAttribute("autocomplete")).toBe("off");
    const box = popup(view);
    expect(input.getAttribute("aria-controls")).toBe(box.id);
    expect(box.hasAttribute("hidden")).toBe(true);
    expect(rows(view)).toHaveLength(0);
    expect(view.querySelector("label")).toBeNull();
    expect(view.querySelector('[data-part="root"]')?.getAttribute("data-slot")).toBe(
      "autocomplete",
    );
  });

  it("opens on focus and lists every suggestion with its item text", () => {
    const view = renderView(() => <Autocomplete label="Fruit" options={SUGGESTIONS} />);
    field(view).focus();
    expect(field(view).getAttribute("aria-expanded")).toBe("true");
    expect(popup(view).hasAttribute("hidden")).toBe(false);
    expect(rowTexts(view)).toEqual(SUGGESTIONS);
    expect(view.querySelector('[data-slot="autocomplete-item-text"]')?.textContent).toBe("Apple");
  });

  it("renders the label row, the trigger and the clear control when asked", () => {
    const view = renderView(() => (
      <Autocomplete label="Fruit" showLabel trigger defaultValue="Banana" options={SUGGESTIONS} />
    ));
    const label = view.querySelector("label");
    expect(label?.textContent).toBe("Fruit");
    expect(label?.getAttribute("for")).toBe(field(view).id);
    expect(view.querySelector('[data-part="trigger"]')?.getAttribute("aria-label")).toBe(
      "Show Fruit suggestions",
    );
    expect(view.querySelector('[data-part="clear"]')?.textContent).toBe("\u00d7");
    expect(field(view).value).toBe("Banana");
  });

  it("filters as the user types and reports the query", () => {
    const onQueryChange = vi.fn();
    const view = renderView(() => (
      <Autocomplete options={SUGGESTIONS} onQueryChange={onQueryChange} />
    ));
    type(field(view), "apr");
    expect(onQueryChange).toHaveBeenCalledWith("apr");
    expect(rowTexts(view)).toEqual(["Apricot"]);
    type(field(view), "zzz");
    expect(view.querySelector('[role="status"]')?.textContent).toBe("No suggestions");
    expect(rows(view)).toHaveLength(0);
  });

  it("commits a clicked suggestion and reports it", () => {
    const onValueChange = vi.fn();
    const view = renderView(() => (
      <Autocomplete options={SUGGESTIONS} onValueChange={onValueChange} />
    ));
    type(field(view), "blue");
    rows(view)[0]?.click();
    expect(onValueChange).toHaveBeenCalledWith("Blueberry");
    expect(field(view).value).toBe("Blueberry");
    expect(popup(view).hasAttribute("hidden")).toBe(true);
  });

  it("moves the highlight with the arrows and commits on Enter", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Autocomplete options={SUGGESTIONS} onChange={onChange} />);
    key(field(view), "ArrowDown");
    expect(field(view).getAttribute("aria-activedescendant")).toBe(
      view.querySelector('[role="option"][data-active]')?.id,
    );
    key(field(view), "ArrowDown");
    expect(view.querySelector('[role="option"][data-active]')?.textContent).toBe("Apricot");
    key(field(view), "Enter");
    expect(onChange).toHaveBeenCalledWith("Apricot");
    expect(field(view).value).toBe("Apricot");
  });

  it("closes on Escape and on focusout", () => {
    const view = renderView(() => <Autocomplete options={SUGGESTIONS} />);
    field(view).focus();
    expect(popup(view).hasAttribute("hidden")).toBe(false);
    const escape = key(field(view), "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(popup(view).hasAttribute("hidden")).toBe(true);

    field(view).focus();
    field(view).dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    expect(popup(view).hasAttribute("hidden")).toBe(true);
  });

  it("accepts a controlled value and keeps the picked text until the signal changes", () => {
    const [value, setValue] = createSignal("Apple");
    const onChange = vi.fn();
    const view = renderView(() => (
      <Autocomplete value={value()} options={SUGGESTIONS} onChange={onChange} />
    ));
    type(field(view), "ban");
    rows(view)[0]?.click();
    expect(onChange).toHaveBeenCalledWith("Banana");
    expect(field(view).value).toBe("Banana");
    // The host has not accepted the choice, so the prop still says Apple.
    expect(value()).toBe("Apple");
    setValue("Banana");
    expect(field(view).value).toBe("Banana");
  });

  it("puts a controlled query's text back after a refused keystroke", () => {
    const [query, setQuery] = createSignal("ap");
    const onQueryChange = vi.fn();
    const view = renderView(() => (
      <Autocomplete query={query()} options={SUGGESTIONS} onQueryChange={onQueryChange} />
    ));
    field(view).focus();
    expect(rowTexts(view)).toEqual(["Apple", "Apricot"]);
    type(field(view), "ban");
    expect(onQueryChange).toHaveBeenCalledWith("ban");
    expect(field(view).value).toBe("ap");
    setQuery("ban");
    expect(field(view).value).toBe("ban");
    expect(rowTexts(view)).toEqual(["Banana"]);
  });

  it("clears the value, reports it and focuses the field", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <Autocomplete defaultValue="Banana" options={SUGGESTIONS} onChange={onChange} />
    ));
    view.querySelector<HTMLElement>('[data-part="clear"]')?.click();
    expect(onChange).toHaveBeenCalledWith("");
    expect(field(view).value).toBe("");
    expect(document.activeElement).toBe(field(view));
  });

  it("moves focus into the field after the trigger is pressed", () => {
    const view = renderView(() => <Autocomplete trigger options={SUGGESTIONS} />);
    view.querySelector<HTMLElement>('[data-part="trigger"]')?.click();
    expect(field(view).getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(field(view));
  });

  it("exposes the api through ref and honors an id prefix", () => {
    let handle: AutocompleteHandle | null = null;
    const view = renderView(() => (
      <Autocomplete
        id="fruit"
        options={SUGGESTIONS}
        ref={(value) => {
          handle = value;
        }}
        data-testid="fruit-field"
        class="row"
      />
    ));
    expect(handle).not.toBeNull();
    expect(handle!.api.value()).toBe("");
    expect(field(view).id).toBe("fruit-input");
    expect(popup(view).id).toBe("fruit-popup");
    handle!.api.setValue("Banana");
    expect(field(view).value).toBe("Banana");
    const root = view.querySelector<HTMLElement>('[data-part="root"]');
    expect(root?.getAttribute("data-testid")).toBe("fruit-field");
    expect(root?.className).toBe("row");
  });

  it("renders an icon for a suggestion that has one", () => {
    const view = renderView(() => (
      <Autocomplete
        options={SUGGESTIONS}
        optionIcons={{ Banana: { tag: "svg", attrs: { "data-icon": "banana" } } }}
      />
    ));
    field(view).focus();
    const icon = view.querySelector('[data-part="icon"]');
    expect(icon?.getAttribute("data-slot")).toBe("autocomplete-item-icon");
    expect(icon?.querySelector("svg")?.getAttribute("data-icon")).toBe("banana");
  });
});
