import { flush } from "@ui-kit/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { UiButtonElement } from "../src/elements/button";

describe("strict ui-button", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("renders the button with the label and reports a click", async () => {
    const el = new UiButtonElement();
    el.setAttribute("label", "Save");
    const clicks = vi.fn();
    el.addEventListener("ui-click", clicks);
    document.body.append(el);
    flush();
    const button = el.querySelector("button");
    expect(button).not.toBeNull();
    expect(button?.textContent).toContain("Save");
    button?.click();
    flush();
    expect(clicks).toHaveBeenCalled();
  });

  it("adopts light-DOM children into the content slot", async () => {
    const host = document.createElement("ui-button") as InstanceType<typeof UiButtonElement>;
    const child = document.createElement("b");
    child.textContent = "icon";
    host.append(child);
    document.body.append(host);
    flush();
    const slot = host.querySelector('[data-slot="content"]');
    expect(slot?.contains(child)).toBe(true);
  });

  it("reflects disabled as a boolean attribute through to the button", async () => {
    const el = new UiButtonElement();
    el.setAttribute("disabled", "");
    el.setAttribute("label", "X");
    document.body.append(el);
    flush();
    expect(el.querySelector("button")?.hasAttribute("disabled")).toBe(true);
  });

  it("server render produces the same structure", () => {
    const markup = UiButtonElement.render({ label: "Save", disabled: true });
    expect(markup.startsWith("<ui-button")).toBe(true);
    expect(markup).toContain("<button");
    expect(markup).toContain("Save");
  });
});
