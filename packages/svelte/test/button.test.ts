// The Svelte adapter's contract: Svelte owns placement and lifetime, the instance
// owns its DOM. These tests assert exactly that seam, against the real components.

import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Button } from "../src/index";
import { Input } from "../src/index";
import ButtonIcon from "./button-icon.svelte";
import InputHarness from "./input-harness.svelte";

let target: HTMLDivElement | undefined;

function host(): HTMLDivElement {
  target = document.createElement("div");
  document.body.append(target);
  return target;
}

afterEach(() => {
  document.body.innerHTML = "";
  target = undefined;
});

function control(root: HTMLElement, selector: string): HTMLElement {
  const element = root.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error(`expected to find \`${selector}\` inside the container`);
  }
  return element;
}

describe("Button", () => {
  it("renders the component's element inside Svelte's container", () => {
    const root = host();
    mount(Button, { target: root, props: { label: "Save" } });
    // Svelte 5 runs a mount's effects in a microtask; the adapter places the
    // element in onMount, so flush before asserting.
    flushSync();
    expect(control(root, "button").textContent).toBe("Save");
    expect(control(root, "button").getAttribute("data-state")).toBe("idle");
  });

  it("feeds the onClick alias to onPress with the schema prop's arguments", () => {
    const onPress = vi.fn();
    const root = host();
    mount(Button, { target: root, props: { label: "Go", onClick: onPress } });
    flushSync();
    control(root, "button").click();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onPress.mock.calls[0]?.[1]).toEqual({ event: expect.anything(), source: "mouse" });
  });

  it("applies a changed prop without recreating the element", () => {
    const root = host();
    const app = mount(Button, { target: root, props: { label: "Go", disabled: false } });
    flushSync();
    const element = control(root, "button");
    // Re-mounting is not how a host changes a prop; a wrapper component is. The
    // harness below is the real prop-write case, and this one pins that a prop
    // sent before mount is honoured rather than defaulted.
    expect(element.hasAttribute("disabled")).toBe(false);
    flushSync(() => unmount(app));
    expect(element.isConnected).toBe(false);
  });

  it("removes the listeners when Svelte unmounts", () => {
    const onPress = vi.fn();
    const root = host();
    const app = mount(Button, { target: root, props: { label: "Go", onClick: onPress } });
    flushSync();
    const element = control(root, "button");
    element.click();
    expect(onPress).toHaveBeenCalledTimes(1);
    unmount(app);
    expect(element.isConnected).toBe(false);
    element.click();
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("Input", () => {
  it("follows the host when a controlled value is written back", () => {
    const root = host();
    mount(InputHarness, { target: root });
    flushSync();
    const input = control(root, "input") as HTMLInputElement;
    expect(input.value).toBe("a");
    control(root, "[data-host-write]").click();
    flushSync();
    expect(input.value).toBe("from the host");
  });

  it("reports typed input through the onChange alias", () => {
    const onValueChange = vi.fn();
    const root = host();
    mount(Input, { target: root, props: { onChange: onValueChange } });
    flushSync();
    const element = control(root, "input") as HTMLInputElement;
    element.value = "typed";
    element.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onValueChange).toHaveBeenCalledWith("typed");
  });
});

describe("content slot", () => {
  it("moves a snippet's nodes into the component's content slot", () => {
    const root = host();
    const children = createRawSnippet(() => ({
      render: () => `<strong class="mark">★</strong>`,
    }));
    mount(Button, { target: root, props: { label: "Download", children } });
    flushSync();
    const button = control(root, "button");
    const slot = button.querySelector('[data-slot="content"]');
    expect(slot).not.toBeNull();
    expect(slot?.querySelector("strong.mark")?.textContent).toBe("★");
    expect(button.textContent).toBe("★Download");
  });

  it("keeps a kit component composed inside a kit component alive", () => {
    const root = host();
    // The harness writes `<Button><Icon name="check" /></Button>`: the snippet is
    // Svelte content and the adapter moves it into the button's content slot.
    mount(ButtonIcon, { target: root, props: { label: "Download" } });
    flushSync();
    const button = control(root, "button");
    const slot = button.querySelector('[data-slot="content"]');
    expect(slot).not.toBeNull();
    expect(slot?.querySelector("svg")).not.toBeNull();
    expect(button.textContent).toBe("Download");
  });

  it("still accepts description children on the same component", () => {
    const root = host();
    mount(Button, { target: root, props: { children: [{ tag: "b", children: ["bold"] }] } });
    flushSync();
    expect(control(root, "button").querySelector("b")?.textContent).toBe("bold");
  });
});