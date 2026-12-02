// The rating on the headless path: the primitive's star states, half grid and
// keyboard model on React-rendered elements.

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Rating, createRatingController } from "../src/rating";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no PointerEvent; the preview reads pointerType, so the test brings
// its own constructor.
if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? "mouse";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

const BOX = { left: 0, top: 0, width: 20, height: 20, right: 20, bottom: 20, x: 0, y: 0 };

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

const rootOf = (host: HTMLElement): HTMLElement => {
  const element = host.querySelector<HTMLElement>('[role="slider"]');
  if (element === null) {
    throw new Error("no rating");
  }
  return element;
};

const starsOf = (host: HTMLElement): HTMLElement[] => [
  ...host.querySelectorAll<HTMLElement>("[data-part=star]"),
];

function click(target: Element, clientX = 0): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX }));
  });
}

function key(target: Element, name: string): void {
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
    );
  });
}

describe("Rating", () => {
  it("renders a slider over five stars", () => {
    const view = render(<Rating label="Quality" value={2} />);
    const root = rootOf(view.container);
    expect(root.getAttribute("aria-valuemin")).toBe("0");
    expect(root.getAttribute("aria-valuemax")).toBe("5");
    expect(root.getAttribute("aria-valuenow")).toBe("2");
    expect(root.getAttribute("aria-valuetext")).toBe("2 of 5");
    expect(root.getAttribute("aria-label")).toBe("Quality");
    expect(root.getAttribute("tabindex")).toBe("0");
    const stars = starsOf(view.container);
    expect(stars.length).toBe(5);
    expect(stars.map((star) => star.getAttribute("data-state"))).toEqual([
      "filled",
      "filled",
      "empty",
      "empty",
      "empty",
    ]);
    expect(stars[0]?.tagName).toBe("BUTTON");
    expect(stars[0]?.textContent).toBe("\u2605");
    view.unmount();
  });

  it("clicks a star and reports the value", () => {
    const onChange = vi.fn();
    const view = render(<Rating label="Quality" onChange={onChange} />);
    click(starsOf(view.container)[2] as Element);
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(rootOf(view.container).getAttribute("aria-valuenow")).toBe("3");
    expect(starsOf(view.container)[2]?.getAttribute("data-state")).toBe("filled");
    view.unmount();
  });

  it("reads the left half of a star when allowHalf is on", () => {
    const onChange = vi.fn();
    const view = render(<Rating label="Quality" allowHalf onChange={onChange} />);
    const star = starsOf(view.container)[2]!;
    star.getBoundingClientRect = () => ({ ...BOX, toJSON: () => ({}) }) as DOMRect;
    click(star, 5);
    expect(onChange).toHaveBeenLastCalledWith(2.5);
    expect(rootOf(view.container).getAttribute("aria-valuenow")).toBe("2.5");
    expect(starsOf(view.container)[2]?.getAttribute("data-state")).toBe("half");
    view.unmount();
  });

  it("takes over on a host write", () => {
    const view = render(<Rating label="Quality" value={1} />);
    expect(rootOf(view.container).getAttribute("aria-valuenow")).toBe("1");
    view.rerender(<Rating label="Quality" value={4} />);
    expect(rootOf(view.container).getAttribute("aria-valuenow")).toBe("4");
    view.unmount();
  });

  it("steps, clears and fills with the keyboard", () => {
    const onChange = vi.fn();
    const view = render(<Rating label="Quality" value={2} onChange={onChange} />);
    const root = rootOf(view.container);
    key(root, "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith(3);
    key(root, "End");
    expect(root.getAttribute("aria-valuenow")).toBe("5");
    key(root, "Home");
    expect(root.getAttribute("aria-valuenow")).toBe("0");
    key(root, "4");
    expect(root.getAttribute("aria-valuenow")).toBe("4");
    view.unmount();
  });

  it("renders read-only stars as pictures", () => {
    const onChange = vi.fn();
    const view = render(<Rating label="Quality" value={3} readOnly onChange={onChange} />);
    const root = rootOf(view.container);
    expect(root.getAttribute("aria-readonly")).toBe("true");
    const stars = starsOf(view.container);
    expect(stars[0]?.tagName).toBe("SPAN");
    expect(stars[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(stars[0]?.hasAttribute("tabindex")).toBe(false);
    click(stars[4] as Element);
    expect(onChange).not.toHaveBeenCalled();
    expect(root.getAttribute("aria-valuenow")).toBe("3");
    view.unmount();
  });

  it("disables every star and leaves the tab order", () => {
    const view = render(<Rating label="Quality" value={3} disabled />);
    const root = rootOf(view.container);
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(root.hasAttribute("tabindex")).toBe(false);
    expect(starsOf(view.container).every((star) => star.hasAttribute("disabled"))).toBe(true);
    view.unmount();
  });

  it("previews with the pointer and clears on leave", () => {
    const view = render(<Rating label="Quality" />);
    const stars = starsOf(view.container);
    act(() => {
      stars[3]?.dispatchEvent(
        new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }),
      );
    });
    expect(stars[2]?.getAttribute("data-highlighted")).toBe("");
    expect(stars[3]?.getAttribute("data-highlighted")).toBe("");
    expect(stars[4]?.getAttribute("data-highlighted")).toBeNull();
    // React synthesizes pointerleave from pointerout when the related target is
    // outside the element, which is how a real pointer leaving the row arrives.
    act(() => {
      stars[3]?.dispatchEvent(
        new PointerEvent("pointerout", {
          bubbles: true,
          pointerType: "mouse",
          relatedTarget: document.body,
        }),
      );
    });
    expect(stars[3]?.getAttribute("data-highlighted")).toBeNull();
    view.unmount();
  });

  it("keeps the hidden form carrier in step with the value", () => {
    const view = render(<Rating label="Quality" name="score" value={3} />);
    const input = view.container.querySelector<HTMLInputElement>("input");
    expect(input?.type).toBe("hidden");
    expect(input?.name).toBe("score");
    expect(input?.value).toBe("3");
    click(starsOf(view.container)[4] as Element);
    expect(view.container.querySelector<HTMLInputElement>("input")?.value).toBe("5");
    view.unmount();
  });

  it("reads value and previewed through the controller as values", () => {
    const controller = createRatingController();
    const view = render(<Rating label="Quality" defaultValue={3} controller={controller} />);
    expect(controller.value).toBe(3);
    expect(controller.previewed).toBeNull();
    act(() => controller.preview(4));
    expect(controller.previewed).toBe(4);
    act(() => controller.setValue(2));
    expect(controller.value).toBe(2);
    expect(controller.getValue()).toBe(2);
    view.unmount();
  });

  it("moves focus to the slider through the controller", () => {
    const controller = createRatingController();
    const view = render(<Rating label="Quality" controller={controller} />);
    act(() => controller.focus());
    expect(document.activeElement).toBe(rootOf(view.container));
    view.unmount();
  });
});
