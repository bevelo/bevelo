// What a Vue host can do with Select beyond the primitive's options: the
// events, the exposed api, the slots and the async helper, each driven through
// the DOM the way a reader would.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import type { VNodeChild } from "vue";
import { Select } from "../src/select";
import type { SelectApi, SelectEmptySlotProps, SelectValueSlotProps } from "../src/select";
import { useAsyncOptions } from "../src/async-options";

const cleanups: Array<() => void> = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const fruits = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
];

function mountSelect(
  props: Record<string, unknown>,
  slots: Record<string, (scope: never) => VNodeChild> = {},
): { readonly api: () => SelectApi } {
  const instance = ref<{ api: SelectApi } | null>(null);
  const host = defineComponent({
    render() {
      return h(Select, { ref: instance, label: "Fruit", ...props } as never, slots as never);
    },
  });
  const wrapper = mount(host, { attachTo: document.body });
  cleanups.push(() => wrapper.unmount());
  return { api: () => instance.value!.api };
}

const settle = async (): Promise<void> => {
  await nextTick();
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
    const { api } = mountSelect({ options: fruits, side: "top", align: "start" });
    await settle();
    // jsdom lays nothing out: put the trigger low enough that "top" fits.
    trigger().getBoundingClientRect = () => new DOMRect(100, 500, 120, 32);
    api().open();
    await settle();
    expect(panel()?.getAttribute("data-placement")).toBe("top-start");
  });

  it("capability(select.query-change) emits queryChange with the search field's text", async () => {
    const onQueryChange = vi.fn();
    mountSelect({ options: fruits, searchable: true, open: true, onQueryChange });
    await settle();
    type(search(), "ba");
    await settle();
    expect(onQueryChange).toHaveBeenLastCalledWith("ba");
    expect(rowTexts()).toEqual(["Banana"]);
  });

  it("capability(select.highlight) emits highlight with the active value and its index", async () => {
    const onHighlight = vi.fn();
    mountSelect({ options: fruits, searchable: true, open: true, onHighlight });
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
    mountSelect({ options: fruits, open: true, container });
    await settle();
    expect(container.querySelector('[data-slot="select-content"]')).not.toBeNull();
  });

  it("capability(select.controller) exposes focus, setValue and getValue beside the primitive api", async () => {
    const onChange = vi.fn();
    const { api } = mountSelect({ options: fruits, multiple: true, onChange });
    await settle();
    api().focus();
    expect(document.activeElement).toBe(trigger());
    api().setValue(["apple", "cherry"]);
    await settle();
    expect(api().getValue()).toEqual(["apple", "cherry"]);
    expect(trigger().textContent).toContain("Apple");
    api().setValue(null);
    await settle();
    expect(api().getValue()).toEqual([]);
    api().open();
    await settle();
    expect(panel()).not.toBeNull();
  });

  it("capability(select.custom-rendering) renders rows, the value and the select-all text from the host", async () => {
    const valueScopes: SelectValueSlotProps[] = [];
    mountSelect(
      { options: fruits, multiple: true, selectAll: true, selectAllText: "Every fruit", open: true },
      {
        option: (scope: { option: { label: string }; index: number; selected: boolean; active: boolean; disabled: boolean }) =>
          h("b", { "data-row": scope.index }, `${scope.option.label}${scope.selected ? " (on)" : ""}`),
        value: (scope: SelectValueSlotProps) => {
          valueScopes.push(scope);
          return h("i", scope.placeholder ? "pick" : scope.labels.join("+"));
        },
      },
    );
    await settle();
    expect(trigger().textContent).toContain("pick");
    expect(valueScopes.at(-1)).toMatchObject({ placeholder: true, values: [], value: null, label: "" });
    expect(document.body.querySelector('[data-part="all"]')?.textContent).toBe("Every fruit");
    (document.body.querySelectorAll('[role="option"]')[2] as HTMLElement).click();
    await settle();
    expect(document.body.querySelector('[data-row="1"]')?.textContent).toBe("Banana (on)");
    expect(trigger().textContent).toContain("Banana");
    expect(valueScopes.at(-1)).toMatchObject({ placeholder: false, values: ["banana"], labels: ["Banana"] });
  });

  it("capability(select.groups) renders grouped options inside a labelled group", async () => {
    mountSelect({
      open: true,
      options: [
        { value: "apple", label: "Apple", group: "Fruit" },
        { value: "leek", label: "Leek", group: "Vegetables" },
      ],
    });
    await settle();
    const groups = [...document.body.querySelectorAll('[role="group"]')];
    expect(groups).toHaveLength(2);
    expect(groups[1]?.querySelector('[data-part="label"]')?.textContent).toBe("Vegetables");
    expect(groups[1]?.querySelector('[role="option"]')?.textContent).toContain("Leek");
  });

  it("capability(select.empty) renders the empty slot when no row is left", async () => {
    const scopes: SelectEmptySlotProps[] = [];
    mountSelect(
      { options: fruits, searchable: true, open: true },
      {
        empty: (scope: SelectEmptySlotProps) => {
          scopes.push(scope);
          return `Nothing matches “${scope.query}”`;
        },
      },
    );
    await settle();
    expect(document.body.querySelector('[data-part="empty"]')).toBeNull();
    type(search(), "zz");
    await settle();
    expect(panel()?.querySelector('div[data-part="empty"]')?.textContent).toBe("Nothing matches “zz”");
    expect(scopes.at(-1)).toEqual({ status: "idle", query: "zz", count: 0, empty: true, loading: false });
  });

  it("capability(select.async) feeds useAsyncOptions results through options, status and queryChange", async () => {
    vi.useFakeTimers();
    const load = vi.fn((query: string) =>
      Promise.resolve(fruits.filter((fruit) => fruit.label.toLowerCase().includes(query.toLowerCase()))),
    );
    const host = defineComponent({
      setup() {
        const results = useAsyncOptions(load, { immediate: true });
        return () =>
          h(Select, {
            label: "Fruit",
            open: true,
            searchable: true,
            options: results.items,
            status: results.status,
            onQueryChange: results.setQuery,
          });
      },
    });
    const wrapper = mount(host, { attachTo: document.body });
    cleanups.push(() => wrapper.unmount());
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledWith("", expect.objectContaining({ page: 0 }));
    expect(rowTexts()).toEqual(["Apple", "Banana", "Cherry"]);
    type(search(), "an");
    await nextTick();
    expect(document.body.querySelector('[data-slot="select-status"]')?.textContent).toBe("loading");
    await vi.advanceTimersByTimeAsync(150);
    expect(load).toHaveBeenLastCalledWith("an", expect.objectContaining({ page: 0 }));
    expect(rowTexts()).toEqual(["Banana"]);
    expect(document.body.querySelector('[data-slot="select-status"]')?.textContent).toBe("ready");
  });
});
