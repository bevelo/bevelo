// The rating on Solid's headless path.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Rating } from "../src/rating";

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
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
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

const click = (target: Element, clientX = 0): void => {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX }));
};

const key = (target: Element, name: string): void => {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
  );
};

describe("Solid Rating", () => {
  it("renders a slider over five stars", () => {
    const view = renderView(() => <Rating label="Quality" value={2} />);
    const root = rootOf(view);
    expect(root.getAttribute("aria-valuemax")).toBe("5");
    expect(root.getAttribute("aria-valuenow")).toBe("2");
    expect(root.getAttribute("aria-valuetext")).toBe("2 of 5");
    expect(root.getAttribute("aria-label")).toBe("Quality");
    const stars = starsOf(view);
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
  });

  it("clicks a star and reports the value", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Rating label="Quality" onChange={onChange} />);
    click(starsOf(view)[2] as Element);
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(rootOf(view).getAttribute("aria-valuenow")).toBe("3");
    expect(starsOf(view)[2]?.getAttribute("data-state")).toBe("filled");
  });

  it("reads the left half of a star when allowHalf is on", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Rating label="Quality" allowHalf onChange={onChange} />);
    const star = starsOf(view)[2]!;
    star.getBoundingClientRect = () => ({ ...BOX, toJSON: () => ({}) }) as DOMRect;
    click(star, 5);
    expect(onChange).toHaveBeenLastCalledWith(2.5);
    expect(rootOf(view).getAttribute("aria-valuenow")).toBe("2.5");
    expect(starsOf(view)[2]?.getAttribute("data-state")).toBe("half");
  });

  it("takes over on a host write", () => {
    const [value, setValue] = createSignal(1);
    const view = renderView(() => <Rating label="Quality" value={value()} />);
    expect(rootOf(view).getAttribute("aria-valuenow")).toBe("1");
    setValue(4);
    expect(rootOf(view).getAttribute("aria-valuenow")).toBe("4");
  });

  it("steps, clears and fills with the keyboard", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Rating label="Quality" value={2} onChange={onChange} />);
    const root = rootOf(view);
    key(root, "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith(3);
    key(root, "End");
    expect(root.getAttribute("aria-valuenow")).toBe("5");
    key(root, "Home");
    expect(root.getAttribute("aria-valuenow")).toBe("0");
    key(root, "4");
    expect(root.getAttribute("aria-valuenow")).toBe("4");
  });

  it("renders read-only stars as pictures", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <Rating label="Quality" value={3} readOnly onChange={onChange} />
    ));
    const root = rootOf(view);
    expect(root.getAttribute("aria-readonly")).toBe("true");
    const stars = starsOf(view);
    expect(stars[0]?.tagName).toBe("SPAN");
    expect(stars[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(stars[0]?.hasAttribute("tabindex")).toBe(false);
    click(stars[4] as Element);
    expect(onChange).not.toHaveBeenCalled();
    expect(root.getAttribute("aria-valuenow")).toBe("3");
  });

  it("disables every star and leaves the tab order", () => {
    const view = renderView(() => <Rating label="Quality" value={3} disabled />);
    const root = rootOf(view);
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(root.hasAttribute("tabindex")).toBe(false);
    expect(starsOf(view).every((star) => star.hasAttribute("disabled"))).toBe(true);
  });

  it("previews with the pointer and clears on leave", () => {
    const view = renderView(() => <Rating label="Quality" />);
    const stars = starsOf(view);
    stars[3]?.dispatchEvent(
      new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }),
    );
    expect(stars[2]?.getAttribute("data-highlighted")).toBe("");
    expect(stars[4]?.getAttribute("data-highlighted")).toBeNull();
    rootOf(view).dispatchEvent(new PointerEvent("pointerleave"));
    expect(stars[3]?.getAttribute("data-highlighted")).toBeNull();
  });

  it("keeps the hidden form carrier in step with the value", () => {
    const view = renderView(() => <Rating label="Quality" name="score" value={3} />);
    const input = view.querySelector<HTMLInputElement>("input");
    expect(input?.type).toBe("hidden");
    expect(input?.name).toBe("score");
    expect(input?.value).toBe("3");
    click(starsOf(view)[4] as Element);
    expect(view.querySelector<HTMLInputElement>("input")?.value).toBe("5");
  });
});
