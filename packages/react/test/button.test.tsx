// The adapter contract: React owns placement and lifetime, the instance owns
// its DOM. These tests assert exactly that seam.

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Button } from "../src/button";
import { Slider } from "../src/slider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: React.ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("Button", () => {
  it("renders one element, the reference kit's button", () => {
    const view = render(<Button label="Save" />);
    const element = view.container.querySelector("button");
    expect(element).not.toBeNull();
    expect(view.container.children.length).toBe(1);
    expect(view.container.firstElementChild).toBe(element);
    expect(element?.getAttribute("data-slot")).toBe("button");
    expect(element?.textContent).toBe("Save");
    expect(element?.getAttribute("data-state")).toBe("idle");
    expect(element?.querySelector("[data-slot=content]")).not.toBeNull();
    view.unmount();
  });

  it("calls onPress once per press", () => {
    const onPress = vi.fn();
    const view = render(<Button label="Go" onPress={onPress} />);
    view.container.querySelector("button")!.click();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onPress.mock.calls[0]?.[1]).toEqual({ event: expect.anything(), source: "mouse" });
    view.unmount();
  });

  it("applies changed props without recreating the element", () => {
    const view = render(<Button label="Go" />);
    const element = view.container.querySelector("button");
    view.rerender(<Button label="Go" disabled />);
    expect(view.container.querySelector("button")).toBe(element);
    expect(element!.hasAttribute("disabled")).toBe(true);
    view.unmount();
  });

  it("shows pending while the press promise runs", async () => {
    let resolve!: () => void;
    const view = render(
      <Button
        label="Save"
        onPress={() =>
          new Promise<void>((done) => {
            resolve = done;
          })
        }
      />,
    );
    const element = view.container.querySelector("button")!;
    act(() => {
      element.click();
    });
    expect(element.getAttribute("aria-busy")).toBe("true");
    expect(element.getAttribute("data-pending")).toBe("");

    await act(async () => {
      resolve();
      await Promise.resolve();
    });
    expect(element.getAttribute("aria-busy")).toBeNull();
    expect(element.getAttribute("data-pending")).toBeNull();
    expect(element.getAttribute("data-state")).toBe("idle");
    view.unmount();
  });

  it("disposes the instance on unmount", async () => {
    const onPress = vi.fn();
    const view = render(<Button label="Go" onPress={onPress} />);
    const element = view.container.querySelector("button")!;
    view.unmount();
    // Disposal is one microtask late on purpose: React runs an effect's cleanup
    // and then the effect again under StrictMode, and an immediate dispose would
    // kill the instance React is still holding (see use-component.ts). A real
    // unmount has no setup to cancel it, so settling is enough.
    await Promise.resolve();
    element.click();
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe("Slider", () => {
  it("renders a slider and reports its value", () => {
    const view = render(<Slider defaultValue={40} />);
    const element = view.container.querySelector("[role=slider]");
    expect(element?.getAttribute("aria-valuenow")).toBe("40");
    expect(element?.getAttribute("data-percent")).toBe("40");
    view.unmount();
  });

  it("applies prop changes", () => {
    const view = render(<Slider min={0} max={100} step={1} defaultValue={10} />);
    view.rerender(<Slider min={0} max={200} step={1} defaultValue={10} />);
    expect(
      view.container.querySelector("[role=slider]")?.getAttribute("aria-valuemax"),
    ).toBe("200");
    view.unmount();
  });
});
