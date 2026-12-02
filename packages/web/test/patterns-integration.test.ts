// The APG prescriptions against real strict elements: the standard library has
// to fit the kit's own components, not only fabricated widgets.

import { flush } from "@bevelo/core";
import { checkPattern, tabsSteps } from "@bevelo/testing";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UiTabsElement } from "../src/elements/tabs";

afterEach(() => {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
});

describe("APG presets on real elements", () => {
  it("bevelo-tabs satisfies the horizontal roving contract", () => {
    const element = new UiTabsElement();
    document.body.append(element);
    (element as unknown as { items: unknown }).items = [
      { value: "one", label: "One", content: "First" },
      { value: "two", label: "Two", content: "Second" },
      { value: "three", label: "Three", content: "Third" },
    ];
    flush();
    const first = element.querySelector('[role="tab"]') as HTMLElement | null;
    expect(first).not.toBeNull();
    first?.focus();
    checkPattern(element, tabsSteps({ items: ["One", "Two", "Three"] }, { automatic: true, wraps: true }));
  });
});
