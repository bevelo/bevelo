// The Vue spelling of the primitives' options: `v-model` drives the primary
// value, named models drive the others, and the primitive's callbacks arrive as
// declared component events.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import { Button } from "../src/button";
import { Checkbox } from "../src/checkbox";
import { Combobox } from "../src/combobox";
import { ImageCropper } from "../src/image-cropper";
import { Listbox } from "../src/listbox";
import { Steps } from "../src/steps";
import { Switch } from "../src/switch";
import { Tree } from "../src/tree";

afterEach(() => {
  document.body.innerHTML = "";
});

const TREE = [
  { id: "src", label: "src", children: [{ id: "index", label: "index.ts" }] },
  { id: "docs", label: "docs" },
];

describe("v-model", () => {
  it("drives a checkbox both ways through modelValue", async () => {
    const checked = ref(false);
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(Checkbox, {
            label: "Accept",
            modelValue: checked.value,
            "onUpdate:modelValue": (next: boolean) => {
              checked.value = next;
            },
          }),
      }),
      { attachTo: document.body },
    );
    const control = document.body.querySelector<HTMLInputElement>("input[type='checkbox']")!;
    control.click();
    await nextTick();
    expect(checked.value).toBe(true);
    checked.value = false;
    await nextTick();
    expect(control.checked).toBe(false);
    wrapper.unmount();
  });

  it("emits change with the primitive's payload", async () => {
    const onChange = vi.fn();
    const wrapper = mount(Switch, { props: { label: "Wifi", onChange }, attachTo: document.body });
    document.body.querySelector<HTMLElement>("[role='switch']")!.click();
    await nextTick();
    expect(onChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(wrapper.emitted("change")?.[0]).toEqual([true, expect.objectContaining({ reason: "press" })]);
    wrapper.unmount();
  });

  it("drives named models: v-model:expanded and v-model:selected on a tree", async () => {
    const expanded = ref<string[]>([]);
    const selected = ref<string | undefined>(undefined);
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(Tree, {
            items: TREE,
            label: "Files",
            expanded: expanded.value,
            "onUpdate:expanded": (next: string[]) => {
              expanded.value = next;
            },
            ...(selected.value === undefined ? {} : { selected: selected.value }),
            "onUpdate:selected": (next: string | string[]) => {
              selected.value = typeof next === "string" ? next : next[0];
            },
          }),
      }),
      { attachTo: document.body },
    );
    const row = document.body.querySelector<HTMLElement>("[data-id='src']")!;
    row.click();
    await nextTick();
    expect(expanded.value).toEqual(["src"]);
    expect(selected.value).toBe("src");
    expect(document.body.textContent).toContain("index.ts");
    wrapper.unmount();
  });

  it("hands the primitive a callback only while the host listens", async () => {
    const items = [
      { id: "a", label: "Account" },
      { id: "b", label: "Billing" },
    ];
    const silent = mount(Steps, { props: { items, current: "a" } });
    expect(silent.find("button").exists()).toBe(false);
    silent.unmount();

    const onSelect = vi.fn();
    const listening = mount(Steps, { props: { items, current: "a", onSelect }, attachTo: document.body });
    await nextTick();
    const buttons = listening.findAll("button");
    expect(buttons.length).toBeGreaterThan(0);
    await buttons[buttons.length - 1]!.trigger("click");
    expect(onSelect).toHaveBeenCalledWith("b");
    listening.unmount();
  });

  it("renders a tree row through the row slot", () => {
    const wrapper = mount(Tree, {
      props: { items: TREE, label: "Files", defaultExpanded: ["src"] },
      slots: { row: ({ item, level }: { item: { label: string }; level: number }) => `${level}:${item.label}` },
    });
    expect(wrapper.text()).toContain("1:src");
    expect(wrapper.text()).toContain("2:index.ts");
    wrapper.unmount();
  });

  it("renders list rows through the option slot and takes its texts as props", () => {
    const options = [
      { value: "apple", label: "Apple" },
      { value: "pear", label: "Pear" },
    ];
    const listbox = mount(Listbox, {
      props: { label: "Fruit", options, modelValue: "pear" },
      slots: { option: ({ option, selected }: { option: { label: string }; selected: boolean }) => `${option.label}${selected ? "*" : ""}` },
    });
    expect(listbox.text()).toContain("Pear*");
    expect(listbox.text()).toContain("Apple");
    listbox.unmount();

    const combobox = mount(Combobox, {
      props: { label: "Fruit", options, defaultOpen: true, inputValue: "zzz", emptyText: "Nothing here" },
      attachTo: document.body,
    });
    expect(document.body.textContent).toContain("Nothing here");
    expect(document.body.textContent).not.toContain("No results");
    combobox.unmount();
  });

  it("keeps a button pending while the promise its click handler returns runs", async () => {
    let finish: () => void = () => {};
    const onClick = () => new Promise<void>((resolve) => {
      finish = resolve;
    });
    const wrapper = mount(Button, { props: { label: "Save", onClick }, attachTo: document.body });
    wrapper.element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await nextTick();
    expect(wrapper.element.getAttribute("data-state")).toBe("pending");
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
    expect(wrapper.element.getAttribute("data-state")).toBe("idle");
    wrapper.unmount();
  });

  it("drives an image cropper's zoom both ways through v-model:zoom", async () => {
    const zoom = ref(1);
    const wrapper = mount(
      defineComponent({
        setup: () => () =>
          h(ImageCropper, {
            src: "a.png",
            label: "Photo",
            maxZoom: 3,
            zoom: zoom.value,
            "onUpdate:zoom": (next: number) => {
              zoom.value = next;
            },
          }),
      }),
      { attachTo: document.body },
    );
    const zoomIn = document.body.querySelector<HTMLButtonElement>('[data-zoom="in"]')!;
    zoomIn.click();
    await nextTick();
    expect(zoom.value).toBe(1.25);
    zoomIn.click();
    await nextTick();
    expect(zoom.value).toBe(1.5);
    expect(document.body.querySelector<HTMLInputElement>("[data-zoom-slider]")?.value).toBe("1.5");
    wrapper.unmount();
  });
});
