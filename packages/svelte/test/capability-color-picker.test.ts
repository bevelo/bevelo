// What the Svelte colour picker offers beyond the primitive's options: the
// composed parts and the exported api.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import ColorPicker from "../src/color-picker.svelte";
import type { ColorPickerApi } from "../src/index";
import Composed from "./capability-color-picker-harness.svelte";

const apps: Array<Record<string, unknown>> = [];

function mountSvelte(Component: unknown, props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Component as never, { target, props }) as never);
  flushSync();
  return target;
}

afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  document.body.innerHTML = "";
});

describe("Svelte ColorPicker capabilities", () => {
  it("capability(color-picker.parts) renders host-placed parts inline and commits through them", () => {
    const onChange = vi.fn();
    const view = mountSvelte(Composed, { onChange });
    const root = view.querySelector('[data-slot="color-picker"]') as HTMLElement;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-label")).toBe("Accent");
    expect(view.querySelector("[data-trigger]")).toBeNull();
    expect(view.querySelector('[data-part="area"]')?.classList.contains("pad")).toBe(true);
    expect(view.querySelector('[data-part="area"] [data-part="area-thumb"]')).not.toBeNull();
    expect(
      view.querySelector('[data-part="alpha-slider"] [data-part="alpha-slider-thumb"]'),
    ).not.toBeNull();

    (view.querySelector('[data-part="swatch-item"]') as HTMLElement).click();
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith("#0000ff", expect.objectContaining({ reason: "item-press" }));

    const green = view.querySelector('[data-part="channel-input"]') as HTMLInputElement;
    green.value = "255";
    green.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith("#00ffff", expect.objectContaining({ reason: "channel-input" }));
    expect(root.getAttribute("data-color")).toBe("#00ffff");
  });

  it("capability(color-picker.controller) opens, sets a colour by text and focuses through api()", () => {
    const onChange = vi.fn();
    mountSvelte(ColorPicker, { label: "Accent", onChange });
    const api = (apps[0] as unknown as { api(): ColorPickerApi }).api();
    const trigger = document.querySelector("[data-trigger]") as HTMLElement;

    api.open();
    flushSync();
    expect(api.isOpen()).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    api.close();
    flushSync();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    api.setValue("rgb(0, 128, 255)");
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith("#0080ff", expect.objectContaining({ reason: "imperative" }));
    expect(api.value()).toBe("#0080ff");
    api.setValue("not a colour");
    expect(api.value()).toBe("#0080ff");
    expect(onChange).toHaveBeenCalledTimes(1);

    api.focus();
    expect(document.activeElement).toBe(trigger);
  });
});
