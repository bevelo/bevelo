import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  rating,
  ratingStarCount,
  ratingStarIndex,
  ratingStarState,
  ratingValue,
} from "../src/components/rating";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof rating>[0] = {}) {
  const instance = rating(options);
  document.body.append(instance.element);
  return instance;
}

const stars = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("[data-part='star']"),
];
const starStates = (root: Element): (string | null)[] =>
  stars(root).map((star) => star.getAttribute("data-state"));
const key = (target: Element, name: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

describe("rating helpers", () => {
  it("counts whole stars", () => {
    expect(ratingStarCount(5)).toBe(5);
    expect(ratingStarCount(5.9)).toBe(5);
    expect(ratingStarCount(0)).toBe(1);
    expect(ratingStarCount(Number.NaN)).toBe(5);
  });

  it("snaps values to the star grid", () => {
    expect(ratingValue(2.4, 5, false)).toBe(2);
    expect(ratingValue(2.4, 5, true)).toBe(2.5);
    expect(ratingValue(9, 5, true)).toBe(5);
    expect(ratingValue(-1, 5, false)).toBe(0);
    expect(ratingValue(Number.NaN, 5, false)).toBe(0);
  });

  it("describes each star for the current value", () => {
    expect(ratingStarState(0, 2.5, true)).toBe("filled");
    expect(ratingStarState(2, 2.5, true)).toBe("half");
    expect(ratingStarState(2, 3, true)).toBe("filled");
    expect(ratingStarState(3, 2.5, true)).toBe("empty");
    expect(ratingStarState(0, 0, false)).toBe("empty");
  });

  it("finds the star that activate keys belong to", () => {
    expect(ratingStarIndex(0, 5)).toBe(0);
    expect(ratingStarIndex(1, 5)).toBe(0);
    expect(ratingStarIndex(2.5, 5)).toBe(2);
    expect(ratingStarIndex(5, 5)).toBe(4);
  });
});

describe("rating", () => {
  it("renders a slider over the stars, unrated by default", () => {
    const instance = mount();
    const root = instance.element;
    expect(root.getAttribute("role")).toBe("slider");
    expect(root.getAttribute("aria-valuemin")).toBe("0");
    expect(root.getAttribute("aria-valuemax")).toBe("5");
    expect(root.getAttribute("aria-valuenow")).toBe("0");
    expect(root.getAttribute("aria-valuetext")).toBe("0 of 5");
    expect(root.getAttribute("aria-label")).toBe("Rating");
    expect(root.getAttribute("tabindex")).toBe("0");
    expect(root.getAttribute("data-value")).toBe("0");
    expect(stars(root)).toHaveLength(5);
    expect(starStates(root)).toEqual(["empty", "empty", "empty", "empty", "empty"]);
  });

  it("fills the stars up to its value", () => {
    const instance = mount({ value: 3 });
    expect(starStates(instance.element)).toEqual([
      "filled",
      "filled",
      "filled",
      "empty",
      "empty",
    ]);
    expect(instance.element.getAttribute("aria-valuetext")).toBe("3 of 5");
  });

  it("renders a half star when halves are allowed", () => {
    const instance = mount({ value: 2.5, allowHalf: true });
    expect(starStates(instance.element)).toEqual(["filled", "filled", "half", "empty", "empty"]);
    expect(instance.element.getAttribute("aria-valuenow")).toBe("2.5");
    expect(instance.element.getAttribute("aria-valuetext")).toBe("2.5 of 5");
  });

  it("steps with the arrows and clamps at the ends", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: 1, onValueChange });
    const root = instance.element;
    key(root, "ArrowRight");
    settle();
    expect(instance.api.value).toBe(2);
    key(root, "ArrowUp");
    settle();
    expect(instance.api.value).toBe(3);
    key(root, "ArrowLeft");
    settle();
    expect(instance.api.value).toBe(2);
    key(root, "ArrowDown");
    settle();
    expect(instance.api.value).toBe(1);
    key(root, "ArrowDown");
    settle();
    // Zero is unrated, and one more step down is how a rating is cleared.
    expect(instance.api.value).toBe(0);
    key(root, "ArrowDown");
    settle();
    expect(instance.api.value).toBe(0);
    expect(onValueChange).toHaveBeenLastCalledWith(0);
  });

  it("steps by half a star when halves are allowed", () => {
    const instance = mount({ value: 1, allowHalf: true });
    key(instance.element, "ArrowRight");
    settle();
    expect(instance.api.value).toBe(1.5);
    key(instance.element, "ArrowRight");
    settle();
    expect(instance.api.value).toBe(2);
  });

  it("jumps to the ends with Home and End", () => {
    const instance = mount({ value: 2 });
    key(instance.element, "End");
    settle();
    expect(instance.api.value).toBe(5);
    key(instance.element, "Home");
    settle();
    expect(instance.api.value).toBe(0);
  });

  it("sets a value from the number keys", () => {
    const instance = mount();
    key(instance.element, "4");
    settle();
    expect(instance.api.value).toBe(4);
    key(instance.element, "9");
    settle();
    expect(instance.api.value).toBe(5);
  });

  it("reaches the tenth star with the arrows on a ten-star rating", () => {
    const instance = mount({ max: 10, value: 5 });
    const root = instance.element;
    expect(stars(root)).toHaveLength(10);

    // A digit stops at 9: the shortcuts are single keys by design.
    key(root, "9");
    settle();
    expect(instance.api.value).toBe(9);

    // The last step to 10 is the arrow, and End jumps to the top from anywhere.
    key(root, "ArrowUp");
    settle();
    expect(instance.api.value).toBe(10);
    expect(root.getAttribute("aria-valuemax")).toBe("10");
    expect(root.getAttribute("aria-valuetext")).toBe("10 of 10");

    key(root, "Home");
    settle();
    key(root, "End");
    settle();
    expect(instance.api.value).toBe(10);
  });

  it("clears with 0 rather than treating it as a star", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: 3, onValueChange });
    expect(key(instance.element, "0").defaultPrevented).toBe(true);
    settle();
    expect(instance.api.value).toBe(0);
    expect(onValueChange).toHaveBeenCalledWith(0);
    expect(instance.element.getAttribute("aria-valuenow")).toBe("0");

    // The key is still claimed when the rating is already clear, so nothing
    // scrolls under the widget; it just reports nothing.
    expect(key(instance.element, "0").defaultPrevented).toBe(true);
    settle();
    expect(onValueChange).toHaveBeenCalledTimes(1);

    // readOnly consumes "0" without changing the value, like the other keys.
    const readonly = mount({ value: 2, readOnly: true });
    key(readonly.element, "0");
    settle();
    expect(readonly.api.value).toBe(2);
  });

  it("sets the star that was clicked", () => {
    const onValueChange = vi.fn();
    const instance = mount({ onValueChange });
    stars(instance.element)[3]!.click();
    settle();
    expect(instance.api.value).toBe(4);
    expect(instance.element.getAttribute("aria-valuenow")).toBe("4");
    expect(onValueChange).toHaveBeenCalledWith(4);

    // Clicking the same star again is not a change, so nothing is reported.
    stars(instance.element)[3]!.click();
    settle();
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });

  it("reads the half that was clicked when halves are allowed", () => {
    const instance = mount({ allowHalf: true });
    const star = stars(instance.element)[1]!;
    star.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 20, height: 20 }) as DOMRect;
    star.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 5 }));
    settle();
    expect(instance.api.value).toBe(1.5);
    star.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 15 }));
    settle();
    expect(instance.api.value).toBe(2);
  });

  it("sets the focused star from Enter and Space", () => {
    const instance = mount();
    const third = stars(instance.element)[2]!;
    third.focus();
    key(third, "Enter");
    settle();
    expect(instance.api.value).toBe(3);

    const second = stars(instance.element)[1]!;
    second.focus();
    key(second, " ");
    settle();
    expect(instance.api.value).toBe(2);
  });

  it("refuses changes when readOnly but stays focusable", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: 2, readOnly: true, onValueChange });
    const root = instance.element;
    expect(root.getAttribute("aria-readonly")).toBe("true");
    expect(root.getAttribute("tabindex")).toBe("0");
    root.focus();
    expect(document.activeElement).toBe(root);

    key(root, "ArrowRight");
    key(root, "End");
    settle();
    expect(instance.api.value).toBe(2);
    expect(onValueChange).not.toHaveBeenCalled();
    // Without interaction the stars are a picture of the value.
    expect(stars(root)[0]?.tagName).toBe("SPAN");
  });

  it("leaves the tab order and refuses changes when disabled", () => {
    const onValueChange = vi.fn();
    const instance = mount({ value: 2, disabled: true, onValueChange });
    const root = instance.element;
    expect(root.hasAttribute("tabindex")).toBe(false);
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(root.getAttribute("data-state")).toBe("disabled");
    expect(stars(root)[0]?.hasAttribute("disabled")).toBe(true);
    key(root, "ArrowRight");
    stars(root)[4]!.click();
    settle();
    expect(instance.api.value).toBe(2);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("keeps the stars out of the tab order and the root in it", () => {
    const instance = mount({ value: 3 });
    const root = instance.element;
    expect(root.getAttribute("tabindex")).toBe("0");
    for (const star of stars(root)) {
      expect(star.getAttribute("tabindex")).toBe("-1");
    }
  });

  it("follows the max prop", () => {
    const instance = mount({ value: 2, max: 3 });
    expect(stars(instance.element)).toHaveLength(3);
    expect(instance.element.getAttribute("aria-valuemax")).toBe("3");
    expect(instance.element.getAttribute("aria-valuetext")).toBe("2 of 3");

    instance.update({ value: 2, max: 10 });
    settle();
    expect(stars(instance.element)).toHaveLength(10);
    expect(instance.element.getAttribute("data-max")).toBe("10");
  });

  it("takes its accessible name from the label, or none at all", () => {
    expect(mount({ label: "Quality" }).element.getAttribute("aria-label")).toBe("Quality");
    expect(mount({ label: "" }).element.hasAttribute("aria-label")).toBe(false);
  });

  it("follows a value written by the host", () => {
    const instance = mount({ value: 1 });
    instance.update({ value: 4 });
    settle();
    expect(instance.api.value).toBe(4);
    expect(instance.element.getAttribute("aria-valuenow")).toBe("4");
    expect(starStates(instance.element)).toEqual([
      "filled",
      "filled",
      "filled",
      "filled",
      "empty",
    ]);
  });

  it("accepts a programmatic value", () => {
    const instance = mount();
    instance.api.setValue(2.5);
    settle();
    expect(instance.api.value).toBe(3);
    instance.update({ allowHalf: true });
    instance.api.setValue(2.5);
    settle();
    expect(instance.api.value).toBe(2.5);
  });
});

describe("form participation", () => {
  it("submits the rating through a hidden input when named", () => {
    const instance = mount({ name: "score", value: 4 });
    const carrier = instance.element.querySelector<HTMLInputElement>(
      "input[data-form-value]",
    );
    expect(carrier?.type).toBe("hidden");
    expect(carrier?.name).toBe("score");
    expect(carrier?.value).toBe("4");
  });

  it("submits an empty value while unrated", () => {
    const instance = mount({ name: "score" });
    const carrier = instance.element.querySelector<HTMLInputElement>(
      "input[data-form-value]",
    );
    expect(carrier?.value).toBe("");
  });
});
