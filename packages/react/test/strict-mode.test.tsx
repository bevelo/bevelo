// React's own lifetime rules, which the adapter has to survive rather than opt
// out of. Both of these were broken: a StrictMode remount left every component
// dead, and a server render threw.

import { StrictMode, act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vite-plus/test";
import { Button } from "../src/button";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("StrictMode", () => {
  it("keeps the instance alive across the simulated unmount and remount", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const onClick = vi.fn();
    const root = createRoot(container);

    act(() => {
      root.render(
        createElement(StrictMode, null, createElement(Button, { label: "Go", onClick })),
      );
    });

    // One instance, one element — StrictMode must not leave a second one behind.
    const buttons = container.querySelectorAll("button");
    expect(buttons.length).toBe(1);
    buttons[0]!.click();
    expect(onClick).toHaveBeenCalledTimes(1);

    // The effect re-ran on the same output, so props still reach the instance:
    // a re-render that only pushed props (no new machine) has to paint them.
    act(() => {
      root.render(
        createElement(StrictMode, null, createElement(Button, { label: "Changed", onClick })),
      );
    });
    expect(container.querySelector("button")?.textContent).toBe("Changed");
    expect(container.querySelectorAll("button").length).toBe(1);

    container.querySelector("button")!.click();
    expect(onClick).toHaveBeenCalledTimes(2);

    act(() => root.unmount());
    container.remove();
  });

  it("leaves the machine working after a click that the machine handles", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    let settle: (() => void) | undefined;
    const onClick = vi.fn(
      () => new Promise<void>((resolve) => { settle = resolve; }),
    );

    act(() => {
      root.render(
        createElement(StrictMode, null, createElement(Button, { label: "Go", onClick })),
      );
    });
    const element = container.querySelector("button")!;
    act(() => {
      element.click();
    });
    expect(element.getAttribute("aria-busy")).toBe("true");

    await act(async () => {
      settle?.();
      await Promise.resolve();
    });
    expect(element.getAttribute("data-state")).toBe("idle");

    act(() => root.unmount());
    container.remove();
  });
});
