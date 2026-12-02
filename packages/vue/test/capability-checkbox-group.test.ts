// What CheckboxGroup and Checkbox offer beyond their primitives' options, on
// Vue: the compound group with a select-all parent box.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { h, nextTick } from "vue";
import { Checkbox } from "../src/checkbox";
import { CheckboxGroup } from "../src/checkbox-group";

afterEach(() => {
  document.body.innerHTML = "";
});

const click = async (box: HTMLInputElement | undefined): Promise<void> => {
  box?.click();
  await nextTick();
};

describe("capability parity: Vue compound CheckboxGroup", () => {
  it.each([
    ["capability(checkbox-group.compound) drives child boxes and a select-all parent from the group"],
    ["capability(checkbox.parent) checks, mixes and toggles every allValues box"],
  ])("%s", async () => {
    const onChange = vi.fn();
    const wrapper = mount(CheckboxGroup, {
      props: { label: "Toppings", defaultValue: ["a"], allValues: ["a", "b"], name: "toppings", onChange },
      slots: {
        default: () => [
          h(Checkbox, { parent: true, label: "All" }),
          h(Checkbox, { value: "a", label: "A" }),
          h(Checkbox, { value: "b", label: "B" }),
        ],
      },
      attachTo: document.body,
    });
    await nextTick();
    const view = wrapper.element as HTMLElement;

    const boxes = (): HTMLInputElement[] => [...view.querySelectorAll("input[type='checkbox']")] as HTMLInputElement[];
    expect(boxes()).toHaveLength(3);
    expect(boxes().map((box) => box.checked)).toEqual([false, true, false]);
    expect(boxes()[0]?.indeterminate).toBe(true);
    expect(boxes().map((box) => box.name)).toEqual(["toppings", "toppings", "toppings"]);
    await click(boxes()[2]);
    expect(onChange).toHaveBeenLastCalledWith(["a", "b"]);
    expect(boxes().map((box) => box.checked)).toEqual([true, true, true]);
    expect(boxes()[0]?.indeterminate).toBe(false);
    await click(boxes()[0]);
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(boxes().map((box) => box.checked)).toEqual([false, false, false]);
    await click(boxes()[0]);
    expect(onChange).toHaveBeenLastCalledWith(["a", "b"]);

  });
});
