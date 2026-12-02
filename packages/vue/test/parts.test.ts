// The composition contract on Vue: the kit renders every part, the host's
// element borrows the part's attributes and listeners through the projection.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { defineComponent, h } from "vue";
import { itemPrimitive } from "@bevelo/core/primitives/item";
import { createVuePart, createVuePartsRoot } from "../src/parts";

const ItemRoot = createVuePartsRoot(itemPrimitive);
const ItemDescription = createVuePart(itemPrimitive, "description");

afterEach(() => {
  document.body.innerHTML = "";
});

describe("vue parts", () => {
  it("projects the root contract and resolves named parts", () => {
    const Host = defineComponent({
      setup: () => () =>
        h(ItemRoot, { description: "the desc" }, () => [
          h(ItemDescription, null, () => "hello"),
        ]),
    });
    const wrapper = mount(Host);
    const root = wrapper.element as HTMLElement;
    expect(root.getAttribute("data-slot")).toBe("item");
    expect(root.getAttribute("data-size")).not.toBeNull();
    const part = root.querySelector<HTMLElement>('[data-part="description"]');
    expect(part).not.toBeNull();
    expect(part!.textContent).toBe("hello");
    wrapper.unmount();
  });

  it("a part outside its root throws", () => {
    const Host = defineComponent({
      setup: () => () => h(ItemDescription, null, () => "orphan"),
    });
    expect(() => mount(Host)).toThrow(/outside its composition root/);
  });
});
