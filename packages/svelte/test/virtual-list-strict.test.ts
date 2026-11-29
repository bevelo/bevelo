// The Svelte strict proof: Svelte owns rendering and the element; the primitive
// sees only measurement facts and answers with the window.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import StrictVirtualList from "../src/virtual-list-strict.svelte";

let app: ReturnType<typeof mount> | undefined;
afterEach(() => {
  if (app !== undefined) {
    unmount(app);
    app = undefined;
  }
  document.body.innerHTML = "";
});

const frame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 25);
  });

function stub(element: Element, name: string, value: number): void {
  Object.defineProperty(element, name, { value, configurable: true, writable: true });
}

function rowsIn(root: Element): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("[data-index]")];
}

describe("StrictVirtualList on Svelte", () => {
  it("renders the primitive window through Svelte-owned rows and rewinds on scroll facts", async () => {
    const target = document.createElement("div");
    document.body.append(target);
    app = mount(StrictVirtualList, {
      target,
      props: { count: 100, itemSize: 20, height: 200, label: "Rows" },
    });
    flushSync();
    const scroller = target.querySelector<HTMLElement>('[role="list"]');
    expect(scroller).not.toBeNull();
    expect(scroller?.getAttribute("aria-label")).toBe("Rows");
    expect(rowsIn(scroller as HTMLElement).map((row) => row.textContent?.trim())).toEqual([
      "Row 0", "Row 1", "Row 2", "Row 3", "Row 4", "Row 5", "Row 6", "Row 7", "Row 8", "Row 9", "Row 10", "Row 11", "Row 12",
    ]);

    stub(scroller as HTMLElement, "clientHeight", 200);
    stub(scroller as HTMLElement, "scrollTop", 400);
    scroller?.dispatchEvent(new Event("scroll"));
    await frame();
    flushSync();
    const indexes = rowsIn(scroller as HTMLElement).map((row) => Number(row.getAttribute("data-index")));
    expect(indexes[0]).toBeGreaterThan(10);
    expect(indexes).toContain(20);
    expect(scroller?.getAttribute("data-visible")).not.toBe("0-13");
  });
});
