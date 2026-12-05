// What <bevelo-color-picker> offers beyond the primitive's options: the
// composed parts from light-DOM children and the extended `api`.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UiColorPickerElement } from "../src/elements/color-picker";
import type { ColorPickerApi } from "../src/elements/color-picker";

afterEach(() => {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
});

describe("<bevelo-color-picker> capabilities", () => {
  it("capability(color-picker.parts) lays out host-placed parts inline and commits through them", () => {
    const element = new UiColorPickerElement();
    element.setAttribute("parts", "");
    element.setAttribute("default-value", "#ff0000");
    element.setAttribute("label", "Accent");
    (element as unknown as { presets: readonly string[] }).presets = ["#0000ff"];
    element.innerHTML = `
      <div data-color-picker-part="area" class="pad"><span data-color-picker-part="area-thumb"></span></div>
      <div data-color-picker-part="slider" data-channel="alpha"><span data-color-picker-part="alpha-thumb"></span></div>
      <p class="note">Presets</p>
      <div data-color-picker-part="swatches"><button data-color-picker-part="swatch-item" data-value="#0000ff"></button></div>
      <input data-color-picker-part="channel-input" data-channel="green">`;
    const changes: string[] = [];
    element.addEventListener("bevelo-change", (event) => {
      changes.push((event as CustomEvent<readonly [string, unknown]>).detail[0]);
    });
    document.body.append(element);
    flush();

    const root = element.querySelector('[data-slot="color-picker"]') as HTMLElement;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-label")).toBe("Accent");
    expect(element.querySelector("[data-trigger]")).toBeNull();
    expect(element.querySelector('[data-part="area"]')?.classList.contains("pad")).toBe(true);
    expect(element.querySelector('[data-part="area"]')?.getAttribute("tabindex")).toBe("0");
    expect(element.querySelector('[data-part="area"] [data-part="area-thumb"]')).not.toBeNull();
    expect(
      element.querySelector('[data-part="alpha-slider"] [data-part="alpha-slider-thumb"]'),
    ).not.toBeNull();
    expect(root.querySelector("p.note")?.textContent).toBe("Presets");

    (element.querySelector('[data-part="swatch-item"]') as HTMLElement).click();
    flush();
    expect(changes.at(-1)).toBe("#0000ff");

    const green = element.querySelector('[data-part="channel-input"]') as HTMLInputElement;
    green.value = "255";
    green.dispatchEvent(new Event("input", { bubbles: true }));
    flush();
    expect(changes.at(-1)).toBe("#00ffff");
    expect(root.getAttribute("data-color")).toBe("#00ffff");
  });

  it("capability(color-picker.controller) opens, sets a colour by text and focuses through the api", () => {
    const element = new UiColorPickerElement();
    element.setAttribute("label", "Accent");
    const changes: string[] = [];
    element.addEventListener("bevelo-change", (event) => {
      changes.push((event as CustomEvent<readonly [string, unknown]>).detail[0]);
    });
    document.body.append(element);
    flush();
    const api = (element as unknown as { api: ColorPickerApi }).api;
    const trigger = element.querySelector("[data-trigger]") as HTMLElement;

    api.open();
    flush();
    expect(api.isOpen()).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    api.close();
    flush();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    api.setValue("rgb(0, 128, 255)");
    flush();
    expect(changes).toEqual(["#0080ff"]);
    expect(api.value()).toBe("#0080ff");
    api.setValue("not a colour");
    expect(api.value()).toBe("#0080ff");
    expect(changes).toHaveLength(1);

    api.focus();
    expect(document.activeElement).toBe(trigger);
  });
});
