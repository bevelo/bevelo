// What Listbox offers beyond its primitive on Vue: a read-only selection, the
// orientation marker, the highlight report, group headings, custom rows and
// the exposed api.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import { Listbox } from "../src/listbox";

afterEach(() => {
  document.body.innerHTML = "";
});

const FRUIT = [
  { value: "apple", label: "Apple", group: "Pome" },
  { value: "pear", label: "Pear", group: "Pome" },
  { value: "plum", label: "Plum", group: "Drupe" },
  { value: "kiwi", label: "Kiwi", disabled: true },
];

const key = async (element: Element, name: string): Promise<void> => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  await nextTick();
};

describe("Listbox capabilities (Vue)", () => {
  it("capability(listbox.read-only) pins the selection and marks the list read-only", async () => {
    const onChange = vi.fn();
    const wrapper = mount(Listbox, {
      props: { label: "Fruit", options: FRUIT, readOnly: true, defaultValue: "pear", onChange },
      attachTo: document.body,
    });
    const root = document.querySelector<HTMLElement>('[role="listbox"]')!;
    expect(root.getAttribute("aria-readonly")).toBe("true");
    document.querySelector<HTMLElement>('[data-value="apple"], [role="option"]')!.click();
    await nextTick();
    expect(onChange).not.toHaveBeenCalled();
    const selected = [...document.querySelectorAll('[role="option"][aria-selected="true"]')].map((row) => row.textContent);
    expect(selected.join()).toContain("Pear");
    wrapper.unmount();
  });

  it("capability(listbox.orientation) writes the axis on the root", () => {
    const wrapper = mount(Listbox, { props: { label: "Fruit", options: FRUIT, orientation: "horizontal" }, attachTo: document.body });
    expect(document.querySelector('[role="listbox"]')?.getAttribute("data-orientation")).toBe("horizontal");
    wrapper.unmount();
  });

  it("capability(listbox.highlight) reports the row the keyboard moves to", async () => {
    const onHighlight = vi.fn();
    const wrapper = mount(Listbox, { props: { label: "Fruit", options: FRUIT, onHighlight }, attachTo: document.body });
    const root = document.querySelector<HTMLElement>('[role="listbox"]')!;
    await key(root, "ArrowDown");
    expect(onHighlight).toHaveBeenLastCalledWith("pear", { index: 1 });
    wrapper.unmount();
  });

  it("capability(listbox.groups) capability(listbox.items) renders group headings and custom rows with their state", async () => {
    const wrapper = mount(Listbox, {
      props: { label: "Fruit", options: FRUIT, defaultValue: "plum", indicator: true },
      slots: {
        groupLabel: (props: { group: string }) => `— ${props.group}`,
        option: (props: { option: { label: string }; selected: boolean }) => `${props.option.label}${props.selected ? " (picked)" : ""}`,
      },
      attachTo: document.body,
    });
    const headings = [...document.querySelectorAll('[role="group"] > [data-part="label"]')];
    expect(headings.map((heading) => heading.textContent)).toEqual(["— Pome", "— Drupe"]);
    expect(headings[0]!.getAttribute("aria-hidden")).toBe("true");
    const plum = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((row) => row.textContent?.includes("Plum"))!;
    expect(plum.textContent).toBe("Plum (picked)");
    wrapper.unmount();

    const marked = mount(Listbox, {
      props: { label: "Fruit", options: FRUIT, defaultValue: "plum", indicator: true },
      slots: { checkIcon: () => "●" },
      attachTo: document.body,
    });
    expect(document.querySelector('[aria-selected="true"] [data-part="indicator"]')?.textContent).toBe("●");
    marked.unmount();
  });

  it("capability(listbox.controller) the exposed api selects all, clears and focuses", async () => {
    const instance = ref<{ api: { selectAll(): void; clear(): void; focus(): void; values(): string[] } } | null>(null);
    const onChange = vi.fn();
    const wrapper = mount(
      defineComponent({
        setup: () => () => h(Listbox, { ref: instance, label: "Fruit", options: FRUIT, multiple: true, onChange }),
      }),
      { attachTo: document.body },
    );
    const api = instance.value!.api;
    api.selectAll();
    await nextTick();
    expect(api.values()).toEqual(["apple", "pear", "plum"]);
    expect(onChange).toHaveBeenLastCalledWith(["apple", "pear", "plum"], expect.objectContaining({ reason: "imperative" }));
    api.clear();
    await nextTick();
    expect(api.values()).toEqual([]);
    api.focus();
    expect(document.activeElement?.getAttribute("role")).toBe("option");
    wrapper.unmount();
  });
});
