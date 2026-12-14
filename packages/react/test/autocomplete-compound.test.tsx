// The compound Autocomplete: free text with suggestions the host composes.
// Focus and typing open the list, the keyboard moves and commits, a click
// commits, Escape closes, and the text joins a form.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Autocomplete,
  AutocompleteClear,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteGroup,
  AutocompleteGroupLabel,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteItemIcon,
  AutocompleteItemText,
  AutocompleteLabel,
  AutocompleteList,
  AutocompleteSeparator,
  AutocompleteStatus,
  AutocompleteTrigger,
  createAutocompleteController,
} from "../src/autocomplete";

let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  // The list portals into the body, so queries start there.
  return { container: document.body, rerender: (next: ReactNode) => act(() => root.render(next)) };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

const cities = ["Amsterdam", "Berlin", "Bern", "Lisbon"];

const input = (root: ParentNode) => root.querySelector<HTMLInputElement>('[role="combobox"]') as HTMLInputElement;
const optionTexts = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('[role="option"]')].map((el) => el.textContent);
const option = (root: ParentNode, text: string) =>
  [...root.querySelectorAll<HTMLElement>('[role="option"]')].find((el) => el.textContent === text) as HTMLElement;
const highlighted = (root: ParentNode) => root.querySelector<HTMLElement>('[role="option"][data-highlighted]')?.textContent;

function type(target: HTMLInputElement, text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, text);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function City(props: Record<string, unknown>) {
  return (
    <Autocomplete label="City" {...props}>
      <AutocompleteLabel>City</AutocompleteLabel>
      <AutocompleteInput placeholder="Search" />
      <AutocompleteTrigger aria-label="Show" />
      <AutocompleteClear aria-label="Clear" />
      <AutocompleteStatus>{(s) => `${s.count}${s.loading ? " loading" : ""}`}</AutocompleteStatus>
      <AutocompleteContent>
        <AutocompleteEmpty>No cities</AutocompleteEmpty>
        <AutocompleteList>
          <AutocompleteGroup label="Europe">
            <AutocompleteGroupLabel>Europe</AutocompleteGroupLabel>
            {cities.map((city) => (
              <AutocompleteItem key={city} value={city} disabled={city === props.disabledCity}>
                {city}
              </AutocompleteItem>
            ))}
          </AutocompleteGroup>
          <AutocompleteSeparator />
        </AutocompleteList>
      </AutocompleteContent>
    </Autocomplete>
  );
}

describe("compound Autocomplete", () => {
  it("stays closed on focus unless openOnFocus is set", () => {
    const view = render(<City />);
    act(() => input(view.container).focus());
    expect(input(view.container).getAttribute("aria-expanded")).toBe("false");
    type(input(view.container), "B");
    expect(input(view.container).getAttribute("aria-expanded")).toBe("true");
  });

  it("opens on focus with openOnFocus and closes from the trigger", () => {
    const onOpenChange = vi.fn();
    const view = render(<City openOnFocus onOpenChange={onOpenChange} />);
    const root = view.container.querySelector('[data-slot="autocomplete"]') as HTMLElement;
    expect(root.getAttribute("aria-label")).toBe("City");
    expect(input(view.container).getAttribute("aria-expanded")).toBe("false");
    act(() => input(view.container).focus());
    expect(input(view.container).getAttribute("aria-expanded")).toBe("true");
    expect(optionTexts(view.container)).toEqual(cities);
    expect(view.container.querySelector('[role="separator"]')).not.toBeNull();
    click(view.container.querySelector('[data-part="trigger"]') as HTMLElement);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.anything());
    expect(view.container.querySelector('[role="listbox"]')).toBeNull();
  });

  it("filters suggestions while typing and reports the text", () => {
    const onChange = vi.fn();
    const onInput = vi.fn();
    const view = render(<City onChange={onChange} onInput={onInput} />);
    type(input(view.container), "ber");
    expect(onInput).toHaveBeenLastCalledWith("ber");
    expect(onChange).toHaveBeenLastCalledWith("ber", expect.anything());
    expect(optionTexts(view.container)).toEqual(["Berlin", "Bern"]);
    expect(view.container.querySelector('[role="status"]')?.textContent).toBe("2");
    type(input(view.container), "xyz");
    expect(view.container.querySelector('[data-part="empty"]')?.textContent).toBe("No cities");
  });

  it("moves through suggestions with arrows and commits with Enter", () => {
    const onChange = vi.fn();
    const onHighlight = vi.fn();
    const view = render(
      <City loop onChange={onChange} onHighlight={onHighlight} disabledCity="Bern" />,
    );
    const field = input(view.container);
    const open = press(field, "ArrowDown");
    expect(open.defaultPrevented).toBe(true);
    expect(field.getAttribute("aria-expanded")).toBe("true");
    press(field, "ArrowDown");
    expect(highlighted(view.container)).toBe("Amsterdam");
    expect(onHighlight).toHaveBeenLastCalledWith("Amsterdam", { index: 0 });
    press(field, "ArrowUp");
    expect(highlighted(view.container)).toBe("Lisbon");
    press(field, "ArrowDown");
    press(field, "ArrowDown");
    press(field, "ArrowDown");
    expect(highlighted(view.container)).toBe("Lisbon");
    press(field, "Enter");
    expect(onChange).toHaveBeenLastCalledWith("Lisbon", expect.anything());
    expect(field.value).toBe("Lisbon");
    expect(field.getAttribute("aria-expanded")).toBe("false");
  });

  it("stops at either end by default, like the primitive", () => {
    const view = render(<City defaultOpen />);
    const field = input(view.container);
    press(field, "ArrowUp");
    expect(highlighted(view.container)).toBe("Lisbon");
    press(field, "ArrowDown");
    expect(highlighted(view.container)).toBe("Lisbon");
    press(field, "ArrowUp");
    press(field, "ArrowUp");
    press(field, "ArrowUp");
    press(field, "ArrowUp");
    expect(highlighted(view.container)).toBe("Amsterdam");
  });

  it("commits a clicked suggestion and submits it when asked", () => {
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    const view = render(<City defaultOpen submitOnSelect onSubmit={onSubmit} onChange={onChange} disabledCity="Bern" />);
    act(() => {
      option(view.container, "Berlin").dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
    });
    expect(highlighted(view.container)).toBe("Berlin");
    click(option(view.container, "Bern"));
    expect(onChange).not.toHaveBeenCalled();
    click(option(view.container, "Berlin"));
    expect(onChange).toHaveBeenLastCalledWith("Berlin", expect.anything());
    expect(onSubmit).toHaveBeenLastCalledWith("Berlin");
  });

  it("closes on Escape and clears the text", () => {
    const onChange = vi.fn();
    const view = render(<City defaultValue="Ber" defaultOpen onChange={onChange} />);
    expect(input(view.container).value).toBe("Ber");
    const escape = press(input(view.container), "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(view.container.querySelector('[role="listbox"]')).toBeNull();
    click(view.container.querySelector('[data-part="clear"]') as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith("", expect.anything());
    expect(input(view.container).value).toBe("");
  });

  it("ignores input while disabled or read-only", () => {
    const onChange = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(<City disabled onChange={onChange} onOpenChange={onOpenChange} />);
    expect(input(view.container).disabled).toBe(true);
    press(input(view.container), "ArrowDown");
    view.rerender(<City readOnly onChange={onChange} onOpenChange={onOpenChange} />);
    expect(input(view.container).readOnly).toBe(true);
    act(() => input(view.container).focus());
    type(input(view.container), "x");
    expect(onChange).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("keeps a controlled value", () => {
    const onChange = vi.fn();
    const view = render(<City value="Lis" onChange={onChange} />);
    type(input(view.container), "Lisb");
    expect(onChange).toHaveBeenLastCalledWith("Lisb", expect.anything());
    expect(input(view.container).value).toBe("Lis");
  });

  it("joins a form with its name", () => {
    const view = render(
      <form>
        <City name="city" required defaultValue="Bern" />
      </form>,
    );
    const form = view.container.querySelector("form") as HTMLFormElement;
    expect(new FormData(form).get("city")).toBe("Bern");
    expect(input(view.container).required).toBe(true);
  });

  it("filters by prefix, a custom function, or not at all", () => {
    const view = render(<City filter="startsWith" defaultOpen />);
    type(input(view.container), "er");
    expect(optionTexts(view.container)).toEqual([]);
    view.rerender(<City filter={(text: string, q: string) => text.endsWith(q)} defaultOpen />);
    expect(optionTexts(view.container)).toEqual([]);
    type(input(view.container), "n");
    expect(optionTexts(view.container)).toEqual(["Berlin", "Bern", "Lisbon"]);
    view.rerender(<City filter={false} defaultOpen />);
    expect(optionTexts(view.container)).toEqual(cities);
  });

  it("highlights the matched part of an item label", () => {
    const view = render(
      <Autocomplete defaultValue="isb" defaultOpen status="loading">
        <AutocompleteInput />
        <AutocompleteStatus>{(s) => s.status}</AutocompleteStatus>
        <AutocompleteContent>
          <AutocompleteEmpty>{(s) => (s.empty ? "none" : null)}</AutocompleteEmpty>
          <AutocompleteItem value="lisbon" label="Lisbon">
            <AutocompleteItemIcon mirror>i</AutocompleteItemIcon>
            <AutocompleteItemText>{({ segments }) => segments.map((s, i) => (s.match ? <b key={i}>{s.text}</b> : s.text))}</AutocompleteItemText>
          </AutocompleteItem>
        </AutocompleteContent>
      </Autocomplete>,
    );
    expect(view.container.querySelector("b")?.textContent).toBe("isb");
    expect(view.container.querySelector('[role="status"]')?.textContent).toBe("loading");
    expect(view.container.querySelector('[data-part="empty"]')).toBeNull();
    expect(view.container.querySelector('[data-part="icon"]')?.hasAttribute("data-mirror")).toBe(true);
  });

  it("renders items from the items prop, switching to emptyItems for an empty query", () => {
    const view = render(
      <Autocomplete items={["Oslo", "Bergen"]} emptyItems={["Recent"]} defaultOpen>
        <AutocompleteInput />
        <AutocompleteContent>
          <AutocompleteList>
            {({ items }) => (items as string[]).map((item) => <AutocompleteItem key={item}>{item}</AutocompleteItem>)}
          </AutocompleteList>
        </AutocompleteContent>
      </Autocomplete>,
    );
    expect(optionTexts(view.container)).toEqual(["Recent"]);
    type(input(view.container), "o");
    expect(optionTexts(view.container)).toEqual(["Oslo"]);
  });

  it("drives the text and the list through its controller", () => {
    const controller = createAutocompleteController();
    const onChange = vi.fn();
    const view = render(<City controller={controller} onChange={onChange} />);
    act(() => controller.open());
    expect(controller.isOpen()).toBe(true);
    expect(controller.visible()).toEqual(cities);
    act(() => controller.typeText("lis"));
    expect(controller.text()).toBe("lis");
    expect(controller.visible()).toEqual(["Lisbon"]);
    press(input(view.container), "ArrowDown");
    expect(controller.activeOption()).toBe("Lisbon");
    act(() => controller.commit());
    expect(onChange).toHaveBeenLastCalledWith("Lisbon", expect.anything());
    expect(controller.isOpen()).toBe(false);
    act(() => controller.toggle());
    expect(controller.isOpen()).toBe(true);
    act(() => controller.close());
    act(() => controller.select("Bern"));
    expect(controller.value()).toBe("Bern");
    act(() => controller.clear());
    expect(controller.value()).toBe("");
    act(() => controller.focus());
    expect(document.activeElement).toBe(input(view.container));
  });

  it("accepts inline completion on End and moves highlight with Home/End when no completion is active", () => {
    const onChange = vi.fn();
    const inlineView = render(<City inlineComplete onChange={onChange} />);
    const inlineField = input(inlineView.container);
    act(() => inlineField.focus());
    type(inlineField, "am");
    expect(inlineField.value).toBe("amsterdam");
    press(inlineField, "End");
    expect(onChange).toHaveBeenLastCalledWith("amsterdam", expect.objectContaining({ reason: "input-commit" }));
    expect(inlineField.value).toBe("amsterdam");

    unmount?.();
    unmount = undefined;
    document.body.innerHTML = "";

    const navView = render(<City defaultOpen />);
    const navField = input(navView.container);
    press(navField, "End");
    expect(highlighted(navView.container)).toBe("Lisbon");
    press(navField, "Home");
    expect(highlighted(navView.container)).toBe("Amsterdam");
  });
});
