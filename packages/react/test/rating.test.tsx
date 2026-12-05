// The rating on the headless path: the primitive's radio group, star fills,
// half-star scores and keyboard model on React-rendered elements.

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
  const element = host.querySelector<HTMLElement>("[data-part=rating]");
  if (element === null) {
    throw new Error("no rating");
  }
  return element;
};

const starsOf = (host: HTMLElement): HTMLElement[] => [
  ...host.querySelectorAll<HTMLElement>("[data-part=item]"),
];

const radiosOf = (host: HTMLElement): HTMLElement[] => [
  ...host.querySelectorAll<HTMLElement>("[data-part=radio]"),
];

const radioOf = (host: HTMLElement, score: number): HTMLElement => {
  const element = host.querySelector<HTMLElement>(`[data-part=radio][data-value="${score}"]`);
  if (element === null) {
    throw new Error(`no radio for ${score}`);
  }
  return element;
};

const fillsOf = (host: HTMLElement): string[] =>
  starsOf(host).map((star) =>
    (star.getAttribute("style") ?? "").replace(/.*--rating-fill:\s*/, "").replace(/;.*/, ""),
  );

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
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
  it("renders a radio group with one radio per score", () => {
    const view = render(<Rating label="Quality" value={2} />);
    const root = rootOf(view.container);
    expect(root.getAttribute("role")).toBe("radiogroup");
    expect(root.getAttribute("aria-label")).toBe("Quality");
    expect(root.getAttribute("data-value")).toBe("2");
    const radios = radiosOf(view.container);
    expect(radios.length).toBe(5);
    expect(radios.map((radio) => radio.getAttribute("aria-checked"))).toEqual([
      "false",
      "true",
      "false",
      "false",
      "false",
    ]);
    expect(fillsOf(view.container)).toEqual(["1", "1", "0", "0", "0"]);
    expect(starsOf(view.container)[0]?.textContent).toBe("★");
    view.unmount();
  });

  it("checks a score on a press and says why", () => {
    const onChange = vi.fn();
    const view = render(<Rating label="Quality" onChange={onChange} />);
    click(radioOf(view.container, 3));
    expect(onChange).toHaveBeenLastCalledWith(
      3,
      expect.objectContaining({ reason: "item-press" }),
    );
    expect(rootOf(view.container).getAttribute("data-value")).toBe("3");
    expect(radioOf(view.container, 3).getAttribute("aria-checked")).toBe("true");
    view.unmount();
  });

  it("gives every star two radios when the step is half a star", () => {
    const onChange = vi.fn();
    const view = render(<Rating label="Quality" step={0.5} onChange={onChange} />);
    expect(radiosOf(view.container).length).toBe(10);
    click(radioOf(view.container, 2.5));
    expect(onChange).toHaveBeenLastCalledWith(
      2.5,
      expect.objectContaining({ reason: "item-press" }),
    );
    expect(fillsOf(view.container)).toEqual(["1", "1", "0.5", "0", "0"]);
    view.unmount();
  });

  it("clears the score when a deselectable rating's checked score is pressed", () => {
    const onChange = vi.fn();
    const view = render(
      <Rating label="Quality" defaultValue={3} deselectable onChange={onChange} />,
    );
    click(radioOf(view.container, 3));
    expect(onChange).toHaveBeenLastCalledWith(
      null,
      expect.objectContaining({ reason: "item-press" }),
    );
    expect(rootOf(view.container).hasAttribute("data-value")).toBe(false);
    view.unmount();
  });

  it("takes over on a host write", () => {
    const view = render(<Rating label="Quality" value={1} />);
    expect(rootOf(view.container).getAttribute("data-value")).toBe("1");
    view.rerender(<Rating label="Quality" value={4} />);
    expect(rootOf(view.container).getAttribute("data-value")).toBe("4");
    view.unmount();
  });

  it("steps with the arrows, and moves the tab stop with Home and End", () => {
    const onChange = vi.fn();
    const view = render(<Rating label="Quality" defaultValue={2} onChange={onChange} />);
    const root = rootOf(view.container);
    key(radioOf(view.container, 2), "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith(
      3,
      expect.objectContaining({ reason: "list-navigation" }),
    );
    expect(root.getAttribute("data-value")).toBe("3");
    // Home and End move the tab stop only, as on native radios, where the ends
    // of the group are reachable without a change of score.
    key(radioOf(view.container, 3), "End");
    expect(radioOf(view.container, 5).getAttribute("tabindex")).toBe("0");
    expect(root.getAttribute("data-value")).toBe("3");
    key(radioOf(view.container, 5), "Home");
    expect(radioOf(view.container, 1).getAttribute("tabindex")).toBe("0");
    expect(root.getAttribute("data-value")).toBe("3");
    view.unmount();
  });

  it("renders a read-only rating as one image with nothing focusable", () => {
    const onChange = vi.fn();
    const view = render(
      <Rating
        value={3}
        readOnly
        getValueLabel={(value, max) => `${value} out of ${max}`}
        onChange={onChange}
      />,
    );
    const root = rootOf(view.container);
    expect(root.getAttribute("role")).toBe("img");
    expect(root.getAttribute("aria-label")).toBe("3 out of 5");
    expect(radiosOf(view.container).length).toBe(0);
    expect(onChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("disables every radio and leaves the tab order", () => {
    const view = render(<Rating label="Quality" value={3} disabled />);
    const root = rootOf(view.container);
    expect(root.getAttribute("aria-disabled")).toBe("true");
    const radios = radiosOf(view.container);
    expect(radios.every((radio) => radio.hasAttribute("disabled"))).toBe(true);
    expect(radios.every((radio) => !radio.hasAttribute("tabindex"))).toBe(true);
    view.unmount();
  });

  it("previews with the pointer and clears on leave", () => {
    const view = render(<Rating label="Quality" />);
    act(() => {
      radioOf(view.container, 4).dispatchEvent(
        new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }),
      );
    });
    const stars = starsOf(view.container);
    expect(stars[2]?.getAttribute("data-highlighted")).toBe("");
    expect(stars[3]?.getAttribute("data-highlighted")).toBe("");
    expect(stars[4]?.getAttribute("data-highlighted")).toBeNull();
    // React synthesizes pointerleave from pointerout when the related target is
    // outside the element, which is how a real pointer leaving the row arrives.
    act(() => {
      radioOf(view.container, 4).dispatchEvent(
        new PointerEvent("pointerout", {
          bubbles: true,
          pointerType: "mouse",
          relatedTarget: document.body,
        }),
      );
    });
    expect(starsOf(view.container)[3]?.getAttribute("data-highlighted")).toBeNull();
    view.unmount();
  });

  it("checks the hidden native radio that carries the score", () => {
    const view = render(<Rating label="Quality" name="score" defaultValue={3} />);
    const inputs = [...view.container.querySelectorAll<HTMLInputElement>("input")];
    expect(inputs.length).toBe(5);
    expect(inputs.every((input) => input.type === "radio" && input.name === "score")).toBe(true);
    expect(inputs.filter((input) => input.checked).map((input) => input.value)).toEqual(["3"]);
    click(radioOf(view.container, 5));
    const checked = [...view.container.querySelectorAll<HTMLInputElement>("input")].filter(
      (input) => input.checked,
    );
    expect(checked.map((input) => input.value)).toEqual(["5"]);
    view.unmount();
  });

  it("reads value and previewed through the controller as scores", () => {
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

  it("moves focus to the radio holding the tab stop through the controller", () => {
    const controller = createRatingController();
    const view = render(<Rating label="Quality" defaultValue={2} controller={controller} />);
    act(() => controller.focus());
    expect(document.activeElement).toBe(radioOf(view.container, 2));
    view.unmount();
  });
});
