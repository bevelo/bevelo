// What the Solid segmented control offers beyond the primitive's options: the
// controller, the measured indicator and the composition parts.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { PrimitiveSegmentedControlItem } from "@bevelo/core";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  createSegmentedControlController,
} from "../src/segmented-control";
import { SegmentedControlControlItemPart, SegmentedControlRootPart } from "../src/segmented-control-parts";

const items: PrimitiveSegmentedControlItem[] = [
  { value: "list", label: "List" },
  { value: "grid", label: "Grid" },
];

let dispose: (() => void) | undefined;

function view(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

/** jsdom lays nothing out: give each segment the box a browser would. */
function layOut(root: ParentNode): void {
  [...root.querySelectorAll<HTMLElement>('[data-part="control-item"]')].forEach((segment, index) => {
    Object.defineProperty(segment, "offsetLeft", { configurable: true, value: index * 50 });
    Object.defineProperty(segment, "offsetWidth", { configurable: true, value: 48 });
  });
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

describe("solid segmented control capabilities", () => {
  it("capability(segmented-control.controller) selects through the controller, setValue included", () => {
    const reports: string[] = [];
    const controller = createSegmentedControlController();
    const host = view(() => (
      <SegmentedControl items={items} label="View" controller={controller} onChange={(next) => reports.push(next)} />
    ));
    controller.setValue("grid");
    expect(controller.value()).toBe("grid");
    controller.select("list");
    expect(host.querySelector('[aria-checked="true"]')?.textContent).toBe("List");
    expect(reports).toEqual(["grid", "list"]);
  });

  it("capability(segmented-control.indicator) measures the checked segment and the direction it moved", async () => {
    const host = view(() => <SegmentedControl items={items} label="View" defaultValue="list" indicator />);
    await Promise.resolve();
    layOut(host);
    const indicator = host.querySelector<HTMLElement>('[data-part="indicator"]')!;
    expect(indicator.getAttribute("aria-hidden")).toBe("true");
    host.querySelectorAll<HTMLElement>('[data-part="control-item"]')[1]!.click();
    await Promise.resolve();
    expect(indicator.style.getPropertyValue("--segmented-control-indicator-left")).toBe("50px");
    expect(indicator.getAttribute("data-activation-direction")).toBe("right");
  });

  it("capability(segmented-control.parts) composes host-placed segments and an indicator", async () => {
    const reports: string[] = [];
    const host = view(() => (
      <SegmentedControlRootPart items={items} label="View" onChange={(next: string) => reports.push(next)}>
        <SegmentedControlControlItemPart index={0}>
          <i>L</i>
        </SegmentedControlControlItemPart>
        <SegmentedControlControlItemPart index={1}>
          <i>G</i>
        </SegmentedControlControlItemPart>
        <SegmentedControlIndicator />
      </SegmentedControlRootPart>
    ));
    await Promise.resolve();
    layOut(host);
    const segments = [...host.querySelectorAll<HTMLElement>('[data-part="control-item"]')];
    segments[1]!.click();
    await Promise.resolve();
    expect(segments[1]!.getAttribute("aria-checked")).toBe("true");
    expect(reports).toEqual(["grid"]);
    const indicator = host.querySelector<HTMLElement>('[data-part="indicator"]')!;
    expect(indicator.style.getPropertyValue("--segmented-control-indicator-left")).toBe("50px");
  });
});
