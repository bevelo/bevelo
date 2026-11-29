// The rating's slider keyboard grammar, star states, and hidden form carrier in svelte.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Rating from "../src/rating.svelte";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerType = init.pointerType ?? "";
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountRating(props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Rating, { target, props }) as never);
  flushSync();
  return target;
}
const rootOf = (root: ParentNode): HTMLElement => root.querySelector("[role='slider']") as HTMLElement;
const starsOf = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('[data-part="star"]')];
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};
const key = (element: Element, key: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  flushSync();
};

describe("svelte rating", () => {
  it("renders a slider over five stars", () => {
    const view = mountRating({ label: "Quality", value: 2 });
    const root = rootOf(view);
    expect(root.getAttribute("aria-valuemax")).toBe("5");
    expect(root.getAttribute("aria-valuenow")).toBe("2");
    expect(root.getAttribute("aria-valuetext")).toBe("2 of 5");
    expect(starsOf(view).map((star) => star.getAttribute("data-state"))).toEqual([
      "filled", "filled", "empty", "empty", "empty",
    ]);
  });

  it("clicks a star and reports the value", () => {
    const onChange = vi.fn();
    const view = mountRating({ label: "Quality", onChange });
    click(starsOf(view)[2]!);
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(rootOf(view).getAttribute("aria-valuenow")).toBe("3");
    expect(starsOf(view)[2]!.getAttribute("data-state")).toBe("filled");
  });

  it("steps, clears, and fills with the keyboard", () => {
    const onChange = vi.fn();
    const view = mountRating({ label: "Quality", value: 2, onChange });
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

  it("renders read-only stars as pictures and refuses edits", () => {
    const onChange = vi.fn();
    const view = mountRating({ label: "Quality", value: 3, readOnly: true, onChange });
    expect(rootOf(view).getAttribute("aria-readonly")).toBe("true");
    expect(starsOf(view)[0]!.tagName).toBe("SPAN");
    expect(starsOf(view)[0]!.getAttribute("aria-hidden")).toBe("true");
    click(starsOf(view)[4]!);
    expect(onChange).not.toHaveBeenCalled();
    expect(rootOf(view).getAttribute("aria-valuenow")).toBe("3");
  });

  it("previews with the pointer and clears on leave", () => {
    const view = mountRating({ label: "Quality" });
    starsOf(view)[3]!.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }));
    flushSync();
    expect(starsOf(view)[2]!.getAttribute("data-highlighted")).toBe("");
    expect(starsOf(view)[4]!.getAttribute("data-highlighted")).toBeNull();
    rootOf(view).dispatchEvent(new PointerEvent("pointerleave"));
    flushSync();
    expect(starsOf(view)[3]!.getAttribute("data-highlighted")).toBeNull();
  });

  it("keeps the hidden form carrier in step with the value", () => {
    const view = mountRating({ label: "Quality", name: "score", value: 3 });
    const input = view.querySelector<HTMLInputElement>("input");
    expect(input?.type).toBe("hidden");
    expect(input?.name).toBe("score");
    expect(input?.value).toBe("3");
    click(starsOf(view)[4]!);
    expect(view.querySelector<HTMLInputElement>("input")?.value).toBe("5");
  });
});
