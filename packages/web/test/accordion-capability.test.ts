// What <bevelo-accordion> offers beyond the primitive's options: the
// controller methods on its `api` and per-row slotted content.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";

const items = [
  { value: "a", label: "A", content: ["Body A"] },
  { value: "b", label: "B" },
];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("web accordion capabilities", () => {
  it("capability(accordion.controller) opens, closes and opens every item through the element's api", () => {
    const element = document.createElement("bevelo-accordion");
    element.items = items;
    element.type = "multiple";
    const reports: string[][] = [];
    element.addEventListener("bevelo-change", (event) => reports.push((event as unknown as CustomEvent<string[]>).detail));
    document.body.append(element);
    flush();
    const expanded = () =>
      [...element.querySelectorAll('[data-part="trigger"]')].map((el) => el.getAttribute("aria-expanded"));
    element.api.open("a");
    flush();
    expect(expanded()).toEqual(["true", "false"]);
    element.api.openAll();
    flush();
    expect(expanded()).toEqual(["true", "true"]);
    element.api.close("a");
    element.api.closeAll();
    flush();
    expect(expanded()).toEqual(["false", "false"]);
    expect(reports).toEqual([["a"], ["a", "b"], ["b"], []]);
  });

  it("capability(accordion.parts) places slot=trigger-<value> and slot=panel-<value> children in that row", () => {
    const element = document.createElement("bevelo-accordion");
    element.items = items;
    const label = document.createElement("em");
    label.slot = "trigger-a";
    label.textContent = "Rich A";
    const body = document.createElement("p");
    body.slot = "panel-a";
    body.textContent = "Composed body";
    element.append(label, body);
    document.body.append(element);
    flush();
    const trigger = element.querySelector<HTMLElement>('[data-part="trigger"]')!;
    expect(trigger.querySelector("em")).toBe(label);
    trigger.click();
    flush();
    const panel = element.querySelector<HTMLElement>('[data-part="panel"]')!;
    expect(panel.querySelector("p")).toBe(body);
    expect(panel.getAttribute("aria-labelledby")).toBe(trigger.id);
  });
});
