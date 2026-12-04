// What a page can do with <bevelo-select> beyond the primitive's options: the
// events, the extended `api`, the render properties, the container and the
// async loader, each driven through the DOM the way a reader would.

import { flush } from "@bevelo/core";
import type { ListboxOption } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { UiSelectElement } from "../src/elements/select";
import type { SelectApi, SelectEmptyState, SelectValueState } from "../src/elements/select";
import { createAsyncOptionsLoader } from "../src/async-options";

type SelectHost = InstanceType<typeof UiSelectElement> & Record<string, unknown>;

const fruits: ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
];

function mount(setup: (element: SelectHost) => void = () => {}): SelectHost {
  const element = new UiSelectElement() as SelectHost;
  element.setAttribute("label", "Fruit");
  element.options = fruits;
  setup(element);
  document.body.append(element);
  flush();
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const trigger = (element: HTMLElement): HTMLButtonElement =>
  element.querySelector<HTMLButtonElement>('[data-part="button"]')!;
const panel = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-slot="select-content"]');
const search = (): HTMLInputElement => panel()!.querySelector<HTMLInputElement>("input")!;
const rowTexts = (): string[] =>
  [...document.querySelectorAll('[role="option"]')].map((row) => row.textContent ?? "");

function type(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
}

function press(key: string): void {
  search().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  flush();
}

describe("bevelo-select capabilities", () => {
  it("capability(select.placement) composes side and align into the panel's placement", () => {
    const element = mount((host) => {
      host.setAttribute("side", "top");
      host.setAttribute("align", "start");
    });
    trigger(element).getBoundingClientRect = () => new DOMRect(100, 500, 120, 32);
    (element.api as SelectApi).open();
    flush();
    expect(panel()?.getAttribute("data-placement")).toBe("top-start");
  });

  it("capability(select.query-change) dispatches bevelo-query-change with the search text", () => {
    const element = mount((host) => {
      host.setAttribute("searchable", "");
      host.setAttribute("open", "");
    });
    const queries: unknown[] = [];
    element.addEventListener("bevelo-query-change", (event) => queries.push((event as CustomEvent).detail));
    type(search(), "ba");
    expect(queries.at(-1)).toBe("ba");
    expect(rowTexts()).toEqual(["Banana"]);
  });

  it("capability(select.highlight) dispatches bevelo-highlight with the value and its index", () => {
    const element = mount((host) => {
      host.setAttribute("searchable", "");
      host.setAttribute("open", "");
    });
    const reports: unknown[] = [];
    element.addEventListener("bevelo-highlight", (event) => reports.push((event as CustomEvent).detail));
    // The search highlights the first match, so one step reaches the second.
    press("ArrowDown");
    expect(reports.at(-1)).toEqual(["banana", { index: 1 }]);
  });

  it("capability(select.container) portals the panel into the given element", () => {
    const container = document.createElement("section");
    document.body.append(container);
    mount((host) => {
      host.container = container;
      host.setAttribute("open", "");
    });
    expect(container.querySelector('[data-slot="select-content"]')).not.toBeNull();
  });

  it("capability(select.controller) adds focus, setValue and getValue to the element's api", () => {
    const element = mount((host) => host.setAttribute("multiple", ""));
    const api = element.api as SelectApi;
    api.focus();
    expect(document.activeElement).toBe(trigger(element));
    api.setValue(["apple", "cherry"]);
    flush();
    expect(api.getValue()).toEqual(["apple", "cherry"]);
    expect(trigger(element).textContent).toContain("Apple");
    api.setValue(null);
    flush();
    expect(api.getValue()).toEqual([]);
  });

  it("capability(select.custom-rendering) renders rows, the value and the select-all text from the host", () => {
    const seen: SelectValueState[] = [];
    const element = mount((host) => {
      host.setAttribute("multiple", "");
      host.setAttribute("select-all", "");
      host.setAttribute("select-all-text", "Every fruit");
      host.setAttribute("open", "");
      host.renderOption = (option: ListboxOption, state: { index: number; selected: boolean }) => {
        const bold = document.createElement("b");
        bold.dataset["row"] = String(state.index);
        bold.textContent = option.label + (state.selected ? " (on)" : "");
        return bold;
      };
      host.renderValue = (state: SelectValueState) => {
        seen.push(state);
        return state.placeholder ? "pick" : state.labels.join("+");
      };
    });
    expect(trigger(element).textContent).toContain("pick");
    expect(document.querySelector('[data-part="all"]')?.textContent).toBe("Every fruit");
    (document.querySelectorAll('[role="option"]')[2] as HTMLElement).click();
    flush();
    expect(document.querySelector('[data-row="1"]')?.textContent).toBe("Banana (on)");
    expect(trigger(element).textContent).toContain("Banana");
    expect(seen.at(-1)).toMatchObject({ placeholder: false, values: ["banana"], labels: ["Banana"] });
  });

  it("capability(select.groups) renders grouped options inside a labelled group", () => {
    mount((host) => {
      host.options = [
        { value: "apple", label: "Apple", group: "Fruit" },
        { value: "leek", label: "Leek", group: "Vegetables" },
      ];
      host.setAttribute("open", "");
    });
    const groups = [...document.querySelectorAll('[role="group"]')];
    expect(groups).toHaveLength(2);
    expect(groups[1]?.querySelector('[data-part="label"]')?.textContent).toBe("Vegetables");
    expect(groups[1]?.querySelector('[role="option"]')?.textContent).toContain("Leek");
  });

  it("capability(select.empty) renders renderEmpty when no row is left", () => {
    const seen: SelectEmptyState[] = [];
    mount((host) => {
      host.setAttribute("searchable", "");
      host.setAttribute("open", "");
      host.renderEmpty = (state: SelectEmptyState) => {
        seen.push(state);
        return `Nothing matches “${state.query}”`;
      };
    });
    expect(document.querySelector('[data-part="empty"]')).toBeNull();
    type(search(), "zz");
    expect(panel()?.querySelector('div[data-part="empty"]')?.textContent).toBe("Nothing matches “zz”");
    expect(seen.at(-1)).toEqual({ status: "idle", query: "zz", count: 0, empty: true, loading: false });
  });

  it("capability(select.async) feeds createAsyncOptionsLoader results through options, status and bevelo-query-change", async () => {
    vi.useFakeTimers();
    const load = vi.fn((query: string) =>
      Promise.resolve(fruits.filter((fruit) => fruit.label.toLowerCase().includes(query.toLowerCase()))),
    );
    const element = mount((host) => {
      host.options = [];
      host.setAttribute("searchable", "");
      host.setAttribute("open", "");
    });
    const loader = createAsyncOptionsLoader(load, {
      immediate: true,
      onChange: (state) => {
        element.options = state.items;
        element.setAttribute("status", state.status);
        flush();
      },
    });
    element.addEventListener("bevelo-query-change", (event) => loader.setQuery((event as CustomEvent).detail as string));
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledWith("", expect.objectContaining({ page: 0 }));
    expect(rowTexts()).toEqual(["Apple", "Banana", "Cherry"]);
    type(search(), "an");
    expect(document.querySelector('[data-slot="select-status"]')?.textContent).toBe("loading");
    await vi.advanceTimersByTimeAsync(150);
    expect(load).toHaveBeenLastCalledWith("an", expect.objectContaining({ page: 0 }));
    expect(rowTexts()).toEqual(["Banana"]);
    expect(document.querySelector('[data-slot="select-status"]')?.textContent).toBe("ready");
    loader.dispose();
  });
});
