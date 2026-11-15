// checkDirection, applied to the components that promise right-to-left support.
//
// The contract is the platform's, not a component's: in RTL, ArrowLeft moves
// forward. A component that hard-codes the physical arrow passes every
// left-to-right test and fails here — which is the whole point.

import { radio, segmentedControl, slider, tabs, toggleGroup } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { checkDirection } from "../src/direction";

afterEach(() => {
  document.documentElement.removeAttribute("dir");
  document.body.innerHTML = "";
});

const tabItems = [
  { value: "one", label: "One" },
  { value: "two", label: "Two" },
  { value: "three", label: "Three" },
];

describe("checkDirection", () => {
  it("passes a horizontal tablist", () => {
    const report = checkDirection(tabs, { id: "dir-tabs", items: tabItems });
    // The check walks to the middle first, then presses once: from "Two", right in
    // LTR is "Three", and the same physical key in RTL goes back to "One".
    expect(report.forward.ltr).toBe("three");
    expect(report.forward.rtl).toBe("one");
    // ArrowLeft in RTL does what ArrowRight does in LTR.
    expect(report.mirrored.rtl).toBe("three");
  });

  it("passes a horizontal radio group", () => {
    const report = checkDirection(radio, {
      label: "Plan",
      // A radio group is vertical by default (the APG default for radios), so the
      // horizontal contract only applies when the host asks for it.
      orientation: "horizontal",
      defaultValue: "one",
      items: tabItems.map((item) => ({ value: item.value, label: item.label })),
    });
    expect(report.forward.ltr).toBe("three");
    expect(report.mirrored.rtl).toBe("three");
  });

  it("passes a segmented control", () => {
    checkDirection(segmentedControl, {
      label: "View",
      defaultValue: "one",
      items: tabItems,
    });
  });

  it("passes a toggle group", () => {
    checkDirection(toggleGroup, {
      label: "Format",
      items: tabItems,
    });
  });

  it("passes a slider, reading its value instead of its focus", () => {
    // A slider's arrow changes `aria-valuenow`; focus never leaves the thumb, so
    // the reader has to be the value.
    const report = checkDirection(
      slider,
      { label: "Volume", defaultValue: 50, min: 0, max: 100, step: 10 },
      { read: (mounted) => mounted.root.getAttribute("aria-valuenow") ?? "" },
    );
    expect(Number(report.forward.ltr)).toBe(60);
    expect(Number(report.forward.rtl)).toBe(40);
    expect(Number(report.mirrored.rtl)).toBe(60);
  });

  it("fails a component that ignores dir, and says which keys disagreed", () => {
    // A deliberately direction-blind group: the same handler for both arrows.
    const blind = ((props = {}) => {
      const root = document.createElement("div");
      root.setAttribute("role", "toolbar");
      const items = (props as { items?: string[] }).items ?? ["a", "b", "c"];
      let index = 0;
      const render = (): void => {
        root.replaceChildren(
          ...items.map((value, position) => {
            const item = document.createElement("button");
            item.type = "button";
            item.setAttribute("data-value", value);
            item.tabIndex = position === index ? 0 : -1;
            item.textContent = value;
            item.addEventListener("keydown", (event) => {
              if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                event.preventDefault();
                // Always "next", whatever the reading direction says.
                index = (index + 1) % items.length;
                render();
                (root.children[index] as HTMLElement | undefined)?.focus();
              }
            });
            return item;
          }),
        );
      };
      render();
      document.body.append(root);
      return {
        element: root,
        api: {},
        update: () => {},
        dispose: () => root.remove(),
      };
    }) as never;

    expect(() =>
      checkDirection(blind, { items: ["a", "b", "c"] }, { selector: "[data-value]" }),
    ).toThrow(/ignores dir=rtl/u);
  });

  it("fails a component whose arrows do nothing", () => {
    const still = ((props = {}) => {
      const root = document.createElement("div");
      root.setAttribute("role", "toolbar");
      for (const value of (props as { items?: string[] }).items ?? ["a", "b"]) {
        const item = document.createElement("button");
        item.type = "button";
        item.setAttribute("data-value", value);
        item.textContent = value;
        root.append(item);
      }
      document.body.append(root);
      return { element: root, api: {}, update: () => {}, dispose: () => root.remove() };
    }) as never;

    expect(() => checkDirection(still, { items: ["a"] }, { selector: "[data-value]" })).toThrow(
      /moved nothing/u,
    );
  });
});
