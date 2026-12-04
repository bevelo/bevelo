// The autocomplete on the headless path: the primitive owns the value/text
// split, the filter and the parts; React owns every element. These tests pin the
// markup, the controlled contract, and the
// browser-level behaviours the adapter supplies (focus, blur-to-close).

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Autocomplete, createAutocompleteController } from "../src/autocomplete";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SUGGESTIONS = ["Apple", "Apricot", "Banana", "Blueberry"];

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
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
  act(() => {
    element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function pressKey(target: HTMLElement, name: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe("Autocomplete: rendering", () => {
  it("renders a closed combobox whose popup is hidden", () => {
    const view = render(<Autocomplete label="Fruit" options={SUGGESTIONS} />);
    const input = field(view.container);
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-label")).toBe("Fruit");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(input.getAttribute("aria-autocomplete")).toBe("list");
    expect(input.getAttribute("autocomplete")).toBe("off");
    expect(input.value).toBe("");
    const box = popup(view.container);
    expect(input.getAttribute("aria-controls")).toBe(box.id);
    expect(box.hasAttribute("hidden")).toBe(true);
    expect(rows(view.container)).toHaveLength(0);
    expect(view.container.querySelector('[data-part="label"]')).toBeNull();
    expect(view.container.querySelector('[data-part="clear"]')).toBeNull();
    expect(view.container.querySelector('[data-part="trigger"]')).toBeNull();
    view.unmount();
  });

  it("renders the root's own hooks and the label row when asked", () => {
    const view = render(<Autocomplete label="Fruit" showLabel options={SUGGESTIONS} />);
    const root = view.container.querySelector<HTMLElement>('[data-part="root"]');
    expect(root?.getAttribute("data-slot")).toBe("autocomplete");
    expect(root?.getAttribute("data-state")).toBe("closed");
    const label = view.container.querySelector<HTMLLabelElement>("label");
    expect(label?.textContent).toBe("Fruit");
    expect(label?.getAttribute("for")).toBe(field(view.container).id);
    expect(label?.getAttribute("data-slot")).toBe("autocomplete-label");
    view.unmount();
  });

  it("opens on focus with openOnFocus and lists every suggestion", () => {
    const view = render(<Autocomplete label="Fruit" options={SUGGESTIONS} openOnFocus />);
    const input = field(view.container);
    act(() => input.focus());
    expect(input.getAttribute("aria-expanded")).toBe("true");
    expect(popup(view.container).hasAttribute("hidden")).toBe(false);
    expect(rowTexts(view.container)).toEqual(SUGGESTIONS);
    const listbox = view.container.querySelector('[role="listbox"]');
    expect(listbox?.getAttribute("aria-label")).toBe("Fruit suggestions");
    expect(listbox?.children).toHaveLength(SUGGESTIONS.length);
    expect(view.container.querySelector('[data-slot="autocomplete-item-text"]')?.textContent).toBe(
      "Apple",
    );
    view.unmount();
  });

  it("stays closed on focus without openOnFocus until the user types", () => {
    const view = render(<Autocomplete label="Fruit" options={SUGGESTIONS} />);
    const input = field(view.container);
    act(() => input.focus());
    expect(input.getAttribute("aria-expanded")).toBe("false");
    type(input, "ap");
    expect(rowTexts(view.container)).toEqual(["Apple", "Apricot"]);
    view.unmount();
  });

  it("renders the trigger and the clear control", () => {
    const view = render(<Autocomplete label="Fruit" trigger defaultValue="Banana" options={SUGGESTIONS} />);
    const trigger = view.container.querySelector<HTMLElement>('[data-part="trigger"]');
    expect(trigger?.getAttribute("aria-label")).toBe("Show Fruit suggestions");
    expect(trigger?.getAttribute("tabindex")).toBe("-1");
    expect(trigger?.textContent).toBe("\u25be");
    const clear = view.container.querySelector<HTMLElement>('[data-part="clear"]');
    expect(clear?.getAttribute("aria-label")).toBe("Clear");
    expect(clear?.textContent).toBe("\u00d7");
    expect(field(view.container).value).toBe("Banana");
    view.unmount();
  });
});

describe("Autocomplete: interaction", () => {
  it("filters as the user types and reports the query", () => {
    const onInput = vi.fn();
    const view = render(<Autocomplete options={SUGGESTIONS} onInput={onInput} />);
    type(field(view.container), "apr");
    expect(onInput).toHaveBeenCalledWith("apr");
    expect(rowTexts(view.container)).toEqual(["Apricot"]);
    expect(field(view.container).value).toBe("apr");
    type(field(view.container), "zzz");
    expect(view.container.querySelector('[role="status"]')?.textContent).toBe("No suggestions");
    expect(rows(view.container)).toHaveLength(0);
    view.unmount();
  });

  it("commits a clicked suggestion and reports the value", () => {
    const onChange = vi.fn();
    const view = render(<Autocomplete options={SUGGESTIONS} onChange={onChange} />);
    type(field(view.container), "blue");
    act(() => rows(view.container)[0]?.click());
    expect(onChange).toHaveBeenCalledWith("Blueberry", expect.objectContaining({ reason: "item-press" }));
    expect(field(view.container).value).toBe("Blueberry");
    expect(popup(view.container).hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("moves the highlight with the arrows and publishes aria-activedescendant", () => {
    const view = render(<Autocomplete options={SUGGESTIONS} />);
    const input = field(view.container);
    pressKey(input, "ArrowDown");
    expect(input.getAttribute("aria-expanded")).toBe("true");
    const selected = rows(view.container).filter(
      (row) => row.getAttribute("aria-selected") === "true",
    );
    expect(selected).toHaveLength(1);
    expect(selected[0]?.textContent).toBe("Apple");
    expect(input.getAttribute("aria-activedescendant")).toBe(selected[0]?.id);
    pressKey(input, "ArrowDown");
    expect(
      view.container.querySelector('[role="option"][data-active]')?.textContent,
    ).toBe("Apricot");
    view.unmount();
  });

  it("commits the highlight on Enter and closes on Escape", () => {
    const onChange = vi.fn();
    const view = render(<Autocomplete options={SUGGESTIONS} onChange={onChange} />);
    const input = field(view.container);
    pressKey(input, "ArrowDown");
    pressKey(input, "ArrowDown");
    pressKey(input, "Enter");
    expect(onChange).toHaveBeenCalledWith("Apricot", expect.objectContaining({ reason: "item-press" }));
    expect(field(view.container).value).toBe("Apricot");
    expect(popup(view.container).hasAttribute("hidden")).toBe(true);

    act(() => field(view.container).focus());
    pressKey(field(view.container), "Escape");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(popup(view.container).hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("closes when focus leaves the field and stays open when it moves inside", () => {
    const view = render(<Autocomplete trigger options={SUGGESTIONS} openOnFocus />);
    const input = field(view.container);
    act(() => input.focus());
    expect(popup(view.container).hasAttribute("hidden")).toBe(false);
    const trigger = view.container.querySelector<HTMLElement>('[data-part="trigger"]');
    act(() => {
      input.dispatchEvent(
        new FocusEvent("focusout", { bubbles: true, relatedTarget: trigger }),
      );
    });
    expect(popup(view.container).hasAttribute("hidden")).toBe(false);
    act(() => {
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    });
    expect(popup(view.container).hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("clears the value, reports the empty string and focuses the field", () => {
    const onChange = vi.fn();
    const onInput = vi.fn();
    const view = render(
      <Autocomplete
        defaultValue="Banana"
        options={SUGGESTIONS}
        onChange={onChange}
        onInput={onInput}
      />,
    );
    const clear = view.container.querySelector<HTMLElement>('[data-part="clear"]');
    act(() => clear?.click());
    expect(onChange).toHaveBeenCalledWith("", expect.objectContaining({ reason: "clear-press" }));
    expect(onInput).toHaveBeenCalledWith("");
    expect(field(view.container).value).toBe("");
    expect(document.activeElement).toBe(field(view.container));
    view.unmount();
  });

  it("moves focus into the field after the trigger is pressed", () => {
    const view = render(<Autocomplete trigger options={SUGGESTIONS} />);
    const trigger = view.container.querySelector<HTMLElement>('[data-part="trigger"]');
    act(() => trigger?.click());
    expect(field(view.container).getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(field(view.container));
    act(() => trigger?.click());
    expect(field(view.container).getAttribute("aria-expanded")).toBe("false");
    view.unmount();
  });

  it("lets a controlled value win over a selection until the host accepts it", () => {
    const onChange = vi.fn();
    const view = render(<Autocomplete value="Apple" options={SUGGESTIONS} onChange={onChange} />);
    type(field(view.container), "ban");
    act(() => rows(view.container)[0]?.click());
    expect(onChange).toHaveBeenCalledWith("Banana", expect.objectContaining({ reason: "item-press" }));
    expect(field(view.container).value).toBe("Banana");

    // The adapter resends the same prop on every render, which must not undo the
    // text the user picked.
    view.rerender(<Autocomplete value="Apple" options={SUGGESTIONS} onChange={onChange} />);
    expect(field(view.container).value).toBe("Banana");

    view.rerender(<Autocomplete value="Banana" options={SUGGESTIONS} onChange={onChange} />);
    expect(field(view.container).value).toBe("Banana");
    view.unmount();
  });

  it("drives the text from a controlled query and reports typing", () => {
    const onInput = vi.fn();
    const view = render(
      <Autocomplete query="ap" options={SUGGESTIONS} onInput={onInput} openOnFocus />,
    );
    act(() => field(view.container).focus());
    expect(rowTexts(view.container)).toEqual(["Apple", "Apricot"]);
    type(field(view.container), "ban");
    expect(onInput).toHaveBeenCalledWith("ban");
    // The host still says "ap", and React must put the controlled value back.
    expect(field(view.container).value).toBe("ap");
    expect(rowTexts(view.container)).toEqual(["Apple", "Apricot"]);
    view.unmount();
  });

  it("disables typing, opening and options", () => {
    const view = render(<Autocomplete disabled options={SUGGESTIONS} />);
    const input = field(view.container);
    expect(input.disabled).toBe(true);
    expect(input.getAttribute("aria-disabled")).toBe("true");
    act(() => input.focus());
    pressKey(input, "ArrowDown");
    expect(rows(view.container)).toHaveLength(0);
    expect(popup(view.container).hasAttribute("hidden")).toBe(true);
    view.unmount();
  });

  it("renders an icon for a suggestion that has one", () => {
    const view = render(
      <Autocomplete
        options={SUGGESTIONS}
        openOnFocus
        optionIcons={{ Banana: { tag: "svg", attrs: { "data-icon": "banana" } } }}
      />,
    );
    act(() => field(view.container).focus());
    const icon = view.container.querySelector('[data-part="icon"]');
    expect(icon?.getAttribute("data-slot")).toBe("autocomplete-item-icon");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.querySelector("svg")?.getAttribute("data-icon")).toBe("banana");
    view.unmount();
  });
});

describe("Autocomplete: api and channels", () => {
  it("exposes the api through the controller, hands ref the root, and honors an id prefix", () => {
    const controller = createAutocompleteController();
    let element: HTMLElement | null = null;
    const view = render(
      <Autocomplete
        id="fruit"
        options={SUGGESTIONS}
        openOnFocus
        controller={controller}
        ref={(value) => {
          element = value;
        }}
        data-testid="fruit-field"
        className="row"
      />,
    );
    expect(element).toBe(view.container.querySelector('[data-part="root"]'));
    expect(field(view.container).value).toBe("");
    act(() => field(view.container).focus());
    expect(popup(view.container).id).toBe("fruit-popup");
    expect(field(view.container).id).toBe("fruit-input");
    expect(
      view.container.querySelector('[role="listbox"]')?.getAttribute("id"),
    ).toBe("fruit-listbox");
    act(() => controller.setValue("Banana"));
    expect(field(view.container).value).toBe("Banana");
    expect(popup(view.container).hasAttribute("hidden")).toBe(true);
    expect(view.container.querySelector('[data-part="root"]')?.getAttribute("data-testid")).toBe(
      "fruit-field",
    );
    expect(view.container.querySelector('[data-part="root"]')?.className).toBe("row");
    view.unmount();
  });

  it("delegates the root's element to a render function", () => {
    const view = render(
      <Autocomplete
        options={SUGGESTIONS}
        render={(props, state) => (
          <section data-render-state={state.state} {...props}>
            {props.children as ReactNode}
          </section>
        )}
      />,
    );
    const root = view.container.querySelector("section");
    expect(root).not.toBeNull();
    expect(root?.getAttribute("data-render-state")).toBe("closed");
    expect(root?.getAttribute("data-slot")).toBe("autocomplete");
    view.unmount();
  });
});
