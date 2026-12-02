// What the Svelte pagination offers beyond the primitive's options: a page
// count derived from `total` and `pageSize`, the instance's `api()`, and
// snippets for the controls' content.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { PrimitivePaginationApi } from "@bevelo/core";
import Pagination from "../src/pagination.svelte";
import Harness from "./pagination-capability-harness.svelte";

const apps: Array<Record<string, unknown>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  document.body.innerHTML = "";
});

function place<Exports extends Record<string, unknown>>(component: unknown, props: Record<string, unknown>): {
  readonly target: HTMLDivElement;
  readonly exports: Exports;
} {
  const target = document.createElement("div");
  document.body.append(target);
  const exports = mount(component as never, { target, props }) as Exports;
  apps.push(exports);
  flushSync();
  return { target, exports };
}

const pages = (root: ParentNode): string[] =>
  [...root.querySelectorAll('[data-slot="pagination-link"]')].map((el) => el.textContent ?? "");

describe("svelte pagination capabilities", () => {
  it("capability(pagination.total) derives the page count from total and pageSize", () => {
    const { target } = place(Pagination, { total: 45, pageSize: 10, page: 5 });
    expect(pages(target)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("capability(pagination.controller) moves the page through api() and reports it", () => {
    const reports: number[] = [];
    const { target, exports } = place<{ api(): PrimitivePaginationApi }>(Pagination, {
      pageCount: 5,
      onChange: (next: number) => reports.push(next),
    });
    exports.api().goTo(3);
    flushSync();
    expect(exports.api().page).toBe(3);
    expect(target.querySelector('[aria-current="page"]')?.textContent).toBe("3");
    expect(reports).toEqual([3]);
  });

  it("capability(pagination.parts) renders the page and step content from snippets", () => {
    const { target } = place(Harness, {});
    expect(pages(target)).toEqual(["p1*", "p2", "p3"]);
    target.querySelector<HTMLElement>('[data-part="next"]')!.click();
    flushSync();
    expect(pages(target)).toEqual(["p1", "p2*", "p3"]);
    expect(target.querySelector('[data-part="previous"] .prev')).not.toBeNull();
  });
});
