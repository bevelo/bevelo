// The Solid tree-grid, on the headless primitive: the tree rows under a column
// header, the first column's twisty and label, the cell seam, the controlled
// expansion and selection, the keyboard and the empty state.

import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import type { TreeGridColumn, TreeItem } from "@ui-kit/core";
import { TreeGrid } from "../src/tree-grid";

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

const KINDS: Readonly<Record<string, string>> = {
  src: "folder",
  index: "file",
  util: "file",
  readme: "file",
  docs: "folder",
  guide: "file",
};

const COLUMNS: readonly TreeGridColumn[] = [
  { id: "name", header: "Name" },
  { id: "type", header: "Type", cell: (item) => KINDS[item.id] ?? "" },
];

const table = (host: ParentNode): HTMLTableElement => host.querySelector("table") as HTMLTableElement;
const rows = (host: ParentNode): HTMLElement[] => [
  ...host.querySelectorAll<HTMLElement>('tbody tr[role="row"][data-id]'),
];
const row = (host: ParentNode, id: string): HTMLElement | null =>
  host.querySelector<HTMLElement>('[data-id="' + id + '"]');
const cell = (host: ParentNode, id: string, column: string): HTMLElement | null =>
  row(host, id)?.querySelector<HTMLElement>('td[data-column="' + column + '"]') ?? null;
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
const twisty = (host: ParentNode, id: string): HTMLElement =>
  row(host, id)?.querySelector<HTMLElement>("button[data-toggle]") as HTMLElement;

describe("Solid TreeGrid", () => {
  it("renders a treegrid with a static header row and the visible rows", () => {
    const host = renderView(() => <TreeGrid columns={COLUMNS} items={ITEMS} />);
    expect(table(host).getAttribute("role")).toBe("treegrid");
    const headers = [...host.querySelectorAll("thead th")];
    expect(headers.map((header) => header.textContent)).toEqual(["Name", "Type"]);
    expect(host.querySelector("th[aria-sort]")).toBeNull();
    expect(rows(host).map((element) => element.getAttribute("data-id"))).toEqual([
      "src",
      "readme",
      "docs",
      "guide",
    ]);
  });

  it("renders the tree control and label in the first column and the cell seam after it", () => {
    const host = renderView(() => <TreeGrid columns={COLUMNS} items={ITEMS} />);
    expect(cell(host, "src", "name")?.textContent).toBe("src");
    expect(cell(host, "src", "type")?.textContent).toBe("folder");
    expect(row(host, "src")?.querySelector("button[data-toggle]")).not.toBeNull();
    expect(row(host, "readme")?.querySelector("button[data-toggle]")).toBeNull();
    expect(row(host, "readme")?.querySelector("[data-toggle-placeholder]")).not.toBeNull();
  });

  it("expands through the twisty without selecting the row", () => {
    const onExpandedChange = vi.fn<(ids: string[]) => void>();
    const onChange = vi.fn<(ids: string[]) => void>();
    const host = renderView(() => (
      <TreeGrid
        columns={COLUMNS}
        items={ITEMS}
        selection="multiple"
        onExpandedChange={onExpandedChange}
        onChange={onChange}
      />
    ));
    click(twisty(host, "src"));
    expect(row(host, "src")?.getAttribute("aria-expanded")).toBe("true");
    expect(onExpandedChange).toHaveBeenLastCalledWith(["docs", "src"]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("toggles the selection with Space in multiple mode", () => {
    const onChange = vi.fn<(ids: string[]) => void>();
    const host = renderView(() => (
      <TreeGrid columns={COLUMNS} items={ITEMS} selection="multiple" onChange={onChange} />
    ));
    press(tabRow(host) as HTMLElement, " ");
    expect(onChange).toHaveBeenLastCalledWith(["src"]);
    expect(row(host, "src")?.getAttribute("aria-selected")).toBe("true");
  });

  it("moves down over the visible rows and focuses the landed row", async () => {
    const host = renderView(() => (
      <TreeGrid columns={COLUMNS} items={ITEMS} defaultExpanded={["src"]} />
    ));
    press(tabRow(host) as HTMLElement, "ArrowDown");
    await Promise.resolve();
    expect(tabRow(host)?.getAttribute("data-id")).toBe("index");
    expect(document.activeElement).toBe(row(host, "index"));
    press(tabRow(host) as HTMLElement, "ArrowDown");
    await Promise.resolve();
    // util.ts is disabled.
    expect(tabRow(host)?.getAttribute("data-id")).toBe("readme");
  });

  it("lets the controlled expanded prop win over the item flag", () => {
    const onExpandedChange = vi.fn<(ids: string[]) => void>();
    const host = renderView(() => (
      <TreeGrid columns={COLUMNS} items={ITEMS} expanded={[]} onExpandedChange={onExpandedChange} />
    ));
    expect(row(host, "docs")?.getAttribute("aria-expanded")).toBe("false");
    click(twisty(host, "docs"));
    expect(onExpandedChange).toHaveBeenLastCalledWith(["docs"]);
    expect(row(host, "docs")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("renders the empty state with role=status", () => {
    const host = renderView(() => (
      <TreeGrid columns={COLUMNS} items={[]} emptyLabel="No files" />
    ));
    expect(rows(host)).toHaveLength(0);
    expect(host.querySelector('[role="status"]')?.textContent).toBe("No files");
  });
});
