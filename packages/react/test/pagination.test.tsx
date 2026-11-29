// The pagination on the headless path: the primitive owns the page, the range
// and the tab stop; React owns the nav's list structure.

import { act, createRef } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Pagination, createPaginationController } from "../src/pagination";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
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

const navOf = (view: { container: HTMLDivElement }): HTMLElement =>
  view.container.firstElementChild as HTMLElement;
const pageButtons = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("button[data-page]"),
];
const pageNumbers = (root: HTMLElement): number[] =>
  pageButtons(root).map((button) => Number(button.dataset["page"]));
const currentButton = (root: HTMLElement): HTMLElement | null =>
  root.querySelector<HTMLElement>('[aria-current="page"]');
const stepButton = (root: HTMLElement, direction: string): HTMLElement | null =>
  root.querySelector<HTMLElement>('[data-direction="' + direction + '"]');
const tabbable = (root: HTMLElement): HTMLElement[] =>
  pageButtons(root).filter((button) => button.getAttribute("tabindex") === "0");
const itemOrder = (root: HTMLElement): string[] =>
  [...root.querySelectorAll("ul > li")].map((li) => {
    if (li.hasAttribute("data-ellipsis")) {
      return "\u2026";
    }
    const button = li.querySelector("button");
    return button?.dataset["page"] ?? button?.dataset["direction"] ?? "?";
  });

function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe("Pagination", () => {
  it("renders a labelled nav, a list and the range with ellipses", () => {
    const view = render(<Pagination page={5} pageCount={10} />);
    const nav = navOf(view);
    expect(nav.tagName).toBe("NAV");
    expect(nav.getAttribute("data-slot")).toBe("pagination");
    expect(nav.getAttribute("aria-label")).toBe("Pagination");
    expect(nav.getAttribute("data-page")).toBe("5");
    expect(nav.getAttribute("data-page-count")).toBe("10");
    expect(nav.querySelector("ul")?.getAttribute("data-slot")).toBe("pagination-list");

    expect(itemOrder(nav)).toEqual([
      "first", "previous", "1", "\u2026", "4", "5", "6", "\u2026", "10", "next", "last",
    ]);
    expect(pageNumbers(nav)).toEqual([1, 4, 5, 6, 10]);
    const ellipses = [...nav.querySelectorAll<HTMLElement>("span[data-ellipsis]")];
    expect(ellipses).toHaveLength(2);
    expect(ellipses[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(ellipses[0]?.textContent).toBe("\u2026");
    expect(pageButtons(nav)[0]?.parentElement?.getAttribute("data-slot")).toBe("pagination-item");
    view.unmount();
  });

  it("marks exactly one current page and keeps it in the tab order", () => {
    const view = render(<Pagination page={5} pageCount={10} />);
    const nav = navOf(view);
    const current = currentButton(nav);
    expect(current?.dataset["page"]).toBe("5");
    expect(current?.getAttribute("data-current")).toBe("");
    expect(current?.getAttribute("data-state")).toBe("current");
    expect(current?.getAttribute("aria-label")).toBe("Page 5");
    expect(nav.querySelectorAll("[aria-current=page]")).toHaveLength(1);
    expect(tabbable(nav)).toHaveLength(1);
    expect(tabbable(nav)[0]?.dataset["page"]).toBe("5");
    view.unmount();
  });

  it("renders the four step controls and disables the ends", () => {
    const first = render(<Pagination page={1} pageCount={10} />);
    const firstNav = navOf(first);
    expect(stepButton(firstNav, "first")?.getAttribute("aria-label")).toBe("First page");
    expect(stepButton(firstNav, "previous")?.getAttribute("aria-label")).toBe("Previous page");
    expect(stepButton(firstNav, "next")?.getAttribute("aria-label")).toBe("Next page");
    expect(stepButton(firstNav, "last")?.getAttribute("aria-label")).toBe("Last page");
    expect(stepButton(firstNav, "previous")?.hasAttribute("disabled")).toBe(true);
    expect(stepButton(firstNav, "next")?.hasAttribute("disabled")).toBe(false);
    expect(stepButton(firstNav, "previous")?.getAttribute("data-part")).toBe("previous");
    expect(stepButton(firstNav, "last")?.getAttribute("data-slot")).toBe("pagination-last");
    // A step control is not in the roving group.
    expect(stepButton(firstNav, "previous")?.hasAttribute("tabindex")).toBe(false);
    first.unmount();

    const last = render(<Pagination page={10} pageCount={10} />);
    expect(stepButton(navOf(last), "next")?.hasAttribute("disabled")).toBe(true);
    expect(stepButton(navOf(last), "next")?.getAttribute("aria-disabled")).toBe("true");
    last.unmount();
  });

  it("moves itself when uncontrolled and still reports", () => {
    const onChange = vi.fn();
    const view = render(<Pagination pageCount={5} onChange={onChange} />);
    const nav = navOf(view);
    expect(currentButton(nav)?.textContent).toBe("1");
    act(() => pageButtons(nav).find((button) => button.dataset["page"] === "3")?.click());
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(currentButton(nav)?.textContent).toBe("3");
    expect(nav.getAttribute("data-page")).toBe("3");
    view.unmount();
  });

  it("reports but does not move when controlled", () => {
    const onChange = vi.fn();
    const view = render(<Pagination page={2} pageCount={5} onChange={onChange} />);
    const nav = navOf(view);
    act(() => pageButtons(nav).find((button) => button.dataset["page"] === "4")?.click());
    expect(onChange).toHaveBeenLastCalledWith(4);
    expect(currentButton(nav)?.textContent).toBe("2");
    view.unmount();
  });

  it("accepts the older onPageChange name", () => {
    const onPageChange = vi.fn();
    const view = render(<Pagination pageCount={5} onPageChange={onPageChange} />);
    const nav = navOf(view);
    act(() => pageButtons(nav).find((button) => button.dataset["page"] === "2")?.click());
    expect(onPageChange).toHaveBeenLastCalledWith(2);
    expect(currentButton(nav)?.textContent).toBe("2");
    view.unmount();
  });

  it("activates a page with Enter and Space", () => {
    const onChange = vi.fn();
    const view = render(<Pagination page={2} pageCount={10} onChange={onChange} />);
    const nav = navOf(view);
    act(() => pageButtons(nav).find((button) => button.dataset["page"] === "3")?.focus());
    expect(press(document.activeElement as Element, "Enter").defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(press(document.activeElement as Element, " ").defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(3);
    view.unmount();
  });

  it("moves DOM focus across the page numbers only", () => {
    const view = render(<Pagination page={5} pageCount={10} />);
    const nav = navOf(view);
    act(() => currentButton(nav)?.focus());

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(nav.querySelector('[data-page="6"]'));
    expect(tabbable(nav)[0]?.dataset["page"]).toBe("6");
    // The page itself did not change; the tab stop moved.
    expect(currentButton(nav)?.dataset["page"]).toBe("5");

    press(document.activeElement as Element, "ArrowLeft");
    expect(document.activeElement).toBe(nav.querySelector('[data-page="5"]'));
    press(document.activeElement as Element, "End");
    expect(document.activeElement).toBe(nav.querySelector('[data-page="10"]'));
    press(document.activeElement as Element, "Home");
    expect(document.activeElement).toBe(nav.querySelector('[data-page="1"]'));

    // A step control keeps its own arrow keys: it is not a roving item.
    act(() => stepButton(nav, "previous")?.focus());
    expect(press(document.activeElement as Element, "ArrowRight").defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(stepButton(nav, "previous"));
    view.unmount();
  });

  it("disables every control and removes the tab stop when disabled", () => {
    const onChange = vi.fn();
    const view = render(<Pagination page={5} pageCount={10} disabled onChange={onChange} />);
    const nav = navOf(view);
    expect(nav.getAttribute("aria-disabled")).toBe("true");
    expect(nav.getAttribute("data-disabled")).toBe("");
    expect(pageButtons(nav).every((button) => button.hasAttribute("disabled"))).toBe(true);
    expect(tabbable(nav)).toHaveLength(0);
    expect(stepButton(nav, "next")?.hasAttribute("disabled")).toBe(true);
    act(() => pageButtons(nav)[0]?.click());
    expect(onChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("clamps and reports through the controller", () => {
    const onChange = vi.fn();
    const pager = createPaginationController();
    const ref = createRef<HTMLElement>();
    const view = render(
      <Pagination ref={ref} controller={pager} page={5} pageCount={10} onChange={onChange} />,
    );
    const nav = navOf(view);
    expect(ref.current).toBe(nav);
    act(() => pager.goTo(99));
    expect(onChange).toHaveBeenLastCalledWith(10);
    act(() => pager.goTo(-4));
    expect(onChange).toHaveBeenLastCalledWith(1);
    // The kernel refuses the write: the host still owns the page.
    expect(currentButton(nav)?.dataset["page"]).toBe("5");
    view.unmount();
  });

  it("clamps the page and the tab stop when the page count shrinks", () => {
    const view = render(<Pagination page={5} pageCount={10} />);
    const nav = navOf(view);
    view.rerender(<Pagination page={5} pageCount={3} />);
    expect(pageNumbers(nav)).toEqual([1, 2, 3]);
    expect(currentButton(nav)?.dataset["page"]).toBe("3");
    expect(tabbable(nav)[0]?.dataset["page"]).toBe("3");
    view.unmount();
  });

  it("puts the host's channels on the nav", () => {
    const view = render(
      <Pagination page={1} pageCount={3} className="host-pager" data-testid="pager" />,
    );
    const nav = navOf(view);
    expect(nav.className).toBe("host-pager");
    expect(nav.getAttribute("data-testid")).toBe("pager");
    view.unmount();
  });
});
