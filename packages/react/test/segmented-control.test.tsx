import { act } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "../src/segmented-control";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot> | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function render(node: ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

describe("SegmentedControl", () => {
  it("exposes indicator slot, activation direction, and box CSS variables on selection change", async () => {
    const host = render(
      <SegmentedControl defaultValue="list" label="View">
        <SegmentedControlIndicator />
        <SegmentedControlItem value="list">List</SegmentedControlItem>
        <SegmentedControlItem value="grid">Grid</SegmentedControlItem>
        <SegmentedControlItem value="board">Board</SegmentedControlItem>
      </SegmentedControl>,
    );

    const items = host.querySelectorAll<HTMLButtonElement>('[data-part="control-item"]');
    const indicator = host.querySelector<HTMLSpanElement>('[data-part="indicator"]');
    expect(indicator).not.toBeNull();
    expect(indicator?.getAttribute("data-slot")).toBe("segmented-control-indicator");
    expect(indicator?.getAttribute("data-activation-direction")).toBe("none");

    Object.defineProperty(items[0], "offsetLeft", { value: 2, configurable: true });
    Object.defineProperty(items[0], "offsetTop", { value: 2, configurable: true });
    Object.defineProperty(items[0], "offsetWidth", { value: 50, configurable: true });
    Object.defineProperty(items[0], "offsetHeight", { value: 28, configurable: true });

    Object.defineProperty(items[2], "offsetLeft", { value: 112, configurable: true });
    Object.defineProperty(items[2], "offsetTop", { value: 2, configurable: true });
    Object.defineProperty(items[2], "offsetWidth", { value: 64, configurable: true });
    Object.defineProperty(items[2], "offsetHeight", { value: 28, configurable: true });

    act(() => {
      items[2]?.click();
    });
    // The shared binding follows `aria-checked` through a MutationObserver,
    // which runs at the end of the microtask checkpoint.
    await Promise.resolve();

    expect(indicator?.getAttribute("data-activation-direction")).toBe("right");
    expect(indicator?.style.getPropertyValue("--segmented-control-indicator-left")).toBe("112px");
    expect(indicator?.style.getPropertyValue("--segmented-control-indicator-width")).toBe("64px");
    expect(indicator?.style.getPropertyValue("--segmented-control-indicator-height")).toBe("28px");
  });
});
