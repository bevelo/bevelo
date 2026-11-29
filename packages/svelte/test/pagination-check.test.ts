// The pagination in svelte: the folded range renders every page button and
// the roving binding moves focus between them.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Pagination } from "../src/index";

const apps: Array<Record<string, never>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

function host(): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  return target;
}

const key = (target: Element, name: string): void => {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  flushSync();
};

describe("pagination", () => {
  it("renders every page of the folded range", () => {
    const root = host();
    apps.push(mount(Pagination, { target: root, props: { pageCount: 5, page: 1 } }) as never);
    flushSync();
    const pages = [...root.querySelectorAll("button[data-page]")].map((el) => el.getAttribute("data-page"));
    expect(pages).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("moves focus with the axis arrows and Home/End", () => {
    const root = host();
    apps.push(mount(Pagination, { target: root, props: { pageCount: 5, page: 1 } }) as never);
    flushSync();
    const first = root.querySelector<HTMLElement>("button[data-page]") as HTMLElement;
    first.focus();
    key(first, "ArrowRight");
    expect(document.activeElement?.getAttribute("data-page")).toBe("2");
    key(document.activeElement as Element, "End");
    expect(document.activeElement?.getAttribute("data-page")).toBe("5");
    key(document.activeElement as Element, "Home");
    expect(document.activeElement?.getAttribute("data-page")).toBe("1");
  });
});
