import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { segmentedControl } from "../src/components/segmented-control";
import type { SegmentedItem } from "../src/components/segmented-control";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof segmentedControl>[0] = {}) {
  const instance = segmentedControl(options);
  document.body.append(instance.element);
  return instance;
}

const segments = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[role="radio"]'),
];
const checked = (root: Element): string[] =>
  segments(root)
    .filter((segment) => segment.getAttribute("aria-checked") === "true")
    .map((segment) => segment.dataset.value ?? "");
const tabbable = (root: Element): HTMLElement[] =>
  segments(root).filter((segment) => segment.getAttribute("tabindex") === "0");
const activeValue = (): string | undefined =>
  document.activeElement instanceof HTMLElement
    ? document.activeElement.dataset.value
    : undefined;

const press = (target: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};
const pressActive = (root: Element, key: string): boolean => {
  const active = document.activeElement;
  const target = active instanceof Element && root.contains(active) ? active : root;
  return press(target, key);
};

const items: SegmentedItem[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

describe("segmented-control rendering", () => {
  it("renders a group of radio buttons with one checked", () => {
    const instance = mount({ items, defaultValue: "week" });
    const root = instance.element;
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("data-orientation")).toBe("horizontal");
    expect(root.getAttribute("data-value")).toBe("week");
    expect(segments(root)).toHaveLength(3);
    expect(segments(root).map((segment) => segment.getAttribute("role"))).toEqual([
      "radio",
      "radio",
      "radio",
    ]);
    expect(segments(root).map((segment) => segment.textContent)).toEqual(["Day", "Week", "Month"]);
    expect(checked(root)).toEqual(["week"]);
    expect(segments(root)[1]?.getAttribute("data-state")).toBe("checked");
    expect(segments(root)[0]?.getAttribute("data-state")).toBe("unchecked");
    expect(segments(root).map((segment) => segment.getAttribute("aria-checked"))).toEqual([
      "false",
      "true",
      "false",
    ]);
  });

  it("renders no selection when none is given", () => {
    const instance = mount({ items });
    expect(checked(instance.element)).toEqual([]);
    expect(instance.element.getAttribute("data-value")).toBe("");
  });

  it("uses the controlled value over the default", () => {
    const instance = mount({ items, value: "month", defaultValue: "day" });
    expect(checked(instance.element)).toEqual(["month"]);
    expect(instance.api.value).toBe("month");
  });

  it("honours the orientation and an optional label", () => {
    const instance = mount({ items, orientation: "vertical", label: "Range" });
    expect(instance.element.getAttribute("data-orientation")).toBe("vertical");
    expect(instance.element.getAttribute("aria-label")).toBe("Range");
    const unlabled = mount({ items });
    expect(unlabled.element.hasAttribute("aria-label")).toBe(false);
  });

  it("puts the checked segment in the tab order", () => {
    const instance = mount({ items, defaultValue: "day" });
    expect(tabbable(instance.element)).toHaveLength(1);
    expect(tabbable(instance.element)[0]?.dataset.value).toBe("day");
  });

  it("falls back to the first enabled segment when nothing is checked", () => {
    const instance = mount({
      items: [{ value: "day", label: "Day", disabled: true }, ...items.slice(1)],
    });
    expect(tabbable(instance.element)[0]?.dataset.value).toBe("week");
  });
});

describe("segmented-control selection", () => {
  it("selects on click and reports the value", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, defaultValue: "day", onValueChange });
    segments(instance.element)[2]?.click();
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith("month");
    settle();
    expect(checked(instance.element)).toEqual(["month"]);
    expect(instance.element.getAttribute("data-value")).toBe("month");
    expect(tabbable(instance.element)[0]?.dataset.value).toBe("month");
  });

  it("does not report clicking the segment that is already checked", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, defaultValue: "week", onValueChange });
    segments(instance.element)[1]?.click();
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("reports but does not apply a change when controlled", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, value: "day", onValueChange });
    segments(instance.element)[2]?.click();
    expect(onValueChange).toHaveBeenCalledWith("month");
    settle();
    expect(checked(instance.element)).toEqual(["day"]);
    expect(segments(instance.element)[2]?.getAttribute("aria-checked")).toBe("false");
  });

  it("moves and selects with the arrows when uncontrolled", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, defaultValue: "day", onValueChange });
    const root = instance.element;
    segments(root)[0]?.focus();
    expect(pressActive(root, "ArrowRight")).toBe(true);
    expect(activeValue()).toBe("week");
    expect(onValueChange).toHaveBeenLastCalledWith("week");
    settle();
    expect(checked(root)).toEqual(["week"]);
    expect(segments(root)[1]?.getAttribute("data-state")).toBe("checked");
    pressActive(root, "ArrowLeft");
    settle();
    expect(checked(root)).toEqual(["day"]);
  });

  it("wraps around when arrowing past the ends", () => {
    const instance = mount({ items, defaultValue: "month" });
    const root = instance.element;
    segments(root)[2]?.focus();
    pressActive(root, "ArrowRight");
    settle();
    expect(checked(root)).toEqual(["day"]);
    pressActive(root, "ArrowLeft");
    settle();
    expect(checked(root)).toEqual(["month"]);
  });

  it("moves and selects vertically in a vertical control", () => {
    const instance = mount({ items, defaultValue: "day", orientation: "vertical" });
    const root = instance.element;
    segments(root)[0]?.focus();
    expect(pressActive(root, "ArrowDown")).toBe(true);
    settle();
    expect(checked(root)).toEqual(["week"]);
    expect(pressActive(root, "ArrowRight")).toBe(false);
  });

  it("moves and selects with Home and End", () => {
    const instance = mount({ items, defaultValue: "week" });
    const root = instance.element;
    segments(root)[1]?.focus();
    pressActive(root, "End");
    settle();
    expect(checked(root)).toEqual(["month"]);
    pressActive(root, "Home");
    settle();
    expect(checked(root)).toEqual(["day"]);
  });

  it("follows the reading direction in RTL", () => {
    const instance = mount({ items, defaultValue: "day" });
    const root = instance.element;
    root.style.direction = "rtl";
    segments(root)[0]?.focus();
    pressActive(root, "ArrowLeft");
    settle();
    expect(checked(root)).toEqual(["week"]);
  });

  it("selects with Space and Enter, like a radio group and a button", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, defaultValue: "day", onValueChange });
    const root = instance.element;
    segments(root)[2]?.focus();
    expect(pressActive(root, " ")).toBe(true);
    expect(onValueChange).toHaveBeenLastCalledWith("month");
    settle();
    expect(checked(root)).toEqual(["month"]);
    segments(root)[1]?.focus();
    expect(pressActive(root, "Enter")).toBe(true);
    expect(onValueChange).toHaveBeenLastCalledWith("week");
    settle();
    expect(checked(root)).toEqual(["week"]);
  });

  it("selects through the api with the same path", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, defaultValue: "day", onValueChange });
    instance.api.select("month");
    expect(onValueChange).toHaveBeenCalledWith("month");
    settle();
    expect(checked(instance.element)).toEqual(["month"]);
    instance.api.select("month");
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });
});

describe("segmented-control disabled", () => {
  it("skips a disabled segment and refuses to select it", () => {
    const onValueChange = vi.fn();
    const instance = mount({
      items: [
        { value: "day", label: "Day" },
        { value: "week", label: "Week", disabled: true },
        { value: "month", label: "Month" },
      ],
      defaultValue: "day",
      onValueChange,
    });
    const root = instance.element;
    const disabled = segments(root)[1];
    expect(disabled?.hasAttribute("disabled")).toBe(true);
    expect(disabled?.getAttribute("aria-disabled")).toBe("true");
    expect(disabled?.getAttribute("data-disabled")).toBe("");
    expect(disabled?.getAttribute("aria-checked")).toBe("false");
    disabled?.click();
    press(disabled as Element, " ");
    expect(onValueChange).not.toHaveBeenCalled();

    segments(root)[0]?.focus();
    pressActive(root, "ArrowRight");
    settle();
    expect(activeValue()).toBe("month");
    expect(checked(root)).toEqual(["month"]);
  });

  it("marks every segment disabled, stops the engine and refuses changes", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, defaultValue: "day", disabled: true, onValueChange });
    const root = instance.element;
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(root.hasAttribute("data-disabled")).toBe(true);
    expect(segments(root).every((segment) => segment.hasAttribute("disabled"))).toBe(true);
    expect(tabbable(root)).toHaveLength(0);
    segments(root)[0]?.click();
    press(segments(root)[0] as Element, " ");
    press(segments(root)[0] as Element, "ArrowRight");
    expect(onValueChange).not.toHaveBeenCalled();
    settle();
    expect(checked(root)).toEqual(["day"]);
  });
});

describe("segmented-control updates and lifecycle", () => {
  it("follows a new controlled value and moves the tab stop with it", () => {
    const instance = mount({ items, value: "day" });
    expect(tabbable(instance.element)[0]?.dataset.value).toBe("day");
    instance.update({ items, value: "month" });
    settle();
    expect(checked(instance.element)).toEqual(["month"]);
    expect(tabbable(instance.element)[0]?.dataset.value).toBe("month");
  });

  it("shows no selection when the checked value disappears from the items", () => {
    const instance = mount({ items, defaultValue: "week" });
    instance.update({
      items: [
        { value: "day", label: "Day" },
        { value: "month", label: "Month" },
      ],
    });
    settle();
    expect(checked(instance.element)).toEqual([]);
    expect(segments(instance.element)).toHaveLength(2);
    expect(tabbable(instance.element)[0]?.dataset.value).toBe("day");
  });

  it("moves focus through the api without changing the selection", () => {
    const onValueChange = vi.fn();
    const instance = mount({ items, defaultValue: "day", onValueChange });
    instance.api.focusItem("month");
    expect(activeValue()).toBe("month");
    settle();
    expect(checked(instance.element)).toEqual(["day"]);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("stops handling keys after dispose", () => {
    const instance = mount({ items, defaultValue: "day" });
    const root = instance.element;
    segments(root)[0]?.focus();
    instance.dispose();
    pressActive(root, "ArrowRight");
    expect(activeValue()).toBe("day");
    expect(checked(root)).toEqual(["day"]);
  });
});
