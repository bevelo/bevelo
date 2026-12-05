// What <bevelo-segmented-control> offers beyond the primitive's options: the
// controller's `setValue` on its `api`, the measured indicator and per-segment
// slotted content.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";

const items = [
  { value: "list", label: "List" },
  { value: "grid", label: "Grid" },
];

afterEach(() => {
  document.body.innerHTML = "";
});

/** jsdom lays nothing out: give each segment the box a browser would. */
function layOut(root: ParentNode): void {
  [...root.querySelectorAll<HTMLElement>('[data-part="control-item"]')].forEach((segment, index) => {
    Object.defineProperty(segment, "offsetLeft", { configurable: true, value: index * 50 });
    Object.defineProperty(segment, "offsetWidth", { configurable: true, value: 48 });
  });
}

function place(configure: (element: HTMLElementTagNameMap["bevelo-segmented-control"]) => void) {
  const element = document.createElement("bevelo-segmented-control");
  element.items = items;
  element.label = "View";
  configure(element);
  document.body.append(element);
  flush();
  return element;
}

describe("web segmented control capabilities", () => {
  it("capability(segmented-control.controller) selects through the element's api, setValue included", () => {
    const reports: unknown[] = [];
    const element = place((el) =>
      el.addEventListener("bevelo-change", (event) =>
        reports.push((event as CustomEvent<unknown>).detail),
      ),
    );
    element.api.setValue("grid");
    flush();
    expect(element.api.value()).toBe("grid");
    element.api.select("list");
    flush();
    expect(element.querySelector('[aria-checked="true"]')?.textContent).toBe("List");
    // The report carries the value and the reason it changed.
    expect(reports).toEqual([
      ["grid", "imperative"],
      ["list", "imperative"],
    ]);
  });

  it("capability(segmented-control.indicator) measures the checked segment and the direction it moved", async () => {
    const element = place((el) => {
      el.setAttribute("indicator", "");
      el.defaultValue = "list";
    });
    layOut(element);
    const indicator = element.querySelector<HTMLElement>('[data-part="indicator"]')!;
    expect(indicator.getAttribute("aria-hidden")).toBe("true");
    element.querySelectorAll<HTMLElement>('[data-part="control-item"]')[1]!.click();
    flush();
    await Promise.resolve();
    expect(indicator.style.getPropertyValue("--segmented-control-indicator-left")).toBe("50px");
    expect(indicator.getAttribute("data-activation-direction")).toBe("right");
  });

  it("capability(segmented-control.parts) places slot=item-<value> children in that segment", () => {
    const mark = document.createElement("i");
    mark.slot = "item-grid";
    mark.textContent = "G";
    const element = place((el) => el.append(mark));
    const segments = [...element.querySelectorAll<HTMLElement>('[data-part="control-item"]')];
    expect(segments[1]!.querySelector("i")).toBe(mark);
    segments[1]!.click();
    flush();
    expect(segments[1]!.getAttribute("aria-checked")).toBe("true");
  });
});
