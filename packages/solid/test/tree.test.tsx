// The Solid tree, on the headless primitive: the flat row run, the expansion
// reports (including the older onExpandedChange name), the controlled expanded
// prop, the roving cursor and the DOM focus the adapter moves, and the disabled
// guard.

import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import type { TreeItem } from "@ui-kit/core";
import { Tree } from "../src/tree";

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

const ITEMS: readonly TreeItem[] = [
  {
    id: "src",
    label: "src",
    children: [
      { id: "index", label: "index.ts" },
      { id: "util", label: "util.ts", disabled: true },
    ],
  },
  { id: "readme", label: "README.md" },
  {
    id: "docs",
    label: "docs",
    expanded: true,
    children: [{ id: "guide", label: "guide.md" }],
  },
];

const tree = (host: ParentNode): HTMLElement => host.querySelector('[role="tree"]') as HTMLElement;
const rows = (host: ParentNode): HTMLElement[] => [
  ...host.querySelectorAll<HTMLElement>('[role="treeitem"]'),
];
const row = (host: ParentNode, id: string): HTMLElement | null =>
  host.querySelector<HTMLElement>('[data-id="' + id + '"]');
const tabRow = (host: ParentNode): HTMLElement | undefined =>
  rows(host).find((element) => element.getAttribute("tabindex") === "0");
const press = (target: Element, name: string): boolean => {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};
const click = (target: Element): void => {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
};

describe("Solid Tree", () => {
  it("renders a labelled tree of visible rows with levels and one tab stop", () => {
    const host = renderView(() => <Tree items={ITEMS} label="Files" />);
    expect(tree(host).tagName).toBe("UL");
    expect(tree(host).getAttribute("aria-label")).toBe("Files");
    expect(rows(host)).toHaveLength(4);
    expect(row(host, "src")?.getAttribute("aria-level")).toBe("1");
    expect(row(host, "guide")?.getAttribute("aria-level")).toBe("2");
    expect(rows(host).filter((element) => element.getAttribute("tabindex") === "0")).toHaveLength(1);
    expect(tabRow(host)?.getAttribute("data-id")).toBe("src");
  });

  it("marks only branches with an expansion state and renders the twisty there", () => {
    const host = renderView(() => <Tree items={ITEMS} />);
    expect(row(host, "src")?.getAttribute("aria-expanded")).toBe("false");
    expect(row(host, "docs")?.getAttribute("aria-expanded")).toBe("true");
    expect(row(host, "readme")?.hasAttribute("aria-expanded")).toBe(false);
    expect(row(host, "src")?.querySelector('[data-part="indicator"]')?.textContent).toBe("\u25B8");
    expect(row(host, "readme")?.querySelector('[data-part="indicator"]')).toBeNull();
    expect(row(host, "readme")?.querySelector('[data-part="label"]')?.textContent).toBe("README.md");
  });

  it("expands on a click and reports through the older onExpandedChange name", () => {
    const onExpandedChange = vi.fn<(ids: string[]) => void>();
    const onSelect = vi.fn<(id: string) => void>();
    const host = renderView(() => (
      <Tree items={ITEMS} onExpandedChange={onExpandedChange} onSelect={onSelect} />
    ));
    click(row(host, "src") as HTMLElement);
    expect(row(host, "src")?.getAttribute("aria-expanded")).toBe("true");
    expect(row(host, "index")).not.toBeNull();
    expect(onExpandedChange).toHaveBeenLastCalledWith(["docs", "src"]);
    expect(onSelect).toHaveBeenLastCalledWith("src");
  });

  it("moves down and up with the arrows, skipping disabled rows", async () => {
    const host = renderView(() => <Tree items={ITEMS} defaultExpanded={["src"]} />);
    press(tabRow(host) as HTMLElement, "ArrowDown");
    await Promise.resolve();
    expect(tabRow(host)?.getAttribute("data-id")).toBe("index");
    expect(document.activeElement).toBe(row(host, "index"));
    press(tabRow(host) as HTMLElement, "ArrowDown");
    await Promise.resolve();
    // util.ts is disabled, so the next enabled row is readme.
    expect(tabRow(host)?.getAttribute("data-id")).toBe("readme");
    press(tabRow(host) as HTMLElement, "ArrowUp");
    await Promise.resolve();
    expect(tabRow(host)?.getAttribute("data-id")).toBe("index");
  });

  it("selects with Enter and Space and reports the id", async () => {
    const onSelect = vi.fn<(id: string) => void>();
    const host = renderView(() => <Tree items={ITEMS} onSelect={onSelect} />);
    press(tabRow(host) as HTMLElement, "Enter");
    press(tabRow(host) as HTMLElement, "ArrowDown");
    await Promise.resolve();
    press(tabRow(host) as HTMLElement, " ");
    expect(onSelect.mock.calls).toEqual([["src"], ["readme"]]);
  });

  it("lets the controlled expanded prop win over the item flag", () => {
    const onChange = vi.fn<(ids: string[]) => void>();
    const host = renderView(() => <Tree items={ITEMS} expanded={[]} onChange={onChange} />);
    expect(row(host, "docs")?.getAttribute("aria-expanded")).toBe("false");
    click(row(host, "docs") as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith(["docs"]);
    // Controlled and the host did not answer: nothing changes.
    expect(row(host, "docs")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("removes the tab stop and refuses presses when disabled", () => {
    const onSelect = vi.fn<(id: string) => void>();
    const host = renderView(() => <Tree items={ITEMS} disabled onSelect={onSelect} />);
    expect(tree(host).getAttribute("data-disabled")).toBe("");
    expect(tabRow(host)).toBeUndefined();
    click(row(host, "src") as HTMLElement);
    expect(onSelect).not.toHaveBeenCalled();
    expect(row(host, "src")?.getAttribute("aria-expanded")).toBe("false");
  });
});
