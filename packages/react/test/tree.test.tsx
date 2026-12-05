// The React tree, on the headless primitive: the flat row run, the expansion
// reports, the controlled expanded
// prop, the roving cursor and the DOM focus the adapter moves, and the disabled
// guard.

import { act, createElement } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { TreeItem } from "@bevelo/core";
import { Tree, createTreeController } from "../src/tree";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot> | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function render(node: ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

function rerender(node: ReactElement): void {
  act(() => {
    root?.render(node);
  });
}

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
  act(() => {
    target.dispatchEvent(event);
  });
  return event.defaultPrevented;
};
const click = (target: Element): void => {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
};

describe("React Tree", () => {
  it("renders a labelled tree of visible rows with levels and one tab stop", () => {
    const host = render(createElement(Tree, { items: ITEMS, label: "Files" }));
    expect(tree(host).tagName).toBe("UL");
    expect(tree(host).getAttribute("aria-label")).toBe("Files");
    expect(rows(host)).toHaveLength(4);
    expect(row(host, "src")?.getAttribute("aria-level")).toBe("1");
    expect(row(host, "guide")?.getAttribute("aria-level")).toBe("2");
    expect(row(host, "guide")?.getAttribute("data-level")).toBe("2");
    expect(rows(host).filter((element) => element.getAttribute("tabindex") === "0")).toHaveLength(1);
    expect(tabRow(host)?.getAttribute("data-id")).toBe("src");
  });

  it("marks only branches with an expansion state and renders the twisty there", () => {
    const host = render(createElement(Tree, { items: ITEMS }));
    expect(row(host, "src")?.getAttribute("aria-expanded")).toBe("false");
    expect(row(host, "docs")?.getAttribute("aria-expanded")).toBe("true");
    expect(row(host, "readme")?.hasAttribute("aria-expanded")).toBe(false);
    expect(row(host, "src")?.querySelector('[data-part="indicator"]')?.textContent).toBe("\u25B8");
    expect(row(host, "readme")?.querySelector('[data-part="indicator"]')).toBeNull();
    expect(row(host, "readme")?.querySelector('[data-part="label"]')?.textContent).toBe("README.md");
  });

  it("indents a level by the indent prop", () => {
    const host = render(createElement(Tree, { items: ITEMS }));
    expect(row(host, "src")?.getAttribute("style")).toContain("padding-left: 0px");
    expect(row(host, "guide")?.getAttribute("style")).toContain("padding-left: 16px");
    rerender(createElement(Tree, { items: ITEMS, indent: 24 }));
    expect(row(host, "guide")?.getAttribute("style")).toContain("padding-left: 24px");
  });

  it("expands on a click and selects in the same press", () => {
    const onChange = vi.fn<(ids: string[]) => void>();
    const onSelect = vi.fn<(id: string) => void>();
    const host = render(createElement(Tree, { items: ITEMS, onChange, onSelect }));
    click(row(host, "src") as HTMLElement);
    expect(row(host, "src")?.getAttribute("aria-expanded")).toBe("true");
    expect(row(host, "index")).not.toBeNull();
    expect(onChange).toHaveBeenLastCalledWith(["docs", "src"], expect.anything());
    expect(onSelect).toHaveBeenLastCalledWith("src");
    expect(document.activeElement).toBe(row(host, "src"));
  });

  it("expands a collapsed parent with ArrowRight and moves into it on the second press", () => {
    const host = render(createElement(Tree, { items: ITEMS }));
    press(tabRow(host) as HTMLElement, "ArrowRight");
    expect(row(host, "src")?.getAttribute("aria-expanded")).toBe("true");
    press(tabRow(host) as HTMLElement, "ArrowRight");
    expect(tabRow(host)?.getAttribute("data-id")).toBe("index");
    expect(document.activeElement).toBe(row(host, "index"));
  });

  it("moves down and up with the arrows, skipping disabled rows", () => {
    const host = render(createElement(Tree, { items: ITEMS, defaultExpanded: ["src"] }));
    press(tabRow(host) as HTMLElement, "ArrowDown");
    expect(tabRow(host)?.getAttribute("data-id")).toBe("index");
    press(tabRow(host) as HTMLElement, "ArrowDown");
    // util.ts is disabled, so the next enabled row is readme.
    expect(tabRow(host)?.getAttribute("data-id")).toBe("readme");
    press(tabRow(host) as HTMLElement, "ArrowUp");
    expect(tabRow(host)?.getAttribute("data-id")).toBe("index");
  });

  it("selects with Enter and Space and reports the id", () => {
    const onSelect = vi.fn<(id: string) => void>();
    const host = render(createElement(Tree, { items: ITEMS, onSelect }));
    press(tabRow(host) as HTMLElement, "Enter");
    press(tabRow(host) as HTMLElement, "ArrowDown");
    press(tabRow(host) as HTMLElement, " ");
    expect(onSelect.mock.calls).toEqual([["src"], ["readme"]]);
  });

  it("finds a row by its first letter and moves focus there", () => {
    const host = render(createElement(Tree, { items: ITEMS }));
    press(tabRow(host) as HTMLElement, "r");
    expect(tabRow(host)?.getAttribute("data-id")).toBe("readme");
    expect(document.activeElement).toBe(row(host, "readme"));
  });

  it("lets the controlled expanded prop win over the item flag", () => {
    const onChange = vi.fn<(ids: string[]) => void>();
    const host = render(createElement(Tree, { items: ITEMS, expanded: [], onChange }));
    expect(row(host, "docs")?.getAttribute("aria-expanded")).toBe("false");
    click(row(host, "docs") as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith(["docs"], expect.anything());
    expect(row(host, "docs")?.getAttribute("aria-expanded")).toBe("false");
    rerender(createElement(Tree, { items: ITEMS, expanded: ["docs"], onChange }));
    expect(row(host, "docs")?.getAttribute("aria-expanded")).toBe("true");
    expect(row(host, "guide")).not.toBeNull();
  });

  it("shows the host's selection on every row", () => {
    const host = render(createElement(Tree, { items: ITEMS, selected: "readme" }));
    expect(row(host, "readme")?.getAttribute("aria-selected")).toBe("true");
    expect(row(host, "src")?.getAttribute("aria-selected")).toBe("false");
  });

  it("removes the tab stop and refuses keys and presses when disabled", () => {
    const onSelect = vi.fn<(id: string) => void>();
    const host = render(createElement(Tree, { items: ITEMS, disabled: true, onSelect }));
    expect(tree(host).getAttribute("data-disabled")).toBe("");
    expect(tabRow(host)).toBeUndefined();
    click(row(host, "src") as HTMLElement);
    expect(onSelect).not.toHaveBeenCalled();
    expect(row(host, "src")?.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("React Tree data path capabilities", () => {
  const selectedIds = (host: ParentNode): string[] =>
    rows(host)
      .filter((element) => element.getAttribute("aria-selected") === "true")
      .map((element) => element.dataset["id"] ?? "");

  it("expands every branch through the controller while uncontrolled", () => {
    const controller = createTreeController();
    const host = render(createElement(Tree, { items: ITEMS, controller }));
    expect(row(host, "index")).toBeNull();
    act(() => controller.expandAll());
    expect(row(host, "index")).not.toBeNull();
    expect(row(host, "guide")).not.toBeNull();
    act(() => controller.collapseAll());
    expect(row(host, "guide")).toBeNull();
    act(() => controller.reveal("index"));
    expect(row(host, "index")).not.toBeNull();
    expect(document.activeElement).toBe(row(host, "index"));
  });

  it("toggles several selections in multiple mode", () => {
    const onSelect = vi.fn<(id: string) => void>();
    const host = render(createElement(Tree, { items: ITEMS, mode: "multiple", onSelect }));
    click(row(host, "readme") as HTMLElement);
    click(row(host, "docs") as HTMLElement);
    expect(selectedIds(host)).toEqual(["readme", "docs"]);
    click(row(host, "readme") as HTMLElement);
    expect(selectedIds(host)).toEqual(["docs"]);
    expect(onSelect).toHaveBeenCalledTimes(3);
  });

  it("reports actions without selecting in none mode", () => {
    const onAction = vi.fn();
    const onSelect = vi.fn();
    const host = render(createElement(Tree, { items: ITEMS, mode: "none", onAction, onSelect }));
    click(row(host, "readme") as HTMLElement);
    expect(onAction).toHaveBeenCalledWith("readme", expect.anything());
    expect(onSelect).not.toHaveBeenCalled();
    expect(selectedIds(host)).toEqual([]);
  });

  it("checks rows through their checkboxes", () => {
    const onCheckedChange = vi.fn<(ids: string[]) => void>();
    const host = render(
      createElement(Tree, { items: ITEMS, checkboxes: true, defaultChecked: ["readme"], onCheckedChange }),
    );
    const box = (id: string) =>
      row(host, id)?.querySelector<HTMLInputElement>('[data-slot="tree-checkbox"]') ?? null;
    expect(box("readme")?.checked).toBe(true);
    act(() => box("src")?.click());
    expect(onCheckedChange).toHaveBeenLastCalledWith(["readme", "src"], expect.anything());
    expect(box("src")?.checked).toBe(true);
    expect(row(host, "src")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("loads children when a branch opens and marks a failed load", async () => {
    let fail = false;
    const loadChildren = vi.fn(async () => {
      if (fail) throw new Error("offline");
    });
    const host = render(createElement(Tree, { items: ITEMS, loadChildren }));
    click(row(host, "src") as HTMLElement);
    expect(loadChildren).toHaveBeenCalledWith("src", expect.objectContaining({ signal: expect.anything() }));
    expect(row(host, "src")?.getAttribute("aria-busy")).toBe("true");
    await act(async () => {});
    expect(row(host, "src")?.hasAttribute("aria-busy")).toBe(false);
    fail = true;
    click(row(host, "src") as HTMLElement);
    click(row(host, "src") as HTMLElement);
    await act(async () => {});
    expect(
      row(host, "src")?.querySelector('[data-part="indicator"]')?.hasAttribute("data-failed"),
    ).toBe(true);
  });
});
