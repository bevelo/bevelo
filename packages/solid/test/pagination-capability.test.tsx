// What the Solid pagination offers beyond the primitive's options: a page
// count derived from `total` and `pageSize`, the controller, and render props
// for the controls' content.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Pagination, createPaginationController } from "../src/pagination";

let dispose: (() => void) | undefined;

function view(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

const pages = (root: ParentNode): string[] =>
  [...root.querySelectorAll('[data-slot="pagination-link"]')].map((el) => el.textContent ?? "");

describe("solid pagination capabilities", () => {
  it("capability(pagination.total) derives the page count from total and pageSize", () => {
    const host = view(() => <Pagination total={45} pageSize={10} defaultPage={5} />);
    expect(pages(host)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("capability(pagination.controller) moves the page through the controller and reports it", () => {
    const reports: number[] = [];
    const controller = createPaginationController();
    const host = view(() => <Pagination pageCount={5} controller={controller} onChange={(next) => reports.push(next)} />);
    controller.goTo(3);
    expect(host.querySelector('[aria-current="page"]')?.textContent).toBe("3");
    expect(reports).toEqual([3]);
  });

  it("capability(pagination.parts) renders the page and step content from render props", () => {
    const host = view(() => (
      <Pagination
        pageCount={3}
        item={({ page, current }) => <em>{`p${page}${current ? "*" : ""}`}</em>}
        previousLabel={<span class="prev">‹</span>}
        nextLabel={<span class="next">›</span>}
      />
    ));
    expect(pages(host)).toEqual(["p1*", "p2", "p3"]);
    host.querySelector<HTMLElement>('[data-part="next"]')!.click();
    expect(pages(host)).toEqual(["p1", "p2*", "p3"]);
    expect(host.querySelector('[data-part="previous"] .prev')).not.toBeNull();
  });
});
