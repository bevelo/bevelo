// The Web Components strict proof: the custom element owns DOM and effects;
// the primitive receives measurement facts and answers with the window.

import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/virtual-list-strict";

afterEach(() => {
  document.body.innerHTML = "";
});

const frame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 25);
  });

function stub(element: Element, name: string, value: number): void {
  Object.defineProperty(element, name, { value, configurable: true, writable: true });
}

function rowsIn(root: Element): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("[data-index]")];
}

describe("StrictVirtualListElement", () => {
  it("renders and re-windows a strict virtual list in a custom element", async () => {
    const element = document.createElement("ui-strict-virtual-list");
    element.setAttribute("count", "100");
    element.setAttribute("item-size", "20");
    element.setAttribute("height", "200");
    element.setAttribute("label", "Rows");
    document.body.append(element);

    expect(element.getAttribute("role")).toBe("list");
    expect(element.getAttribute("aria-label")).toBe("Rows");
    expect(rowsIn(element).map((row) => row.getAttribute("data-index"))).toEqual([
      "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12",
    ]);
    const fifth = element.querySelector('[data-index="5"]');

    stub(element, "clientHeight", 200);
    stub(element, "scrollTop", 100);
    element.dispatchEvent(new Event("scroll"));
    await frame();

    expect(element.getAttribute("data-visible")).toBe("2-18");
    expect(element.querySelector('[data-index="5"]')).toBe(fifth);
    expect(rowsIn(element).at(-1)?.nextElementSibling?.getAttribute("data-part")).toBe("spacer");
  });

  it("maps attribute changes to primitive options", () => {
    const element = document.createElement("ui-strict-virtual-list");
    element.setAttribute("count", "20");
    element.setAttribute("item-size", "20");
    element.setAttribute("height", "100");
    document.body.append(element);
    expect(element.querySelector("[data-part=spacer]")?.getAttribute("style")).toContain("400px");
    element.setAttribute("count", "50");
    expect(element.querySelector("[data-part=spacer]")?.getAttribute("style")).toContain("1000px");
  });


  it("removes owned attributes when an option returns to its empty value", () => {
    const element = document.createElement("ui-strict-virtual-list") as HTMLElement & {
      api: { readonly scrollTop: number };
    };
    element.setAttribute("count", "10");
    element.setAttribute("label", "Rows");
    document.body.append(element);
    expect(element.getAttribute("aria-label")).toBe("Rows");
    expect(element.api).toBeDefined();

    element.removeAttribute("label");
    expect(element.hasAttribute("aria-label")).toBe(false);
  });

  it("reflects numeric properties, ignores invalid fallback text, and survives reconnect", async () => {
    const element = document.createElement("ui-strict-virtual-list") as HTMLElement & {
      count: number;
      itemSize: number;
      overscan: number;
      height: number;
      label: string;
      scrollToIndex(index: number, align?: "start" | "center" | "end"): void;
    };
    element.count = 40;
    element.itemSize = 10;
    element.overscan = 1;
    element.height = 100;
    element.label = "Properties";
    document.body.append(element);

    expect(element.getAttribute("count")).toBe("40");
    expect(element.count).toBe(40);
    expect(element.itemSize).toBe(10);
    expect(element.overscan).toBe(1);
    expect(element.height).toBe(100);
    expect(element.getAttribute("aria-label")).toBe("Properties");
    element.setAttribute("count", "not a number");
    expect(element.count).toBe(0);
    element.count = Number.NaN;
    expect(element.hasAttribute("count")).toBe(false);
    element.count = 40;
    element.scrollToIndex(4, "center");
    element.remove();
    document.body.append(element);
    await frame();
    expect(element.querySelector("[data-index]")).not.toBeNull();
  });
});
