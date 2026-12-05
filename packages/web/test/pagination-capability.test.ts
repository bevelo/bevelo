// What <bevelo-pagination> offers beyond the primitive's options: a page
// count derived from `total` and `pageSize`, the element's `api`, and custom
// page and step content.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";

afterEach(() => {
  document.body.innerHTML = "";
});

const pages = (root: ParentNode): string[] =>
  [...root.querySelectorAll('[data-slot="pagination-link"]')].map((el) => el.textContent ?? "");

describe("web pagination capabilities", () => {
  it("capability(pagination.total) derives the page count from total and pageSize", () => {
    const element = document.createElement("bevelo-pagination");
    element.total = 45;
    element.pageSize = 10;
    element.defaultPage = 5;
    document.body.append(element);
    flush();
    expect(pages(element)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("capability(pagination.controller) moves the page through the element's api and reports it", () => {
    const element = document.createElement("bevelo-pagination");
    element.pageCount = 5;
    const reports: number[] = [];
    element.addEventListener("bevelo-change", (event) =>
      reports.push((event as CustomEvent<readonly [number, unknown]>).detail[0]),
    );
    document.body.append(element);
    flush();
    element.api.goTo(3);
    flush();
    expect(element.api.page).toBe(3);
    expect(element.querySelector('[aria-current="page"]')?.textContent).toBe("3");
    expect(reports).toEqual([3]);
  });

  it("capability(pagination.parts) renders page content from the item property and step content from slots", () => {
    const element = document.createElement("bevelo-pagination");
    element.pageCount = 3;
    element.item = ({ page, current }) => ({ tag: "em", children: [`p${page}${current ? "*" : ""}`] });
    const previous = document.createElement("span");
    previous.slot = "previous";
    previous.textContent = "‹";
    element.append(previous);
    document.body.append(element);
    flush();
    expect(pages(element)).toEqual(["p1*", "p2", "p3"]);
    element.querySelector<HTMLElement>('[data-part="next"]')!.click();
    flush();
    expect(pages(element)).toEqual(["p1", "p2*", "p3"]);
    expect(element.querySelector('[data-part="previous"] span')).toBe(previous);
  });
});
