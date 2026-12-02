// The composed Combobox on Vue: the host's markup made of parts, driven with
// real events, asserting the DOM, the ARIA and the reported payloads.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import type { VNodeChild } from "vue";
import {
  Combobox,
  ComboboxChip,
  ComboboxChipRemove,
  ComboboxChips,
  ComboboxChipsOverflow,
  ComboboxClear,
  ComboboxContent,
  ComboboxCreate,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIcon,
  ComboboxItemIndicator,
  ComboboxItemText,
  ComboboxLabel,
  ComboboxList,
  ComboboxSelectAll,
  ComboboxSeparator,
  ComboboxStatus,
  ComboboxTrigger,
  ComboboxValue,
  ComboboxValueIcon,
} from "../src/combobox";
import type { ComboboxCompoundHandle, ComboboxListData } from "../src/combobox";

afterEach(() => {
  document.body.innerHTML = "";
});

const CITIES = [
  { value: "berlin", label: "Berlin" },
  { value: "bern", label: "Bern" },
  { value: "oslo", label: "Oslo" },
];

const settle = async (): Promise<void> => {
  await Promise.resolve();
  await nextTick();
};

function rows(): VNodeChild[] {
  return CITIES.map((city) =>
    h(ComboboxItem, { key: city.value, value: city.value, label: city.label }, () => [
      h(ComboboxItemText),
      h(ComboboxItemIndicator, null, () => "✓"),
    ]),
  );
}

async function render(props: Record<string, unknown> | (() => Record<string, unknown>), body: () => VNodeChild[] = () => [
  h(ComboboxInput),
  h(ComboboxContent, null, () => [h(ComboboxList, null, () => rows())]),
]) {
  const wrapper = mount(
    defineComponent({ setup: () => () => h(Combobox, typeof props === "function" ? props() : props, { default: body }) }),
    { attachTo: document.body },
  );
  await settle();
  const input = document.querySelector<HTMLInputElement>('[data-part="input"]')!;
  const options = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="option"][data-value]')];
  const key = async (name: string): Promise<KeyboardEvent> => {
    const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    await settle();
    return event;
  };
  const type = async (text: string): Promise<void> => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
  };
  return { wrapper, input, options, key, type };
}

describe("composed Combobox (Vue)", () => {
  it("capability(combobox.compound) wires the input, trigger, label, clear, empty, status and value icon", async () => {
    const onOpenChange = vi.fn();
    const view = await render({ label: "City", onOpenChange }, () => [
      h(ComboboxLabel, null, () => "City"),
      h(ComboboxValueIcon, null, () => "★"),
      h(ComboboxInput),
      h(ComboboxTrigger, null, { default: (state: { open: boolean }) => (state.open ? "close" : "open") }),
      h(ComboboxClear),
      h(ComboboxContent, null, () => [
        h(ComboboxList, null, () => rows()),
        h(ComboboxEmpty, null, () => "Nothing"),
        h(ComboboxStatus, null, { default: (state: { count: number }) => `${state.count} results` }),
      ]),
    ]);
    const label = document.querySelector("label[data-part='label']")!;
    expect(label.getAttribute("for")).toBe(view.input.id);
    expect(view.input.getAttribute("role")).toBe("combobox");
    expect(document.querySelector('[data-part="value-icon"]')?.getAttribute("aria-hidden")).toBe("true");
    const trigger = document.querySelector<HTMLButtonElement>('[data-part="trigger"]')!;
    trigger.click();
    await settle();
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: "imperative" }));
    expect(trigger.textContent).toBe("close");
    expect(view.input.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector('[role="listbox"]')?.id).toBe(view.input.getAttribute("aria-controls"));
    expect(document.querySelector('[data-part="status"]')?.textContent).toBe("3 results");
    await view.type("zzz");
    expect(view.options()).toHaveLength(0);
    expect(document.querySelector('[data-part="empty"]')?.textContent).toBe("Nothing");
    document.querySelector<HTMLButtonElement>('[data-part="clear"]')!.click();
    await settle();
    expect(view.input.value).toBe("");
    expect(view.options()).toHaveLength(3);
    view.wrapper.unmount();
  });

  it("capability(combobox.multiple) chips, chip removal, select-all, value text and maxSelected", async () => {
    const values = ref<string[]>(["berlin"]);
    const onChange = vi.fn();
    const view = await render(
      () => ({
        multiple: true,
        maxSelected: 2,
        modelValue: values.value,
        "onUpdate:modelValue": (next: string[]) => {
          values.value = next;
        },
        onChange,
        itemToLabel: (value: string) => CITIES.find((city) => city.value === value)?.label ?? value,
        defaultOpen: true,
      }),
      () => [
        h(ComboboxChips, null, () => [
          h(ComboboxValue, null, {
            default: (state: { values: readonly string[]; labels: readonly string[] }) =>
              state.values.map((value, index) =>
                h(ComboboxChip, { key: value, value }, () => [state.labels[index], h(ComboboxChipRemove, { "aria-label": "Remove" })]),
              ),
          }),
          h(ComboboxChipsOverflow, null, { default: (state: { count: number }) => `${state.count} chosen` }),
        ]),
        h(ComboboxInput),
        h(ComboboxContent, null, () => [h(ComboboxSelectAll), h(ComboboxList, null, () => rows())]),
      ],
    );
    expect(document.querySelector('[role="listbox"]')?.getAttribute("aria-multiselectable")).toBe("true");
    view.options()[1]!.click();
    await settle();
    expect(onChange).toHaveBeenLastCalledWith(["berlin", "bern"], expect.objectContaining({ reason: "item-press" }));
    expect([...document.querySelectorAll('[data-part="chip"]')].map((chip) => chip.firstChild?.textContent)).toEqual(["Berlin", "Bern"]);
    expect(document.querySelector('[data-part="chips-overflow"]')?.textContent).toBe("2 chosen");
    const oslo = view.options()[2]!;
    expect(oslo.getAttribute("aria-disabled")).toBe("true");
    oslo.click();
    await settle();
    expect(values.value).toEqual(["berlin", "bern"]);
    document.querySelector<HTMLButtonElement>('[data-part="chip-remove"]')!.click();
    await settle();
    expect(onChange).toHaveBeenLastCalledWith(["bern"], expect.objectContaining({ reason: "chip-remove" }));
    document.querySelector<HTMLElement>('[data-part="select-all"]')!.click();
    await settle();
    expect(onChange).toHaveBeenLastCalledWith(["berlin", "bern", "oslo"], expect.objectContaining({ reason: "select-all" }));
    view.wrapper.unmount();
  });

  it("capability(combobox.custom-value) Enter with no highlighted row chooses the typed text", async () => {
    const onChange = vi.fn();
    const view = await render({ allowCustomValue: true, onChange });
    await view.type("Lisbon");
    expect((await view.key("Enter")).defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith("Lisbon", expect.objectContaining({ reason: "item-press" }));
    expect(view.input.value).toBe("Lisbon");
    view.wrapper.unmount();
  });

  it("capability(combobox.create) the create row reports the typed text and shows a pending promise", async () => {
    let settleCreate: () => void = () => {};
    const onCreate = vi.fn(() => new Promise<void>((resolve) => (settleCreate = resolve)));
    const view = await render({ defaultOpen: true }, () => [
      h(ComboboxInput),
      h(ComboboxContent, null, () => [
        h(ComboboxList, null, () => rows()),
        h(ComboboxCreate, { onCreate }, { default: (state: { query: string; pending: boolean }) => (state.pending ? "Adding…" : `Add ${state.query}`) }),
      ]),
    ]);
    expect(document.querySelector('[data-part="create"]')).toBeNull();
    await view.type(" Rome ");
    const row = document.querySelector<HTMLElement>('[data-part="create"]')!;
    expect(row.textContent).toBe("Add Rome");
    row.click();
    await settle();
    expect(onCreate).toHaveBeenCalledWith("Rome");
    expect(row.textContent).toBe("Adding…");
    settleCreate();
    await settle();
    expect(document.querySelector('[data-part="create"]')?.textContent).toBe("Add Rome");
    view.wrapper.unmount();
  });

  it("capability(combobox.query) defaultQuery starts the field and filters the rows", async () => {
    const view = await render({ defaultQuery: "ber", defaultOpen: true });
    expect(view.input.value).toBe("ber");
    expect(view.options().map((option) => option.dataset.value)).toEqual(["berlin", "bern"]);
    view.wrapper.unmount();
  });

  it("capability(combobox.highlight) capability(combobox.loop) the arrows report the highlight and wrap only with loop", async () => {
    const onHighlight = vi.fn();
    const view = await render({ onHighlight });
    await view.key("ArrowDown");
    expect(document.querySelector('[data-part="content"]')).not.toBeNull();
    await view.key("ArrowDown");
    expect(onHighlight).toHaveBeenLastCalledWith("berlin", { index: 0 });
    expect(view.input.getAttribute("aria-activedescendant")).toBe(view.options()[0]!.id);
    expect(view.options()[0]!.hasAttribute("data-highlighted")).toBe(true);
    await view.key("ArrowUp");
    expect(onHighlight).toHaveBeenLastCalledWith("oslo", { index: 2 });
    view.wrapper.unmount();

    const stuck = vi.fn();
    const bounded = await render({ loop: false, onHighlight: stuck, defaultOpen: true });
    await bounded.key("ArrowDown");
    await bounded.key("ArrowUp");
    expect(stuck).toHaveBeenCalledTimes(1);
    bounded.wrapper.unmount();
  });

  it("capability(combobox.read-only) a read-only combobox never opens or changes", async () => {
    const onChange = vi.fn();
    const onOpenChange = vi.fn();
    const view = await render({ readOnly: true, defaultValue: "oslo", onChange, onOpenChange });
    expect(view.input.readOnly).toBe(true);
    await view.key("ArrowDown");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(document.querySelector('[data-part="content"]')).toBeNull();
    view.wrapper.unmount();
  });

  it("capability(combobox.items) the list slot receives items, emptyItems while the query is empty, and itemToLabel names values", async () => {
    const items: ComboboxListData = ["berlin", "oslo", "bern"];
    const recent: ComboboxListData = ["bern"];
    const view = await render(
      { items, emptyItems: recent, multiple: true, defaultValue: ["oslo"], itemToLabel: (value: string) => value.toUpperCase(), defaultOpen: true },
      () => [
        h(ComboboxValue),
        h(ComboboxInput),
        h(ComboboxContent, null, () => [
          h(ComboboxList, null, {
            default: (state: { items: ComboboxListData }) =>
              state.items.map((item) => h(ComboboxItem, { key: String(item), value: String(item) }, () => String(item))),
          }),
        ]),
      ],
    );
    expect(document.querySelector('[data-part="value"]')?.textContent).toBe("OSLO");
    expect(view.options().map((option) => option.dataset.value)).toEqual(["bern"]);
    await view.type("l");
    expect(view.options().map((option) => option.dataset.value)).toEqual(["berlin", "oslo"]);
    view.wrapper.unmount();
  });

  it("capability(combobox.custom-items) rows render their own content from the item state and the match segments", async () => {
    const view = await render({ defaultValue: "bern", defaultOpen: true }, () => [
      h(ComboboxInput),
      h(ComboboxContent, null, () => [
        h(ComboboxList, null, () =>
          CITIES.map((city) =>
            h(ComboboxItem, { key: city.value, value: city.value, label: city.label, disabled: city.value === "oslo" }, {
              default: (state: { selected: boolean; disabled: boolean }) => [
                h(ComboboxItemIcon, { mirror: true }, () => "→"),
                h(ComboboxItemText, null, {
                  default: (text: { segments: readonly { text: string; match: boolean }[] }) =>
                    text.segments.map((segment) => (segment.match ? h("mark", segment.text) : segment.text)),
                }),
                state.disabled ? " (off)" : "",
                h(ComboboxItemIndicator, null, () => "✓"),
              ],
            }),
          ),
        ),
      ]),
    ]);
    await view.type("er");
    const [berlin, bern] = view.options();
    expect(berlin!.querySelector("mark")?.textContent).toBe("er");
    expect(bern!.getAttribute("aria-selected")).toBe("true");
    expect(bern!.querySelector('[data-part="indicator"]')).not.toBeNull();
    expect(berlin!.querySelector('[data-part="indicator"]')).toBeNull();
    expect(berlin!.querySelector('[data-part="icon"]')?.hasAttribute("data-mirror")).toBe(true);
    await view.type("");
    expect(view.options()[2]!.textContent).toContain("(off)");
    view.wrapper.unmount();
  });

  it("capability(combobox.groups) groups are labelled and separated", async () => {
    const view = await render({ defaultOpen: true }, () => [
      h(ComboboxInput),
      h(ComboboxContent, null, () => [
        h(ComboboxList, null, () => [
          h(ComboboxGroup, null, () => [h(ComboboxGroupLabel, null, () => "Germany"), ...rows().slice(0, 1)]),
          h(ComboboxSeparator),
          h(ComboboxGroup, null, () => [h(ComboboxGroupLabel, null, () => "Norway"), ...rows().slice(2)]),
        ]),
      ]),
    ]);
    const groups = [...document.querySelectorAll<HTMLElement>('[role="group"]')];
    expect(groups).toHaveLength(2);
    expect(document.getElementById(groups[1]!.getAttribute("aria-labelledby")!)?.textContent).toBe("Norway");
    expect(document.querySelectorAll('[role="separator"]')).toHaveLength(1);
    await view.key("ArrowDown");
    await view.key("ArrowDown");
    expect(view.input.getAttribute("aria-activedescendant")).toBe(view.options()[1]!.id);
    view.wrapper.unmount();
  });

  it("capability(combobox.controller) the exposed api opens, sets, reads and focuses", async () => {
    const instance = ref<{ api: ComboboxCompoundHandle } | null>(null);
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(Combobox, { ref: instance, multiple: true }, () => [h(ComboboxInput), h(ComboboxContent, null, () => [h(ComboboxList, null, () => rows())])]),
      }),
      { attachTo: document.body },
    );
    await settle();
    const api = instance.value!.api;
    api.open();
    await settle();
    expect(api.isOpen()).toBe(true);
    api.setValue(["oslo", "bern"]);
    expect(api.getValue()).toEqual(["oslo", "bern"]);
    api.focus();
    expect(document.activeElement).toBe(document.querySelector('[data-part="input"]'));
    api.setQuery("os");
    await settle();
    expect(api.inputValue()).toBe("os");
    wrapper.unmount();
  });

  it("capability(combobox.controller) the data-path api adds focus, setValue, getValue and setQuery", async () => {
    const instance = ref<{ api: ComboboxCompoundHandle } | null>(null);
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Combobox, { ref: instance, label: "City", options: CITIES }) }),
      { attachTo: document.body },
    );
    await nextTick();
    const api = instance.value!.api;
    api.setValue("oslo");
    await nextTick();
    expect(api.getValue()).toBe("oslo");
    api.focus();
    expect(document.activeElement?.getAttribute("role")).toBe("combobox");
    wrapper.unmount();
  });
});

describe("Combobox placement and container (Vue)", () => {
  it("capability(combobox.placement) side and align compose the panel's placement", async () => {
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Combobox, { label: "City", options: CITIES, side: "bottom", align: "end", defaultOpen: true }) }),
      { attachTo: document.body },
    );
    await settle();
    await settle();
    expect(document.querySelector('[data-slot="combobox-content"]')?.getAttribute("data-placement")).toBe("bottom-end");
    wrapper.unmount();
  });

  it("capability(combobox.container) the panel portals into the host's container", async () => {
    const target = document.createElement("section");
    document.body.append(target);
    const wrapper = mount(
      defineComponent({ setup: () => () => h(Combobox, { label: "City", options: CITIES, container: target, defaultOpen: true }) }),
      { attachTo: document.body },
    );
    await settle();
    expect(target.querySelector('[data-slot="combobox-content"]')).not.toBeNull();
    wrapper.unmount();
  });
});
