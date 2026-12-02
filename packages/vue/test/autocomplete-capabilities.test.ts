// What a Vue host can do with Autocomplete beyond the primitive's options:
// read-only, status, open control, looping, submit, grouped items, form
// fields, highlight, the exposed api, row rendering and the async helper,
// each driven through the DOM the way a reader would.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import type { VNodeChild } from "vue";
import { Autocomplete } from "../src/autocomplete";
import type { AutocompleteApi, AutocompleteOptionSlotProps, AutocompleteStatusSlotProps } from "../src/autocomplete";
import { useAsyncOptions } from "../src/async-options";

const cleanups: Array<() => void> = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const fruits = ["Apple", "Banana", "Cherry"];

function mountAutocomplete(
  props: Record<string, unknown>,
  slots: Record<string, (scope: never) => VNodeChild> = {},
): { readonly api: () => AutocompleteApi } {
  const instance = ref<{ api: AutocompleteApi } | null>(null);
  const host = defineComponent({
    render() {
      return h(Autocomplete, { ref: instance, label: "Fruit", ...props } as never, slots as never);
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
    mountAutocomplete({ options: fruits, defaultValue: "Apple", readOnly: true, trigger: true, onOpenChange, onChange });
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

  it("capability(autocomplete.status) drives loading from status and renders the status and empty slots", async () => {
    const scopes: AutocompleteStatusSlotProps[] = [];
    const status = ref("loading");
    const host = defineComponent({
      render() {
        return h(
          Autocomplete,
          { label: "Fruit", options: fruits, status: status.value, defaultOpen: true },
          {
            status: (scope: AutocompleteStatusSlotProps) => {
              scopes.push(scope);
              return scope.loading ? "Searching" : `${scope.count} found`;
            },
            empty: (scope: AutocompleteStatusSlotProps) => `Nothing for “${scope.query}”`,
          },
        );
      },
    });
    const wrapper = mount(host, { attachTo: document.body });
    cleanups.push(() => wrapper.unmount());
    await settle();
    const region = (): Element | null => document.body.querySelector('div[role="status"][data-part="status"]');
    expect(region()?.textContent).toBe("Searching");
    expect(document.body.querySelector('[data-part="loading"]')).not.toBeNull();
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
    status.value = "ready";
    await settle();
    expect(region()?.textContent).toBe("3 found");
    expect(scopes.at(-1)).toEqual({ loading: false, count: 3, query: "", empty: false, status: "ready" });
    input().focus();
    type("zz");
    await settle();
    expect(document.body.querySelector('[data-part="empty"]')?.textContent).toBe("Nothing for “zz”");
    expect(region()?.textContent).toBe("0 found");
  });

  it("capability(autocomplete.open) reports every transition and follows v-model:open", async () => {
    const open = ref(false);
    const reports: boolean[] = [];
    const host = defineComponent({
      render() {
        return h(Autocomplete, {
          label: "Fruit",
          options: fruits,
          open: open.value,
          "onUpdate:open": (next: boolean) => {
            reports.push(next);
            open.value = next;
          },
        });
      },
    });
    const wrapper = mount(host, { attachTo: document.body });
    cleanups.push(() => wrapper.unmount());
    await settle();
    expect(popupOpen()).toBe(false);
    input().focus();
    await settle();
    expect(reports).toEqual([true]);
    expect(popupOpen()).toBe(true);
    press("Escape");
    await settle();
    expect(reports).toEqual([true, false]);
    open.value = true;
    await settle();
    expect(popupOpen()).toBe(true);
    expect(reports).toEqual([true, false]);
  });

  it("capability(autocomplete.open) restores a controlled open the host does not accept, and honours defaultOpen", async () => {
    const onOpenChange = vi.fn();
    mountAutocomplete({ options: fruits, open: false, onOpenChange });
    await settle();
    input().focus();
    await settle();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(popupOpen()).toBe(false);
    document.body.innerHTML = "";
    mountAutocomplete({ options: fruits, defaultOpen: true });
    await settle();
    expect(popupOpen()).toBe(true);
  });

  it("capability(autocomplete.loop) wraps ArrowDown from the last row to the first and ArrowUp back", async () => {
    mountAutocomplete({ options: fruits, loop: true });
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

  it("capability(autocomplete.submit) emits submit after a choice, never for clear", async () => {
    const onSubmit = vi.fn();
    const onChange = vi.fn();
    mountAutocomplete({ options: fruits, submitOnSelect: true, onSubmit, onChange });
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
    mountAutocomplete({
      items: [
        { type: "group", label: "Tree fruits", items: ["Apple", "Cherry"] },
        { type: "separator" },
        { type: "group", label: "Berries", items: ["Blueberry", "Strawberry"] },
        "Banana",
      ],
      emptyItems: [{ type: "group", label: "Recent", items: ["Cherry"] }],
    });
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
    const indexes = [...document.body.querySelectorAll('[role="option"]')].map((row) => row.id);
    expect(new Set(indexes).size).toBe(3);
    (document.body.querySelectorAll('[role="option"]')[2] as HTMLElement).click();
    await settle();
    expect(input().value).toBe("Banana");
  });

  it("capability(autocomplete.form) puts name, form and required on the field", async () => {
    const form = document.createElement("form");
    form.id = "order";
    document.body.append(form);
    mountAutocomplete({ options: fruits, name: "fruit", form: "order", required: true });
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

  it("capability(autocomplete.highlight) emits highlight with the active suggestion and its index", async () => {
    const onHighlight = vi.fn();
    mountAutocomplete({ options: fruits, onHighlight });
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

  it("capability(autocomplete.controller) exposes focus beside the primitive api", async () => {
    const onChange = vi.fn();
    const { api } = mountAutocomplete({ options: fruits, onChange });
    await settle();
    api().focus();
    expect(document.activeElement).toBe(input());
    api().setValue("Cherry");
    await settle();
    expect(input().value).toBe("Cherry");
    expect(onChange).toHaveBeenCalledWith("Cherry");
    api().open();
    await settle();
    expect(popupOpen()).toBe(true);
  });

  it("capability(autocomplete.custom-rendering) gives the option slot the match segments", async () => {
    const scopes: AutocompleteOptionSlotProps[] = [];
    mountAutocomplete(
      { options: fruits },
      {
        option: (scope: AutocompleteOptionSlotProps) => {
          scopes.push(scope);
          return scope.segments.map((segment) => (segment.match ? h("mark", segment.text) : segment.text));
        },
      },
    );
    await settle();
    input().focus();
    type("an");
    await settle();
    expect(document.body.querySelector('[role="option"] mark')?.textContent).toBe("an");
    expect(rowTexts()).toEqual(["Banana"]);
    expect(scopes.at(-1)).toMatchObject({
      option: "Banana",
      index: 0,
      segments: [
        { text: "B", match: false },
        { text: "an", match: true },
        { text: "ana", match: false },
      ],
    });
  });

  it("capability(autocomplete.async) feeds useAsyncOptions results through items, status and input", async () => {
    vi.useFakeTimers();
    const cities = ["Berlin", "Boston", "Paris"];
    const load = vi.fn((query: string) =>
      Promise.resolve(cities.filter((city) => city.toLowerCase().startsWith(query.toLowerCase()))),
    );
    const host = defineComponent({
      setup() {
        const results = useAsyncOptions(load, { debounce: 200 });
        return () =>
          h(
            Autocomplete,
            {
              label: "City",
              items: results.items,
              status: results.status,
              filter: () => true,
              onInput: results.setQuery,
            },
            { status: (scope: AutocompleteStatusSlotProps) => (scope.loading ? "Searching" : `${scope.count} cities`) },
          );
      },
    });
    const wrapper = mount(host, { attachTo: document.body });
    cleanups.push(() => wrapper.unmount());
    await nextTick();
    expect(load).not.toHaveBeenCalled();
    input().focus();
    type("b");
    await nextTick();
    expect(document.body.querySelector('[data-part="status"]')?.textContent).toBe("Searching");
    expect(document.body.querySelector('[data-part="loading"]')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(load).toHaveBeenCalledWith("b", expect.objectContaining({ page: 0 }));
    expect(rowTexts()).toEqual(["Berlin", "Boston"]);
    expect(document.body.querySelector('[data-part="status"]')?.textContent).toBe("2 cities");
  });
});
