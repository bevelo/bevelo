// The Vue adapter's contract: Vue owns placement and lifetime, the instance owns
// its DOM. These tests assert exactly that seam, against the real components.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { h } from "vue";
import { Button } from "../src/button";
import { Icon } from "../src/icon";
import { Input } from "../src/input";

afterEach(() => {
  document.body.innerHTML = "";
});

/** The kit's element inside Vue's container, or a failure that names the test. */
function control(wrapper: { readonly element: HTMLElement }, selector: string): HTMLElement {
  // The headless adapter owns no container: the component's root is the element
  // itself, so a selector matches the wrapper root first and its subtree second.
  if (wrapper.element.matches(selector)) {
    return wrapper.element;
  }
  const element = wrapper.element.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error(`expected to find \`${selector}\` inside the container`);
  }
  return element;
}

describe("Button", () => {
  it("renders the component's element inside Vue's container", () => {
    const wrapper = mount(Button, { props: { label: "Save" } });
    // The host owns the element now: there is no container div, the root is the
    // button itself — the same shift the React and Solid adapters made.
    expect(wrapper.element.tagName).toBe("BUTTON");
    expect(control(wrapper, "button").textContent).toBe("Save");
    expect(control(wrapper, "button").getAttribute("data-state")).toBe("idle");
    wrapper.unmount();
  });

  it("feeds the onClick alias to onPress with the schema prop's arguments", () => {
    const onPress = vi.fn();
    const wrapper = mount(Button, { props: { label: "Go", onClick: onPress } });
    control(wrapper, "button").click();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onPress.mock.calls[0]?.[1]).toEqual({ event: expect.anything(), source: "mouse" });
    wrapper.unmount();
  });

  it("keeps the schema's own callback name working", () => {
    const onPress = vi.fn();
    const wrapper = mount(Button, { props: { label: "Go", onPress: onPress as never } });
    control(wrapper, "button").click();
    expect(onPress).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it("applies a changed prop without recreating the element", async () => {
    const wrapper = mount(Button, { props: { label: "Go" } });
    const element = control(wrapper, "button");
    await wrapper.setProps({ disabled: true });
    expect(control(wrapper, "button")).toBe(element);
    expect(element.hasAttribute("disabled")).toBe(true);
    wrapper.unmount();
  });

  it("removes the listeners when Vue unmounts", () => {
    const onPress = vi.fn();
    const wrapper = mount(Button, { props: { label: "Go", onClick: onPress } });
    const element = control(wrapper, "button");
    element.click();
    expect(onPress).toHaveBeenCalledTimes(1);
    wrapper.unmount();
    // The element is detached now; a kit component's dispose is what removes its
    // listeners, so a click on the dead element must not report anything.
    expect(element.isConnected).toBe(false);
    element.click();
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("Input", () => {
  it("follows the host when a controlled value is written back", async () => {
    const wrapper = mount(Input, { props: { value: "a" } });
    const element = control(wrapper, "input") as HTMLInputElement;
    expect(element.value).toBe("a");
    await wrapper.setProps({ value: "from the host" });
    expect(element.value).toBe("from the host");
    wrapper.unmount();
  });

  it("reports typed input through the onChange alias", async () => {
    const onValueChange = vi.fn();
    const wrapper = mount(Input, { props: { onChange: onValueChange } });
    const element = control(wrapper, "input") as HTMLInputElement;
    element.value = "typed";
    element.dispatchEvent(new Event("input", { bubbles: true }));
    await wrapper.vm.$nextTick();
    expect(onValueChange).toHaveBeenCalledWith("typed");
    wrapper.unmount();
  });
});

describe("content slot", () => {
  it("teleports a slot's nodes into the component's content slot", () => {
    const wrapper = mount(Button, {
      props: { label: "Download" },
      slots: { default: () => h(Icon, { name: "check", label: "check" }) },
    });
    const button = control(wrapper, "button");
    const slot = button.querySelector('[data-slot="content"]');
    expect(slot).not.toBeNull();
    // A real kit component, not a copied description: Vue rendered the Icon and
    // the Teleport put Vue's node inside the button's own slot element.
    expect(slot?.querySelector("svg")).not.toBeNull();
    expect(button.textContent).toBe("Download");
    wrapper.unmount();
  });

  it("still accepts description children on the same component", () => {
    const wrapper = mount(Button, {
      props: { children: [{ tag: "b", children: ["bold"] }] },
    });
    expect(control(wrapper, "button").querySelector("b")?.textContent).toBe("bold");
    wrapper.unmount();
  });
});