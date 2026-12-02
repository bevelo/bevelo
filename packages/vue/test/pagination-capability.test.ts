// What the Vue pagination offers beyond the primitive's options: a page count
// derived from `total` and `pageSize`, the exposed api, and slots for the
// controls' content.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { h, nextTick } from "vue";
import type { PrimitivePaginationApi } from "@bevelo/core";
import { Pagination } from "../src/pagination";

afterEach(() => {
  document.body.innerHTML = "";
});

const pages = (root: HTMLElement): string[] =>
  [...root.querySelectorAll('[data-slot="pagination-link"]')].map((el) => el.textContent ?? "");

describe("vue pagination capabilities", () => {
  it("capability(pagination.total) derives the page count from total and pageSize", () => {
    const wrapper = mount(Pagination, { props: { total: 45, pageSize: 10, defaultPage: 5 } });
    expect(pages(wrapper.element as HTMLElement)).toEqual(["1", "2", "3", "4", "5"]);
    wrapper.unmount();
  });

  it("capability(pagination.controller) moves the page through the exposed api and reports it", async () => {
    const reports: number[] = [];
    const wrapper = mount(Pagination, { props: { pageCount: 5, onChange: (next: number) => reports.push(next) } });
    const api = (wrapper.vm as unknown as { api: PrimitivePaginationApi }).api;
    api.goTo(3);
    await nextTick();
    expect(api.page).toBe(3);
    expect((wrapper.element as HTMLElement).querySelector('[aria-current="page"]')?.textContent).toBe("3");
    expect(reports).toEqual([3]);
    wrapper.unmount();
  });

  it("capability(pagination.parts) renders the page and step content from slots", async () => {
    const wrapper = mount(Pagination, {
      props: { pageCount: 3 },
      slots: {
        page: ({ page, current }: { page: number; current: boolean }) => h("em", null, `p${page}${current ? "*" : ""}`),
        previous: () => h("span", { class: "prev" }, "‹"),
        next: () => h("span", { class: "next" }, "›"),
      },
    });
    const root = wrapper.element as HTMLElement;
    expect(pages(root)).toEqual(["p1*", "p2", "p3"]);
    root.querySelector<HTMLElement>('[data-part="next"]')!.click();
    await nextTick();
    expect(pages(root)).toEqual(["p1", "p2*", "p3"]);
    expect(root.querySelector('[data-part="previous"] .prev')).not.toBeNull();
    wrapper.unmount();
  });
});
