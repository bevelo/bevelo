// The compound Pagination: a list of page links with previous and next
// buttons the host composes. Clicking moves the current page, the step buttons
// disable at the ends, and ellipses stand in for skipped ranges.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
} from "../src/pagination";

let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return { container, rerender: (next: ReactNode) => act(() => root.render(next)) };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function Pages(props: Record<string, unknown>) {
  return (
    <Pagination label="Results" {...props}>
      <PaginationList>
        {({ items }) => (
          <>
            <PaginationItem>
              <PaginationPrevious />
            </PaginationItem>
            {items.map((item) => (
              <PaginationItem key={String(item)}>
                {typeof item === "number" ? <PaginationLink page={item} /> : <PaginationEllipsis />}
              </PaginationItem>
            ))}
            <PaginationItem>
              <PaginationNext>{({ page }) => `Next (${page})`}</PaginationNext>
            </PaginationItem>
          </>
        )}
      </PaginationList>
    </Pagination>
  );
}

const current = (root: ParentNode) => root.querySelector('[aria-current="page"]')?.textContent;
const labels = (root: ParentNode) =>
  [...root.querySelectorAll('[data-slot="pagination-link"], [data-slot="pagination-ellipsis"]')].map((el) => el.textContent);
const previous = (root: ParentNode) => root.querySelector<HTMLButtonElement>('[data-slot="pagination-previous"]') as HTMLButtonElement;
const next = (root: ParentNode) => root.querySelector<HTMLButtonElement>('[data-slot="pagination-next"]') as HTMLButtonElement;
const link = (root: ParentNode, page: number) =>
  [...root.querySelectorAll<HTMLElement>('[data-slot="pagination-link"]')].find((el) => el.textContent === String(page)) as HTMLElement;

describe("compound Pagination", () => {
  it("renders a labelled nav with the current page and ellipses for skipped ranges", () => {
    const view = render(<Pages pageCount={10} defaultPage={5} />);
    const nav = view.container.querySelector("nav") as HTMLElement;
    expect(nav.getAttribute("aria-label")).toBe("Results");
    expect(current(view.container)).toBe("5");
    expect(labels(view.container)).toEqual(["1", "…", "4", "5", "6", "…", "10"]);
    expect(next(view.container).textContent).toBe("Next (6)");
  });

  it("moves to a clicked page and steps with previous and next", () => {
    const onChange = vi.fn();
    const view = render(<Pages total={95} pageSize={10} onChange={onChange} />);
    expect(previous(view.container).getAttribute("aria-disabled")).toBe("true");
    click(link(view.container, 2));
    expect(onChange).toHaveBeenLastCalledWith(2, expect.objectContaining({ reason: expect.any(String) }));
    expect(current(view.container)).toBe("2");
    click(next(view.container));
    expect(current(view.container)).toBe("3");
    click(previous(view.container));
    expect(current(view.container)).toBe("2");
    click(link(view.container, 10));
    expect(current(view.container)).toBe("10");
    expect(next(view.container).getAttribute("aria-disabled")).toBe("true");
    click(link(view.container, 10));
    expect(onChange).toHaveBeenCalledTimes(4);
  });

  it("passes the reason, and a canceled change keeps the page", () => {
    const onChange = vi.fn((page: number, details: { reason: string; cancel: () => void }) => {
      if (page === 3) details.cancel();
    });
    const view = render(<Pages pageCount={3} onChange={onChange} />);
    click(next(view.container));
    expect(onChange).toHaveBeenLastCalledWith(2, expect.objectContaining({ reason: "next-press" }));
    click(link(view.container, 3));
    expect(onChange).toHaveBeenLastCalledWith(3, expect.objectContaining({ reason: "item-press" }));
    expect(current(view.container)).toBe("2");
  });

  it("keeps a controlled page", () => {
    const onChange = vi.fn();
    const view = render(<Pages pageCount={5} page={3} onChange={onChange} />);
    click(next(view.container));
    expect(onChange).toHaveBeenLastCalledWith(4, expect.objectContaining({ reason: expect.any(String) }));
    expect(current(view.container)).toBe("3");
    view.rerender(<Pages pageCount={5} page={4} onChange={onChange} />);
    expect(current(view.container)).toBe("4");
  });

  it("disables every control when disabled", () => {
    const onChange = vi.fn();
    const view = render(<Pages pageCount={5} defaultPage={2} disabled onChange={onChange} />);
    expect(previous(view.container).getAttribute("aria-disabled")).toBe("true");
    expect(next(view.container).getAttribute("aria-disabled")).toBe("true");
    expect(link(view.container, 3).getAttribute("aria-disabled")).toBe("true");
    click(link(view.container, 3));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("renders links through a render function with their state", () => {
    const view = render(
      <Pagination pageCount={2}>
        <PaginationLink page={1} render={(props, state) => <a {...(props as object)}>{state.current ? "here" : "1"}</a>} />
        <PaginationLink page={2}>{({ current: isCurrent }) => (isCurrent ? "now" : "two")}</PaginationLink>
      </Pagination>,
    );
    expect(view.container.querySelector("a")?.textContent).toBe("here");
    expect(link(view.container, 2)).toBeUndefined();
    expect(view.container.textContent).toContain("two");
  });
});
