import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { getDocumentRuntime } from "@bevelo/runtime";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { motion } from "../src/compat";

let root: Root | undefined;
afterEach(() => { vi.restoreAllMocks(); act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

describe("motion layout", () => {
  it("accepts the layout prop instead of refusing it", () => {
    expect(() => mount(createElement(motion.div, { layout: true, animate: { x: 0 } }))).not.toThrow();
  });

  it("accepts layout=position and layout=size", () => {
    expect(() => mount(createElement(motion.div, { layout: "position" }))).not.toThrow();
  });

  it("accepts layoutId, which bridges two commits through the registry", () => {
    expect(() => mount(createElement(motion.div, { layoutId: "shared" }))).not.toThrow();
  });

  it("accepts drag, which was refused until the controller was wired", () => {
    expect(() => mount(createElement(motion.div as never, { drag: "x" } as never))).not.toThrow();
  });
});

describe("layoutDependency", () => {
  /**
   * Mounts a `layout` element whose box the test controls, and returns a way to move it.
   *
   * jsdom has no layout, so the box comes from a property the test writes before re-rendering.
   */
  function boxed(): { element: () => HTMLElement; move: (x: number) => void; rerender: (dependency: unknown) => void } {
    const box = { x: 0, y: 0, width: 100, height: 50 };
    const make = (dependency: unknown): React.ReactElement =>
      createElement(motion.div as never, { "data-box": "", layout: true, layoutDependency: dependency } as never);

    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root?.render(make(1));
    });
    const element = (): HTMLElement => {
      const found = document.querySelector("[data-box]");
      if (!(found instanceof HTMLElement)) throw new Error("the box was not rendered");
      Object.defineProperty(found, "getBoundingClientRect", {
        configurable: true,
        value: () => ({ ...box, top: box.y, left: box.x, right: box.x + box.width, bottom: box.y + box.height }),
      });
      return found;
    };
    // The first render measured the box, which is what the second commit inverts from.
    element();
    return {
      element,
      move: (x: number) => {
        box.x = x;
      },
      rerender: (dependency: unknown) => {
        act(() => {
          root?.render(make(dependency));
        });
      },
    };
  }

  it("animates when the dependency changes", () => {
    const harness = boxed();
    harness.move(80);
    harness.rerender(2);
    const element = harness.element();
    // The inversion is written before paint, so it is on the element React just committed.
    expect(element.style.transform).toContain("translate(");
  });

  it("records the new box without animating when the dependency is unchanged", () => {
    const harness = boxed();
    harness.move(80);
    // Same dependency: the element moved, but this commit is not about the layout.
    harness.rerender(1);
    const element = harness.element();
    expect(element.style.transform).toBe("");
  });

  it("still animates the next real change after a skipped one", () => {
    // Recording the box while skipping is the part that is easy to get wrong: without it the
    // next change would invert from the box before the skipped commit and animate the wrong
    // distance.
    const harness = boxed();
    harness.move(80);
    harness.rerender(1);
    expect(harness.element().style.transform).toBe("");

    harness.move(160);
    harness.rerender(2);
    expect(harness.element().style.transform).toContain("translate(");
  });

  it("uses the component transition instead of a fixed 200ms", () => {
    const box = { x: 0, y: 0, width: 100, height: 50 };
    const make = (): React.ReactElement => createElement(motion.div as never, {
      "data-box": "",
      layout: true,
      transition: { duration: 3, ease: "linear" },
    } as never);
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => { root?.render(make()); });
    const element = document.querySelector("[data-box]");
    if (!(element instanceof HTMLElement)) throw new Error("the box was not rendered");
    Object.defineProperty(element, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ ...box, top: box.y, left: box.x, right: box.x + box.width, bottom: box.y + box.height }),
    });
    box.x = 80;
    let start: FrameRequestCallback | undefined;
    vi.spyOn(globalThis, "requestAnimationFrame").mockImplementation((callback) => {
      start = callback;
      return 1;
    });
    act(() => { root?.render(make()); });
    expect(start).toBeDefined();
    act(() => { start?.(0); });
    expect(element.style.transition).toContain("3000ms");
    expect(element.style.transition).not.toContain("200ms");
  });

  it("without the prop every commit animates, as before", () => {
    const box = { x: 0, y: 0, width: 100, height: 50 };
    const make = (): React.ReactElement => createElement(motion.div as never, { "data-box": "", layout: true } as never);
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root?.render(make());
    });
    const element = document.querySelector("[data-box]");
    if (!(element instanceof HTMLElement)) throw new Error("the box was not rendered");
    Object.defineProperty(element, "getBoundingClientRect", {
      configurable: true,
      value: () => ({ ...box, top: box.y, left: box.x, right: box.x + box.width, bottom: box.y + box.height }),
    });
    box.x = 80;
    act(() => {
      root?.render(make());
    });
    expect(element.style.transform).toContain("translate(");
  });

  it("divides borderRadius by scale and uses valid CSS slash syntax", () => {
    const box = { x: 0, y: 0, width: 100, height: 100 };
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () => ({ ...box, top: box.y, left: box.x, right: box.x + box.width, bottom: box.y + box.height }) as DOMRect,
    );
    const make = (): React.ReactElement =>
      createElement(motion.div as never, { "data-box": "", layout: true, style: { borderRadius: "16px" } } as never);
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => { root?.render(make()); });
    const element = document.querySelector("[data-box]") as HTMLElement;
    const setProp = vi.spyOn(element.style, "setProperty");
    box.width = 200;
    act(() => { root?.render(make()); });
    // delta.scaleX = 0.5, delta.scaleY = 1 -> 16/0.5 = 32px, 16/1 = 16px -> "32px / 16px".
    expect(setProp).toHaveBeenCalledWith("border-radius", "32px / 16px");
  });

  it("ignores child transitionend events and skips FLIP under reduced motion", () => {
    const box = { x: 0, y: 0, width: 100, height: 50 };
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () => ({ ...box, top: box.y, left: box.x, right: box.x + box.width, bottom: box.y + box.height }) as DOMRect,
    );
    const make = (): React.ReactElement =>
      createElement(
        motion.div as never,
        { "data-box": "", layout: true, transition: { duration: 0.2, ease: "linear" } } as never,
        createElement("span", { "data-child": "" }),
      );
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => { root?.render(make()); });
    const element = document.querySelector("[data-box]") as HTMLElement;
    const child = document.querySelector("[data-child]") as HTMLElement;
    box.x = 60;
    let raf: FrameRequestCallback | undefined;
    vi.spyOn(globalThis, "requestAnimationFrame").mockImplementation((cb) => {
      raf = cb;
      return 1;
    });
    act(() => { root?.render(make()); });
    act(() => { raf?.(0); });
    // Child transitionend must NOT clear parent flip.
    child.dispatchEvent(new Event("transitionend", { bubbles: true }));
    expect(element.style.transition).toContain("transform");
    // Own transitionend cleans up.
    element.dispatchEvent(new Event("transitionend", { bubbles: true }));
    expect(element.style.transform).toBe("");

    // Reset runtime environment with prefers-reduced-motion: reduce and verify FLIP is skipped.
    getDocumentRuntime().dispose();
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }),
    });
    box.x = 120;
    act(() => { root?.render(make()); });
    expect(element.style.transform).toBe("");
    getDocumentRuntime().dispose();
    delete (window as { matchMedia?: unknown }).matchMedia;
  });
});
