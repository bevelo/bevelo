// What <bevelo-tabs> offers beyond the primitive's options: the element's
// `api` as the controller and per-tab slotted content.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";

const items = [
  { value: "one", label: "One" },
  { value: "two", label: "Two" },
];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("web tabs capabilities", () => {
  it("capability(tabs.controller) selects a tab through the element's api and reports it", () => {
    const element = document.createElement("bevelo-tabs");
    element.items = items;
    const reports: string[] = [];
    element.addEventListener("bevelo-change", (event) => reports.push((event as unknown as CustomEvent<string>).detail));
    document.body.append(element);
    flush();
    element.api.select("two");
    flush();
    expect(element.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Two");
    expect(element.api.selectedValue()).toBe("two");
    expect(reports).toEqual(["two"]);
  });

  it("capability(tabs.parts) places slot=tab-<value> and slot=panel-<value> children in that tab and panel", () => {
    const element = document.createElement("bevelo-tabs");
    element.items = items;
    const label = document.createElement("strong");
    label.slot = "tab-one";
    label.textContent = "First";
    const body = document.createElement("p");
    body.slot = "panel-two";
    body.textContent = "Panel two";
    element.append(label, body);
    document.body.append(element);
    flush();
    const tabs = [...element.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs[0]!.querySelector("strong")).toBe(label);
    tabs[1]!.click();
    flush();
    const panel = element.querySelector<HTMLElement>(`#${tabs[1]!.getAttribute("aria-controls")}`);
    expect(panel?.querySelector("p")).toBe(body);
    expect(panel?.hidden).toBe(false);
  });
});
