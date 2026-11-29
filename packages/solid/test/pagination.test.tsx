// The Solid pagination on the headless path.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { Pagination, createPaginationController } from "../src/pagination";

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

const navOf = (view: HTMLDivElement): HTMLElement => view.firstElementChild as HTMLElement;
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
  target.dispatchEvent(event);
  return event;
}

describe("Solid Pagination", () => {
  it("renders the nav, the list and the range with ellipses", () => {
    const view = renderView(() => <Pagination page={5} pageCount={10} />);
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
  });

  it("marks exactly one current page and keeps it in the tab order", () => {
    const view = renderView(() => <Pagination page={5} pageCount={10} />);
    const nav = navOf(view);
    expect(currentButton(nav)?.dataset["page"]).toBe("5");
    expect(currentButton(nav)?.getAttribute("data-current")).toBe("");
    expect(currentButton(nav)?.getAttribute("data-state")).toBe("current");
    expect(nav.querySelectorAll("[aria-current=page]")).toHaveLength(1);
    expect(tabbable(nav)).toHaveLength(1);
    expect(tabbable(nav)[0]?.dataset["page"]).toBe("5");
  });

  it("renders the four step controls and disables the ends", () => {
    const first = renderView(() => <Pagination page={1} pageCount={10} />);
    const firstNav = navOf(first);
    expect(stepButton(firstNav, "first")?.getAttribute("aria-label")).toBe("First page");
    expect(stepButton(firstNav, "previous")?.getAttribute("aria-label")).toBe("Previous page");
    expect(stepButton(firstNav, "previous")?.hasAttribute("disabled")).toBe(true);
    expect(stepButton(firstNav, "next")?.hasAttribute("disabled")).toBe(false);
    expect(stepButton(firstNav, "last")?.getAttribute("data-slot")).toBe("pagination-last");
    expect(stepButton(firstNav, "previous")?.hasAttribute("tabindex")).toBe(false);
    first.remove();

    const last = renderView(() => <Pagination page={10} pageCount={10} />);
    expect(stepButton(navOf(last), "next")?.hasAttribute("disabled")).toBe(true);
  });

  it("moves itself when uncontrolled and still reports", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Pagination pageCount={5} onChange={onChange} />);
    const nav = navOf(view);
    expect(currentButton(nav)?.textContent).toBe("1");
    pageButtons(nav).find((button) => button.dataset["page"] === "3")?.click();
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(currentButton(nav)?.textContent).toBe("3");
    expect(nav.getAttribute("data-page")).toBe("3");
  });

  it("reports but does not move when controlled", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Pagination page={2} pageCount={5} onChange={onChange} />);
    const nav = navOf(view);
    pageButtons(nav).find((button) => button.dataset["page"] === "4")?.click();
    expect(onChange).toHaveBeenLastCalledWith(4);
    expect(currentButton(nav)?.textContent).toBe("2");
  });

  it("follows a controlled page when the host changes it", () => {
    const [page, setPage] = createSignal(2);
    const view = renderView(() => <Pagination page={page()} pageCount={5} />);
    const nav = navOf(view);
    expect(currentButton(nav)?.textContent).toBe("2");
    setPage(4);
    expect(currentButton(nav)?.textContent).toBe("4");
    expect(tabbable(nav)[0]?.dataset["page"]).toBe("4");
  });

  it("accepts the older onPageChange name", () => {
    const onPageChange = vi.fn();
    const view = renderView(() => <Pagination pageCount={5} onPageChange={onPageChange} />);
    const nav = navOf(view);
    pageButtons(nav).find((button) => button.dataset["page"] === "2")?.click();
    expect(onPageChange).toHaveBeenLastCalledWith(2);
    expect(currentButton(nav)?.textContent).toBe("2");
  });

  it("activates a page with Enter and Space", () => {
    const onChange = vi.fn();
    const view = renderView(() => <Pagination page={2} pageCount={10} onChange={onChange} />);
    const nav = navOf(view);
    pageButtons(nav).find((button) => button.dataset["page"] === "3")?.focus();
    expect(press(document.activeElement as Element, "Enter").defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(3);
    expect(press(document.activeElement as Element, " ").defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith(3);
  });

  it("moves DOM focus across the page numbers only", () => {
    const view = renderView(() => <Pagination page={5} pageCount={10} />);
    const nav = navOf(view);
    currentButton(nav)?.focus();

    press(document.activeElement as Element, "ArrowRight");
    expect(document.activeElement).toBe(nav.querySelector('[data-page="6"]'));
    expect(tabbable(nav)[0]?.dataset["page"]).toBe("6");
    expect(currentButton(nav)?.dataset["page"]).toBe("5");

    press(document.activeElement as Element, "ArrowLeft");
    expect(document.activeElement).toBe(nav.querySelector('[data-page="5"]'));
    press(document.activeElement as Element, "End");
    expect(document.activeElement).toBe(nav.querySelector('[data-page="10"]'));
    press(document.activeElement as Element, "Home");
    expect(document.activeElement).toBe(nav.querySelector('[data-page="1"]'));

    stepButton(nav, "previous")?.focus();
    expect(press(document.activeElement as Element, "ArrowRight").defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(stepButton(nav, "previous"));
  });

  it("disables every control and leaves no tab stop when disabled", () => {
    const onChange = vi.fn();
    const view = renderView(() => (
      <Pagination page={5} pageCount={10} disabled onChange={onChange} />
    ));
    const nav = navOf(view);
    expect(nav.getAttribute("aria-disabled")).toBe("true");
    expect(nav.getAttribute("data-disabled")).toBe("");
    expect(pageButtons(nav).every((button) => button.hasAttribute("disabled"))).toBe(true);
    expect(tabbable(nav)).toHaveLength(0);
    pageButtons(nav)[0]?.click();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("clamps and reports through the controller", () => {
    const onChange = vi.fn();
    const pager = createPaginationController();
    let nav: HTMLElement | undefined;
    const view = renderView(() => (
      <Pagination
        page={5}
        pageCount={10}
        onChange={onChange}
        controller={pager}
        ref={(element) => {
          nav = element;
        }}
      />
    ));
    expect(nav).toBe(navOf(view));
    pager.goTo(99);
    expect(onChange).toHaveBeenLastCalledWith(10);
    pager.goTo(-4);
    expect(onChange).toHaveBeenLastCalledWith(1);
    expect(currentButton(navOf(view))?.dataset["page"]).toBe("5");
  });

  it("clamps the page and the tab stop when the page count shrinks", () => {
    const [pageCount, setPageCount] = createSignal(10);
    const view = renderView(() => <Pagination page={5} pageCount={pageCount()} />);
    const nav = navOf(view);
    setPageCount(3);
    expect(pageNumbers(nav)).toEqual([1, 2, 3]);
    expect(currentButton(nav)?.dataset["page"]).toBe("3");
    expect(tabbable(nav)[0]?.dataset["page"]).toBe("3");
  });

  it("puts the host's channels on the nav", () => {
    const view = renderView(() => (
      <Pagination page={1} pageCount={3} class="host-pager" data-testid="pager" />
    ));
    const nav = navOf(view);
    expect(nav.className).toBe("host-pager");
    expect(nav.getAttribute("data-testid")).toBe("pager");
  });
});
