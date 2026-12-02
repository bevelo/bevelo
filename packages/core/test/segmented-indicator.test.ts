// The segmented indicator binding: the direction is a pure answer from two
// boxes, and the binding writes the checked segment's box onto the indicator
// and follows `aria-checked` as it moves.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { bindSegmentedIndicator, segmentedIndicatorDirection } from "../src/bindings/segmented-indicator";

afterEach(() => {
  document.body.innerHTML = "";
});

const box = (left: number, top = 0) => ({ left, top, width: 40, height: 20 });

describe("segmentedIndicatorDirection", () => {
  it.each([
    [null, box(10), "horizontal", "none"],
    [box(10), box(50), "horizontal", "right"],
    [box(50), box(10), "horizontal", "left"],
    [box(10), box(10), "horizontal", "none"],
    [box(0, 0), box(0, 30), "vertical", "down"],
    [box(0, 30), box(0, 0), "vertical", "up"],
    [box(0, 0), box(40, 0), "vertical", "none"],
  ] as const)("%o -> %o along %s is %s", (previous, next, orientation, expected) => {
    expect(segmentedIndicatorDirection(previous, next, orientation)).toBe(expected);
  });
});

function segment(left: number, checked: boolean): HTMLButtonElement {
  const button = document.createElement("button");
  button.setAttribute("data-part", "control-item");
  button.setAttribute("aria-checked", String(checked));
  Object.defineProperty(button, "offsetLeft", { value: left });
  Object.defineProperty(button, "offsetTop", { value: 2 });
  Object.defineProperty(button, "offsetWidth", { value: 40 });
  Object.defineProperty(button, "offsetHeight", { value: 20 });
  return button;
}

describe("bindSegmentedIndicator", () => {
  it("writes the checked segment's box and the direction it moved", async () => {
    const group = document.createElement("div");
    group.setAttribute("data-slot", "segmented-control");
    group.setAttribute("data-orientation", "horizontal");
    const first = segment(0, true);
    const second = segment(48, false);
    const indicator = document.createElement("span");
    group.append(first, second, indicator);
    document.body.append(group);

    const stop = bindSegmentedIndicator(indicator);
    expect(indicator.style.getPropertyValue("--segmented-control-indicator-left")).toBe("0px");
    expect(indicator.style.getPropertyValue("--segmented-control-indicator-width")).toBe("40px");
    expect(indicator.getAttribute("data-activation-direction")).toBe("none");
    expect(indicator.getAttribute("data-orientation")).toBe("horizontal");

    first.setAttribute("aria-checked", "false");
    second.setAttribute("aria-checked", "true");
    await Promise.resolve();
    expect(indicator.style.getPropertyValue("--segmented-control-indicator-left")).toBe("48px");
    expect(indicator.getAttribute("data-activation-direction")).toBe("right");

    stop();
    second.setAttribute("aria-checked", "false");
    first.setAttribute("aria-checked", "true");
    await Promise.resolve();
    expect(indicator.style.getPropertyValue("--segmented-control-indicator-left")).toBe("48px");
  });

  it("waits for the group when it receives the indicator before insertion", async () => {
    const indicator = document.createElement("span");
    const stop = bindSegmentedIndicator(indicator);
    const group = document.createElement("div");
    group.setAttribute("data-slot", "segmented-control");
    group.append(segment(24, true), indicator);
    document.body.append(group);
    await Promise.resolve();
    expect(indicator.style.getPropertyValue("--segmented-control-indicator-left")).toBe("24px");
    stop();
  });

  it("collapses to an empty box when nothing is checked", () => {
    const group = document.createElement("div");
    group.setAttribute("data-slot", "segmented-control");
    const indicator = document.createElement("span");
    group.append(segment(0, false), indicator);
    document.body.append(group);
    const stop = bindSegmentedIndicator(indicator);
    expect(indicator.style.getPropertyValue("--segmented-control-indicator-width")).toBe("0px");
    expect(indicator.getAttribute("data-activation-direction")).toBe("none");
    stop();
  });
});
