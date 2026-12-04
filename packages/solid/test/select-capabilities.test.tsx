// What a Solid host can do with Select beyond the primitive's options: the
// callbacks, the controller, the render functions and the async helper, each
// driven through the DOM the way a reader would.

import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Select, createSelectController } from "../src/select";
import type { SelectListState, SelectValueState } from "../src/select";
import { createAsyncOptions } from "../src/async-options";

let dispose: (() => void) | undefined;

function mount(node: () => JSX.Element): void {
  const host = document.createElement("div");
  document.body.append(host);
  dispose = render(node, host);
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const fruits = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
];

const settle = async (): Promise<void> => {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

function type(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const trigger = (): HTMLButtonElement => document.body.querySelector<HTMLButtonElement>('[data-part="button"]')!;
const panel = (): HTMLElement | null => document.body.querySelector<HTMLElement>('[data-slot="select-content"]');
const search = (): HTMLInputElement => panel()!.querySelector<HTMLInputElement>("input")!;
const rowTexts = (): string[] =>
  [...document.body.querySelectorAll('[role="option"]')].map((row) => row.textContent ?? "");

describe("Select capabilities", () => {
  it("capability(select.placement) composes side and align into the panel's placement", async () => {
    const controller = createSelectController();
    mount(() => <Select label="Fruit" options={fruits} side="top" align="start" controller={controller} />);
    await settle();
    trigger().getBoundingClientRect = () => new DOMRect(100, 500, 120, 32);
    controller.open();
    await settle();
    expect(panel()?.getAttribute("data-placement")).toBe("top-start");
  });

  it("capability(select.query-change) reports the search field's text", async () => {
    const onQueryChange = vi.fn();
    mount(() => <Select label="Fruit" options={fruits} searchable open onQueryChange={onQueryChange} />);
    await settle();
    type(search(), "ba");
    await settle();
    expect(onQueryChange).toHaveBeenLastCalledWith("ba");
    expect(rowTexts()).toEqual(["Banana"]);
  });

  it("capability(select.highlight) reports the active value and its index", async () => {
    const onHighlight = vi.fn();
    mount(() => <Select label="Fruit" options={fruits} searchable open onHighlight={onHighlight} />);
    await settle();
    const press = (key: string): void => {
      search().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    };
    // The search highlights the first match, so one step reaches the second.
    press("ArrowDown");
    await settle();
    expect(onHighlight).toHaveBeenLastCalledWith("banana", { index: 1 });
  });

  it("capability(select.container) portals the panel into the given element", async () => {
    const container = document.createElement("section");
    document.body.append(container);
    mount(() => <Select label="Fruit" options={fruits} open container={container} />);
    await settle();
    expect(container.querySelector('[data-slot="select-content"]')).not.toBeNull();
  });

  it("capability(select.controller) reaches focus, setValue and getValue beside the primitive api", async () => {
    const controller = createSelectController();
    mount(() => <Select label="Fruit" options={fruits} multiple controller={controller} />);
    await settle();
    controller.focus();
    expect(document.activeElement).toBe(trigger());
    controller.setValue(["apple", "cherry"]);
    await settle();
    expect(controller.getValue()).toEqual(["apple", "cherry"]);
    expect(trigger().textContent).toContain("Apple");
    controller.setValue(null);
    await settle();
    expect(controller.getValue()).toEqual([]);
  });

  it("capability(select.custom-rendering) renders rows, the value and the select-all text from the host", async () => {
    const seen: SelectValueState[] = [];
    mount(() => (
      <Select
        label="Fruit"
        options={fruits}
        multiple
        selectAll
        selectAllLabel="Every fruit"
        open
        item={(state) => (
          <b data-row={state.index}>
            {state.option.label}
            {state.selected ? " (on)" : ""}
          </b>
        )}
        selection={(state) => {
          seen.push(state);
          return <i>{state.placeholder ? "pick" : state.labels.join("+")}</i>;
        }}
      />
    ));
    await settle();
    expect(trigger().textContent).toContain("pick");
    expect(document.body.querySelector('[data-part="all"]')?.textContent).toBe("Every fruit");
    (document.body.querySelectorAll('[role="option"]')[2] as HTMLElement).click();
    await settle();
    expect(document.body.querySelector('[data-row="1"]')?.textContent).toBe("Banana (on)");
    expect(trigger().textContent).toContain("Banana");
    expect(seen.at(-1)).toMatchObject({ placeholder: false, values: ["banana"], labels: ["Banana"] });
  });

  it("capability(select.groups) renders grouped options inside a labelled group", async () => {
    mount(() => (
      <Select
        label="Food"
        open
        options={[
          { value: "apple", label: "Apple", group: "Fruit" },
          { value: "leek", label: "Leek", group: "Vegetables" },
        ]}
      />
    ));
    await settle();
    const groups = [...document.body.querySelectorAll('[role="group"]')];
    expect(groups).toHaveLength(2);
    expect(groups[1]?.querySelector('[data-part="label"]')?.textContent).toBe("Vegetables");
    expect(groups[1]?.querySelector('[role="option"]')?.textContent).toContain("Leek");
  });

  it("capability(select.empty) renders the empty content when no row is left", async () => {
    let last: SelectListState | undefined;
    mount(() => (
      <Select
        label="Fruit"
        options={fruits}
        searchable
        open
        empty={(state) => {
          last = state;
          return <>Nothing matches “{state.query}”</>;
        }}
      />
    ));
    await settle();
    expect(document.body.querySelector('[data-part="empty"]')).toBeNull();
    type(search(), "zz");
    await settle();
    expect(panel()?.querySelector('div[data-part="empty"]')?.textContent).toBe("Nothing matches “zz”");
    expect({ ...last }).toEqual({ status: "idle", query: "zz", count: 0, empty: true, loading: false });
  });

  it("capability(select.async) feeds createAsyncOptions results through options, status and onQueryChange", async () => {
    vi.useFakeTimers();
    const load = vi.fn((query: string) =>
      Promise.resolve(fruits.filter((fruit) => fruit.label.toLowerCase().includes(query.toLowerCase()))),
    );
    mount(() => {
      const results = createAsyncOptions(load, { immediate: true });
      return (
        <Select
          label="Fruit"
          open
          searchable
          options={results.items}
          status={results.status}
          onQueryChange={results.setQuery}
        />
      );
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledWith("", expect.objectContaining({ page: 0 }));
    expect(rowTexts()).toEqual(["Apple", "Banana", "Cherry"]);
    type(search(), "an");
    await Promise.resolve();
    expect(document.body.querySelector('[data-slot="select-status"]')?.textContent).toBe("loading");
    await vi.advanceTimersByTimeAsync(150);
    expect(load).toHaveBeenLastCalledWith("an", expect.objectContaining({ page: 0 }));
    expect(rowTexts()).toEqual(["Banana"]);
    expect(document.body.querySelector('[data-slot="select-status"]')?.textContent).toBe("ready");
  });
});
