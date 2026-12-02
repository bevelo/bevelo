// What <bevelo-collapsible> offers beyond the primitive's options: the
// controller methods on its `api`.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("web collapsible capabilities", () => {
  it("capability(collapsible.controller) opens, closes and toggles through the element's api", () => {
    const element = document.createElement("bevelo-collapsible");
    element.label = "Details";
    element.append("Body");
    document.body.append(element);
    flush();
    const trigger = () => element.querySelector<HTMLElement>('[data-part="trigger"]')!;
    element.api.open();
    flush();
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    element.api.toggle();
    flush();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    element.api.setOpen(true);
    flush();
    expect(element.querySelector('[data-part="panel"]')?.textContent).toBe("Body");
    element.api.close();
    flush();
    expect(element.querySelector('[data-part="panel"]')).toBeNull();
  });

  it("capability(collapsible.parts) places slot=trigger children in the trigger and the rest in the panel", () => {
    const element = document.createElement("bevelo-collapsible");
    const mark = document.createElement("strong");
    mark.slot = "trigger";
    mark.textContent = "Rich trigger";
    const body = document.createElement("p");
    body.textContent = "Rich body";
    element.append(mark, body);
    document.body.append(element);
    flush();
    const trigger = element.querySelector<HTMLElement>('[data-part="trigger"]')!;
    expect(trigger.querySelector("strong")).toBe(mark);
    trigger.click();
    flush();
    const panel = element.querySelector<HTMLElement>('[data-part="panel"]')!;
    expect(panel.querySelector("p")).toBe(body);
    expect(trigger.getAttribute("aria-controls")).toBe(panel.id);
  });
});
