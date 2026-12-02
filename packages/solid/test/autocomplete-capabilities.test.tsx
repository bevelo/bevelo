// What a Solid host can do with Autocomplete beyond the primitive's options:
// read-only, status, open control, looping, submit, grouped items, form
// fields, highlight, the controller, row rendering and the async helper, each
// driven through the DOM the way a reader would.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Autocomplete, createAutocompleteController } from "../src/autocomplete";
import type { AutocompleteItemState, AutocompleteStatusState } from "../src/autocomplete";
import { createAsyncOptions } from "../src/async-options";

const disposers: Array<() => void> = [];

function mount(node: () => JSX.Element): void {
  const host = document.createElement("div");
  document.body.append(host);
  disposers.push(render(node, host));
}

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const fruits = ["Apple", "Banana", "Cherry"];

const settle = async (): Promise<void> => {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

const input = (): HTMLInputElement => document.body.querySelector<HTMLInputElement>('[data-part="input"]')!;
const popupOpen = (): boolean => document.body.querySelector('[data-part="popup"]')?.hasAttribute("hidden") === false;
const rowTexts = (): string[] =>
  [...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent ?? "");
const activeRow = (): string | undefined =>
  document.body.querySelector('[role="option"][data-active]')?.textContent ?? undefined;

function press(key: string): void {
  input().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

function type(text: string): void {
  input().value = text;
  input().dispatchEvent(new Event("input", { bubbles: true }));
}

describe("Autocomplete capabilities", () => {
  it("capability(autocomplete.read-only) keeps the popup shut, hides clear and commits nothing", async () => {
    const onOpenChange = vi.fn();
    const onChange = vi.fn();
    mount(() => (
      <Autocomplete
        label="Fruit"
        options={fruits}
        defaultValue="Apple"
        readOnly
        trigger
        onOpenChange={onOpenChange}
        onChange={onChange}
      />
    ));
    await settle();
    expect(input().hasAttribute("readonly")).toBe(true);
    expect(input().value).toBe("Apple");
    expect(document.body.querySelector('[data-part="clear"]')).toBeNull();
    input().focus();
    press("ArrowDown");
    press("Enter");
    (document.body.querySelector('[data-part="trigger"]') as HTMLElement).click();
    await settle();
    expect(popupOpen()).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("capability(autocomplete.status) drives loading from status and renders the status and empty content", async () => {
    let last: AutocompleteStatusState | undefined;
    const [status, setStatus] = createSignal("loading");
    mount(() => (
      <Autocomplete
        label="Fruit"
        options={fruits}
        status={status()}
        defaultOpen
        statusText={(state) => {
          last = state;
          return <>{state.loading ? "Searching" : `${state.count} found`}</>;
        }}
        emptyText={(state) => <>Nothing for “{state.query}”</>}
      />
    ));
    await settle();
    const region = (): Element | null => document.body.querySelector('div[role="status"][data-part="status"]');
    expect(region()?.textContent).toBe("Searching");
    expect(document.body.querySelector('[data-part="loading"]')).not.toBeNull();
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
    setStatus("ready");
    await settle();
    expect(region()?.textContent).toBe("3 found");
    expect({ ...last }).toEqual({ loading: false, count: 3, query: "", empty: false, status: "ready" });
    input().focus();
    type("zz");
    await settle();
    expect(document.body.querySelector('[data-part="empty"]')?.textContent).toBe("Nothing for “zz”");
    expect(region()?.textContent).toBe("0 found");
  });

  it("capability(autocomplete.open) reports every transition and follows a controlled open", async () => {
    const [open, setOpen] = createSignal(false);
    const reports: boolean[] = [];
    mount(() => (
      <Autocomplete
        label="Fruit"
        options={fruits}
        open={open()}
        onOpenChange={(next) => {
          reports.push(next);
          setOpen(next);
        }}
      />
    ));
    await settle();
    expect(popupOpen()).toBe(false);
    input().focus();
    await settle();
    expect(reports).toEqual([true]);
    expect(popupOpen()).toBe(true);
    press("Escape");
    await settle();
    expect(reports).toEqual([true, false]);
    setOpen(true);
    await settle();
    expect(popupOpen()).toBe(true);
    expect(reports).toEqual([true, false]);
  });

  it("capability(autocomplete.open) restores a controlled open the host does not accept, and honours defaultOpen", async () => {
    const onOpenChange = vi.fn();
    mount(() => <Autocomplete label="Fruit" options={fruits} open={false} onOpenChange={onOpenChange} />);
    await settle();
    input().focus();
    await settle();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(popupOpen()).toBe(false);
    for (const dispose of disposers.splice(0)) dispose();
    document.body.innerHTML = "";
    mount(() => <Autocomplete label="Fruit" options={fruits} defaultOpen />);
    await settle();
    expect(popupOpen()).toBe(true);
  });

  it("capability(autocomplete.loop) wraps ArrowDown from the last row to the first and ArrowUp back", async () => {
    mount(() => <Autocomplete label="Fruit" options={fruits} loop />);
    await settle();
    input().focus();
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowDown");
    await settle();
    expect(activeRow()).toBe("Cherry");
    press("ArrowDown");
    await settle();
    expect(activeRow()).toBe("Apple");
    press("ArrowUp");
    await settle();
    expect(activeRow()).toBe("Cherry");
  });

  it("capability(autocomplete.submit) calls onSubmit after a choice, never for clear", async () => {
    const onSubmit = vi.fn();
    const onChange = vi.fn();
    mount(() => (
      <Autocomplete label="Fruit" options={fruits} submitOnSelect onSubmit={onSubmit} onChange={onChange} />
    ));
    await settle();
    input().focus();
    await settle();
    (document.body.querySelectorAll('[role="option"]')[1] as HTMLElement).click();
    await settle();
    expect(onChange).toHaveBeenLastCalledWith("Banana");
    expect(onSubmit).toHaveBeenCalledWith("Banana");
    input().focus();
    press("ArrowDown");
    press("Enter");
    await settle();
    expect(onSubmit).toHaveBeenLastCalledWith("Apple");
    (document.body.querySelector('[data-part="clear"]') as HTMLElement).click();
    await settle();
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("capability(autocomplete.items) lays suggestions out in groups and separators, with emptyItems while blank", async () => {
    mount(() => (
      <Autocomplete
        label="Fruit"
        items={[
          { type: "group", label: "Tree fruits", items: ["Apple", "Cherry"] },
          { type: "separator" },
          { type: "group", label: "Berries", items: ["Blueberry", "Strawberry"] },
          "Banana",
        ]}
        emptyItems={[{ type: "group", label: "Recent", items: ["Cherry"] }]}
      />
    ));
    await settle();
    input().focus();
    await settle();
    expect(rowTexts()).toEqual(["Cherry"]);
    expect(document.body.querySelector('[role="group"] [data-part="label"]')?.textContent).toBe("Recent");
    type("berr");
    await settle();
    expect(rowTexts()).toEqual(["Blueberry", "Strawberry"]);
    type("a");
    await settle();
    const groups = [...document.body.querySelectorAll('[role="listbox"] > [role="group"]')];
    expect(groups.map((group) => group.querySelector('[data-part="label"]')?.textContent)).toEqual([
      "Tree fruits",
      "Berries",
    ]);
    const label = groups[0]!.querySelector('[data-part="label"][data-scope="group"]')!;
    expect(groups[0]!.getAttribute("aria-labelledby")).toBe(label.id);
    expect(document.body.querySelectorAll('[role="listbox"] > [role="separator"][data-part="separator"]')).toHaveLength(1);
    expect(rowTexts()).toEqual(["Apple", "Strawberry", "Banana"]);
    (document.body.querySelectorAll('[role="option"]')[2] as HTMLElement).click();
    await settle();
    expect(input().value).toBe("Banana");
  });

  it("capability(autocomplete.form) puts name, form and required on the field", async () => {
    const form = document.createElement("form");
    form.id = "order";
    document.body.append(form);
    mount(() => <Autocomplete label="Fruit" options={fruits} name="fruit" form="order" required />);
    await settle();
    expect(input().name).toBe("fruit");
    expect(input().form).toBe(form);
    expect(input().required).toBe(true);
    expect(input().validity.valueMissing).toBe(true);
    input().focus();
    type("Kiwi");
    await settle();
    expect([...new FormData(form)]).toEqual([["fruit", "Kiwi"]]);
  });

  it("capability(autocomplete.highlight) reports the active suggestion and its index", async () => {
    const onHighlight = vi.fn();
    mount(() => <Autocomplete label="Fruit" options={fruits} onHighlight={onHighlight} />);
    await settle();
    input().focus();
    press("ArrowDown");
    press("ArrowDown");
    await settle();
    expect(onHighlight.mock.calls).toEqual([
      ["Apple", { index: 0 }],
      ["Banana", { index: 1 }],
    ]);
    press("Escape");
    await settle();
    expect(onHighlight).toHaveBeenLastCalledWith(undefined, { index: -1 });
  });

  it("capability(autocomplete.controller) reaches focus beside the primitive api", async () => {
    const onChange = vi.fn();
    const controller = createAutocompleteController();
    mount(() => <Autocomplete label="Fruit" options={fruits} onChange={onChange} controller={controller} />);
    await settle();
    controller.focus();
    expect(document.activeElement).toBe(input());
    controller.setValue("Cherry");
    await settle();
    expect(input().value).toBe("Cherry");
    expect(onChange).toHaveBeenCalledWith("Cherry");
    controller.open();
    await settle();
    expect(popupOpen()).toBe(true);
  });

  it("capability(autocomplete.custom-rendering) gives the item render function the match segments", async () => {
    let last: AutocompleteItemState | undefined;
    mount(() => (
      <Autocomplete
        label="Fruit"
        options={fruits}
        item={(state) => {
          last = state;
          return (
            <>
              {state.segments.map((segment) => (segment.match ? <mark>{segment.text}</mark> : segment.text))}
            </>
          );
        }}
      />
    ));
    await settle();
    input().focus();
    type("an");
    await settle();
    expect(document.body.querySelector('[role="option"] mark')?.textContent).toBe("an");
    expect(rowTexts()).toEqual(["Banana"]);
    expect(last?.option).toBe("Banana");
    expect(last?.index).toBe(0);
    expect(last?.segments).toEqual([
      { text: "B", match: false },
      { text: "an", match: true },
      { text: "ana", match: false },
    ]);
  });

  it("capability(autocomplete.async) feeds createAsyncOptions results through items, status and onInput", async () => {
    vi.useFakeTimers();
    const cities = ["Berlin", "Boston", "Paris"];
    const load = vi.fn((query: string) =>
      Promise.resolve(cities.filter((city) => city.toLowerCase().startsWith(query.toLowerCase()))),
    );
    mount(() => {
      const results = createAsyncOptions(load, { debounce: 200 });
      return (
        <Autocomplete
          label="City"
          items={results.items}
          status={results.status}
          filter={() => true}
          onInput={results.setQuery}
          statusText={(state) => <>{state.loading ? "Searching" : `${state.count} cities`}</>}
        />
      );
    });
    await Promise.resolve();
    expect(load).not.toHaveBeenCalled();
    input().focus();
    type("b");
    await Promise.resolve();
    expect(document.body.querySelector('[data-part="status"]')?.textContent).toBe("Searching");
    await vi.advanceTimersByTimeAsync(200);
    expect(load).toHaveBeenCalledWith("b", expect.objectContaining({ page: 0 }));
    expect(rowTexts()).toEqual(["Berlin", "Boston"]);
    expect(document.body.querySelector('[data-part="status"]')?.textContent).toBe("2 cities");
  });
});
