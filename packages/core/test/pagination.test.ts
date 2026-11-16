import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  clampPage,
  pagination,
  paginationRange,
} from "../src/components/pagination";
import type { PaginationRangeItem } from "../src/components/pagination";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof pagination>[0] = {}) {
  const instance = pagination(options);
  document.body.append(instance.element);
  return instance;
}

const pageButtons = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("button[data-page]"),
];
const pageNumbers = (root: Element): number[] =>
  pageButtons(root).map((button) => Number(button.dataset.page));
const ellipses = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("span[data-ellipsis]"),
];
const tabbable = (root: Element): HTMLElement[] =>
  pageButtons(root).filter((button) => button.getAttribute("tabindex") === "0");
const currentButton = (root: Element): HTMLElement | null =>
  root.querySelector<HTMLElement>('[aria-current="page"]');
const stepButton = (root: Element, direction: "previous" | "next"): HTMLElement | null =>
  root.querySelector<HTMLElement>('[data-direction="' + direction + '"]');
const itemOrder = (root: Element): string[] =>
  [...root.querySelectorAll("ul > li")].map((li) => {
    if (li.hasAttribute("data-ellipsis")) {
      return "…";
    }
    const button = li.querySelector("button");
    return button?.dataset.page ?? button?.dataset.direction ?? "?";
  });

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
const activePage = (): number | undefined =>
  document.activeElement instanceof HTMLElement ? Number(document.activeElement.dataset.page) : undefined;

describe("paginationRange", () => {
  it("returns every page when the range fits", () => {
    expect(paginationRange(1, 1)).toEqual([{ type: "page", page: 1 }]);
    expect(paginationRange(4, 7).map((item) => (item as { page: number }).page)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(paginationRange(4, 7).every((item) => item.type === "page")).toBe(true);
  });

  it("keeps the first and last page and truncates the middle", () => {
    const shape = (items: readonly PaginationRangeItem[]) =>
      items.map((item) => (item.type === "ellipsis" ? "…" : item.page));
    expect(shape(paginationRange(1, 10))).toEqual([1, 2, 3, 4, 5, "…", 10]);
    expect(shape(paginationRange(4, 10))).toEqual([1, "…", 3, 4, 5, "…", 10]);
    expect(shape(paginationRange(5, 10))).toEqual([1, "…", 4, 5, 6, "…", 10]);
    expect(shape(paginationRange(8, 10))).toEqual([1, "…", 6, 7, 8, 9, 10]);
    expect(shape(paginationRange(10, 10))).toEqual([1, "…", 6, 7, 8, 9, 10]);
  });

  it("widens the leading block before adding a second ellipsis", () => {
    const shape = (items: readonly PaginationRangeItem[]) =>
      items.map((item) => (item.type === "ellipsis" ? "…" : item.page));
    expect(shape(paginationRange(2, 10))).toEqual([1, 2, 3, 4, 5, "…", 10]);
    expect(shape(paginationRange(3, 10))).toEqual([1, 2, 3, 4, 5, "…", 10]);
  });

  it("honours siblingCount and clamps its bounds", () => {
    const shape = (items: readonly PaginationRangeItem[]) =>
      items.map((item) => (item.type === "ellipsis" ? "…" : item.page));
    expect(shape(paginationRange(5, 10, 0))).toEqual([1, "…", 5, "…", 10]);
    expect(shape(paginationRange(10, 20, 2))).toEqual([1, "…", 8, 9, 10, 11, 12, "…", 20]);
    expect(shape(paginationRange(5, 10, -3))).toEqual(shape(paginationRange(5, 10, 0)));
    expect(shape(paginationRange(5, Number.NaN, 1))).toEqual([1]);
    expect(shape(paginationRange(5, 10, Number.NaN))).toEqual(shape(paginationRange(5, 10, 1)));
  });

  it("clamps the page it is given", () => {
    const shape = (items: readonly PaginationRangeItem[]) =>
      items.map((item) => (item.type === "ellipsis" ? "…" : item.page));
    expect(shape(paginationRange(0, 10))).toEqual(shape(paginationRange(1, 10)));
    expect(shape(paginationRange(99, 10))).toEqual(shape(paginationRange(10, 10)));
    expect(shape(paginationRange(2.9, 10))).toEqual(shape(paginationRange(2, 10)));
  });
});

describe("clampPage", () => {
  it("returns a whole page inside the range", () => {
    expect(clampPage(0, 10)).toBe(1);
    expect(clampPage(-4, 10)).toBe(1);
    expect(clampPage(11, 10)).toBe(10);
    expect(clampPage(2.9, 10)).toBe(2);
    expect(clampPage(Number.NaN, 10)).toBe(1);
    expect(clampPage(5, 0)).toBe(1);
    expect(clampPage(5, Number.NaN)).toBe(1);
  });
});

describe("pagination rendering", () => {
  it("renders a labelled nav with a list and step buttons", () => {
    const instance = mount({ page: 1, pageCount: 10 });
    const root = instance.element;
    expect(root.tagName).toBe("NAV");
    expect(root.getAttribute("aria-label")).toBe("Pagination");
    expect(root.querySelector("ul")).not.toBeNull();
    expect(stepButton(root, "previous")?.getAttribute("aria-label")).toBe("Previous page");
    expect(stepButton(root, "next")?.getAttribute("aria-label")).toBe("Next page");
    expect(root.querySelectorAll("ul > li").length).toBe(
      pageNumbers(root).length + ellipses(root).length + 4,
    );
  });

  it("honours a custom label and marks the rendered page", () => {
    const instance = mount({ page: 4, pageCount: 10, label: "Search results" });
    expect(instance.element.getAttribute("aria-label")).toBe("Search results");
    expect(instance.element.getAttribute("data-page")).toBe("4");
    expect(instance.element.getAttribute("data-page-count")).toBe("10");
  });

  it("renders the truncated range with ellipses in the right places", () => {
    const start = mount({ page: 1, pageCount: 10 });
    expect(itemOrder(start.element)).toEqual([
      "first", "previous", "1", "2", "3", "4", "5", "…", "10", "next", "last",
    ]);
    expect(ellipses(start.element)).toHaveLength(1);
    expect(ellipses(start.element)[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(ellipses(start.element)[0]?.textContent).toBe("…");

    const middle = mount({ page: 5, pageCount: 10 });
    expect(itemOrder(middle.element)).toEqual([
      "first", "previous", "1", "…", "4", "5", "6", "…", "10", "next", "last",
    ]);
    expect(ellipses(middle.element)).toHaveLength(2);

    const end = mount({ page: 10, pageCount: 10 });
    expect(itemOrder(end.element)).toEqual([
      "first", "previous", "1", "…", "6", "7", "8", "9", "10", "next", "last",
    ]);
  });

  it("always keeps the first and last page visible", () => {
    const instance = mount({ page: 50, pageCount: 100 });
    const numbers = pageNumbers(instance.element);
    expect(numbers[0]).toBe(1);
    expect(numbers.at(-1)).toBe(100);
    expect(numbers).toContain(50);
  });

  it("marks exactly one current page in ARIA and data", () => {
    const instance = mount({ page: 3, pageCount: 10 });
    const current = currentButton(instance.element);
    expect(current?.dataset.page).toBe("3");
    expect(current?.getAttribute("data-current")).toBe("");
    expect(current?.getAttribute("data-state")).toBe("current");
    expect(instance.element.querySelectorAll("[aria-current=page]")).toHaveLength(1);
    expect(pageButtons(instance.element).filter((button) => button === current)[0]?.dataset.page).toBe(
      "3",
    );
  });

  it("disables Previous on the first page and Next on the last", () => {
    const first = mount({ page: 1, pageCount: 10 });
    expect(stepButton(first.element, "previous")?.hasAttribute("disabled")).toBe(true);
    expect(stepButton(first.element, "previous")?.getAttribute("aria-disabled")).toBe("true");
    expect(stepButton(first.element, "next")?.hasAttribute("disabled")).toBe(false);

    const last = mount({ page: 10, pageCount: 10 });
    expect(stepButton(last.element, "previous")?.hasAttribute("disabled")).toBe(false);
    expect(stepButton(last.element, "next")?.hasAttribute("disabled")).toBe(true);

    const middle = mount({ page: 5, pageCount: 10 });
    expect(stepButton(middle.element, "previous")?.hasAttribute("disabled")).toBe(false);
    expect(stepButton(middle.element, "next")?.hasAttribute("disabled")).toBe(false);
  });

  it("renders a single-page pagination with both ends disabled", () => {
    const instance = mount({ page: 1, pageCount: 1 });
    expect(pageNumbers(instance.element)).toEqual([1]);
    expect(ellipses(instance.element)).toHaveLength(0);
    expect(stepButton(instance.element, "previous")?.hasAttribute("disabled")).toBe(true);
    expect(stepButton(instance.element, "next")?.hasAttribute("disabled")).toBe(true);
  });
});

describe("pagination control", () => {
  it("keeps its own page when the host passes no page", () => {
    const reported: number[] = [];
    const instance = mount({
      pageCount: 5,
      onPageChange: (page) => reported.push(page),
    });
    expect(currentButton(instance.element)?.textContent).toBe("1");

    pageButtons(instance.element).find((button) => button.dataset.page === "3")!.click();
    settle();

    // Uncontrolled: the component moved itself, and still reported.
    expect(currentButton(instance.element)?.textContent).toBe("3");
    expect(reported).toEqual([3]);
  });

  it("does not move a controlled pagination the host did not change", () => {
    const reported: number[] = [];
    const instance = mount({ page: 2, pageCount: 5, onPageChange: (page) => reported.push(page) });
    pageButtons(instance.element).find((button) => button.dataset.page === "4")!.click();
    settle();

    // Controlled: the host owns the page, so the render is still page 2.
    expect(currentButton(instance.element)?.textContent).toBe("2");
    expect(reported).toEqual([4]);
  });

  it("seeds the uncontrolled page from defaultPage", () => {
    const instance = mount({ defaultPage: 4, pageCount: 6 });
    expect(currentButton(instance.element)?.textContent).toBe("4");
  });
});

describe("pagination keyboard", () => {
  it("puts the current page in the tab order and arrows across page buttons", () => {
    const instance = mount({ page: 5, pageCount: 10 });
    const root = instance.element;
    expect(tabbable(root)).toHaveLength(1);
    expect(tabbable(root)[0]?.dataset.page).toBe("5");
    // Previous and Next are ordinary tab stops, outside the roving group.
    expect(stepButton(root, "previous")?.hasAttribute("tabindex")).toBe(false);

    currentButton(root)?.focus();
    expect(pressActive(root, "ArrowRight")).toBe(true);
    expect(activePage()).toBe(6);
    expect(tabbable(root)[0]?.dataset.page).toBe("6");
    pressActive(root, "ArrowLeft");
    expect(activePage()).toBe(5);
    expect(pressActive(root, "ArrowDown")).toBe(false);
  });

  it("jumps between the first and last page with Home and End", () => {
    const instance = mount({ page: 5, pageCount: 10 });
    const root = instance.element;
    currentButton(root)?.focus();
    pressActive(root, "End");
    expect(activePage()).toBe(10);
    pressActive(root, "Home");
    expect(activePage()).toBe(1);
  });

  it("activates a page with Enter and Space", () => {
    const onPageChange = vi.fn();
    const instance = mount({ page: 2, pageCount: 10, onPageChange });
    const root = instance.element;
    currentButton(root)?.focus();
    pressActive(root, "ArrowRight");
    expect(activePage()).toBe(3);
    expect(pressActive(root, "Enter")).toBe(true);
    expect(onPageChange).toHaveBeenLastCalledWith(3);
    pressActive(root, "ArrowRight");
    expect(activePage()).toBe(4);
    expect(pressActive(root, " ")).toBe(true);
    expect(onPageChange).toHaveBeenLastCalledWith(4);
  });

  it("activates Previous and Next from the keyboard", () => {
    const onPageChange = vi.fn();
    const instance = mount({ page: 5, pageCount: 10, onPageChange });
    const root = instance.element;
    stepButton(root, "previous")?.focus();
    expect(pressActive(root, "Enter")).toBe(true);
    expect(onPageChange).toHaveBeenLastCalledWith(4);
    stepButton(root, "next")?.focus();
    expect(pressActive(root, "Enter")).toBe(true);
    expect(onPageChange).toHaveBeenLastCalledWith(6);
  });
});

describe("pagination activation and clamping", () => {
  it("reports the clicked page", () => {
    const onPageChange = vi.fn();
    const instance = mount({ page: 1, pageCount: 10, onPageChange });
    pageButtons(instance.element)[2]?.click();
    expect(onPageChange).toHaveBeenCalledTimes(1);
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it("reports Previous and Next as page - 1 and page + 1", () => {
    const onPageChange = vi.fn();
    const instance = mount({ page: 5, pageCount: 10, onPageChange });
    stepButton(instance.element, "previous")?.click();
    expect(onPageChange).toHaveBeenLastCalledWith(4);
    stepButton(instance.element, "next")?.click();
    expect(onPageChange).toHaveBeenLastCalledWith(6);
  });

  it("reports a clamped whole page from the api", () => {
    const onPageChange = vi.fn();
    const instance = mount({ page: 5, pageCount: 10, onPageChange });
    instance.api.goTo(99);
    expect(onPageChange).toHaveBeenLastCalledWith(10);
    instance.api.goTo(-4);
    expect(onPageChange).toHaveBeenLastCalledWith(1);
    instance.api.goTo(2.9);
    expect(onPageChange).toHaveBeenLastCalledWith(2);
    expect(instance.api.page).toBe(5);
  });

  it("clamps an out-of-range page prop for rendering", () => {
    const tooLarge = mount({ page: 99, pageCount: 10 });
    expect(currentButton(tooLarge.element)?.dataset.page).toBe("10");
    const tooSmall = mount({ page: -3, pageCount: 10 });
    expect(currentButton(tooSmall.element)?.dataset.page).toBe("1");
    const fractional = mount({ page: 2.7, pageCount: 10 });
    expect(currentButton(fractional.element)?.dataset.page).toBe("2");
    const missing = mount({ page: Number.NaN, pageCount: 10 });
    expect(currentButton(missing.element)?.dataset.page).toBe("1");
  });
});

describe("pagination disabled", () => {
  it("marks every control disabled and leaves no tab stop", () => {
    const instance = mount({ page: 5, pageCount: 10, disabled: true });
    const root = instance.element;
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(root.hasAttribute("data-disabled")).toBe(true);
    expect(pageButtons(root).every((button) => button.hasAttribute("disabled"))).toBe(true);
    expect(pageButtons(root).every((button) => !button.hasAttribute("tabindex"))).toBe(true);
    expect(stepButton(root, "previous")?.hasAttribute("disabled")).toBe(true);
    expect(stepButton(root, "next")?.hasAttribute("disabled")).toBe(true);
  });

  it("refuses activation and api changes", () => {
    const onPageChange = vi.fn();
    const instance = mount({ page: 5, pageCount: 10, disabled: true, onPageChange });
    pageButtons(instance.element)[0]?.click();
    stepButton(instance.element, "next")?.click();
    instance.api.goTo(3);
    expect(onPageChange).not.toHaveBeenCalled();
  });
});

describe("pagination updates and lifecycle", () => {
  it("re-renders the range when the page changes and follows it with the tab stop", () => {
    const instance = mount({ page: 5, pageCount: 10 });
    const root = instance.element;
    expect(tabbable(root)[0]?.dataset.page).toBe("5");
    instance.update({ page: 3, pageCount: 10 });
    settle();
    expect(pageNumbers(root)).toEqual([1, 2, 3, 4, 5, 10]);
    expect(currentButton(root)?.dataset.page).toBe("3");
    expect(tabbable(root)[0]?.dataset.page).toBe("3");
  });

  it("re-renders when the page count changes and clamps the page into it", () => {
    const instance = mount({ page: 5, pageCount: 10 });
    instance.update({ page: 5, pageCount: 3 });
    settle();
    expect(pageNumbers(instance.element)).toEqual([1, 2, 3]);
    expect(currentButton(instance.element)?.dataset.page).toBe("3");
    expect(instance.element.getAttribute("data-page-count")).toBe("3");
  });

  it("stops handling keys after dispose", () => {
    const instance = mount({ page: 5, pageCount: 10 });
    const root = instance.element;
    currentButton(root)?.focus();
    instance.dispose();
    pressActive(root, "ArrowRight");
    expect(activePage()).toBe(5);
  });
});