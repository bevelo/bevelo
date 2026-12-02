// What <bevelo-resizable> offers beyond the primitive's options: the layout
// controller on its `api`, the layout events, and light-DOM panel content.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";

const panels = [
  { id: "nav", defaultSize: 30 },
  { id: "main", defaultSize: 70 },
];

afterEach(() => {
  document.body.innerHTML = "";
});

function place(): HTMLElementTagNameMap["bevelo-resizable"] {
  const element = document.createElement("bevelo-resizable");
  element.panels = panels;
  element.label = "Layout";
  const nav = document.createElement("nav");
  nav.textContent = "Navigation";
  const main = document.createElement("main");
  main.textContent = "Main";
  element.append(nav, main);
  document.body.append(element);
  flush();
  return element;
}

const press = (element: Element, key: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  flush();
};

describe("web resizable capabilities", () => {
  it("capability(resizable.controller) resizes by id, collapses and expands through the element's api", () => {
    const element = place();
    expect(element.api.getLayout()).toEqual([30, 70]);
    element.api.resize("nav", 40);
    expect(element.api.sizes()).toEqual([40, 60]);
    element.api.collapse("nav");
    expect(element.api.isCollapsed("nav")).toBe(true);
    element.api.expand("nav");
    flush();
    expect(element.api.sizes()).toEqual([30, 70]);
    expect(element.querySelector('[role="separator"]')?.getAttribute("aria-valuenow")).toBe("30");
  });

  it("capability(resizable.layout) dispatches bevelo-layout-change and bevelo-layout-commit with the layout and a reason", () => {
    const element = place();
    const changes: unknown[] = [];
    const commits: unknown[] = [];
    const resizes: number[][] = [];
    element.addEventListener("bevelo-layout-change", (event) => changes.push((event as CustomEvent).detail));
    element.addEventListener("bevelo-layout-commit", (event) => commits.push((event as CustomEvent).detail));
    element.addEventListener("bevelo-resize", (event) => resizes.push((event as CustomEvent<number[]>).detail));
    press(element.querySelector('[role="separator"]')!, "ArrowRight");
    expect(resizes).toHaveLength(1);
    const layout = resizes[0]!;
    expect(layout[0]).toBeGreaterThan(30);
    expect(changes).toEqual([[layout, { reason: "drag" }]]);
    expect(commits).toEqual([[layout, { reason: "drag" }]]);
  });

  it("capability(resizable.parts) places each light-DOM child in its panel beside a working separator", () => {
    const element = place();
    const panelsShown = [...element.querySelectorAll('[data-part="panel"]')];
    expect(panelsShown[0]!.querySelector("nav")?.textContent).toBe("Navigation");
    expect(panelsShown[1]!.querySelector("main")?.textContent).toBe("Main");
    const separator = element.querySelector<HTMLElement>('[role="separator"]')!;
    press(separator, "ArrowRight");
    expect(Number(separator.getAttribute("aria-valuenow"))).toBeGreaterThan(30);
  });
});
