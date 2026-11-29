// The React tree-grid, on the headless primitive: the tree rows under a column
// header, the first column's twisty and label, the controlled expansion and
// selection, the keyboard, the empty state and the fallback column.

import { act, createElement } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { TreeGridColumn, TreeItem } from "@ui-kit/core";
import { TreeGrid } from "../src/tree-grid";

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
const twisty = (host: ParentNode, id: string): HTMLElement =>
  row(host, id)?.querySelector<HTMLElement>("button[data-toggle]") as HTMLElement;

describe("React TreeGrid", () => {
  it("renders a treegrid with a static header row and the visible rows", () => {
    const host = render(createElement(TreeGrid, { columns: COLUMNS, items: ITEMS }));
    expect(table(host).getAttribute("role")).toBe("treegrid");
    const headers = [...host.querySelectorAll("thead th")];
    expect(headers).toHaveLength(2);
    expect(headers.map((header) => header.textContent)).toEqual(["Name", "Type"]);
    expect(headers[0]?.getAttribute("role")).toBe("columnheader");
    expect(host.querySelector("th[aria-sort]")).toBeNull();
    expect(rows(host).map((element) => element.getAttribute("data-id"))).toEqual([
      "src",
      "readme",
      "docs",
      "guide",
    ]);
  });

  it("puts the tree control and label in the first column and a cell after it", () => {
    const host = render(createElement(TreeGrid, { columns: COLUMNS, items: ITEMS }));
    expect(cell(host, "src", "name")?.textContent).toBe("src");
    expect(cell(host, "src", "type")?.textContent).toBe("folder");
    expect(row(host, "src")?.querySelector("button[data-toggle]")).not.toBeNull();
    expect(row(host, "readme")?.querySelector("button[data-toggle]")).toBeNull();
    expect(row(host, "readme")?.querySelector("[data-toggle-placeholder]")).not.toBeNull();
  });

  it("renders the caption and the accessible name", () => {
    const host = render(
      createElement(TreeGrid, { columns: COLUMNS, items: ITEMS, caption: "Project files", label: "Files" }),
    );
    expect(host.querySelector("caption")?.textContent).toBe("Project files");
    expect(table(host).getAttribute("aria-label")).toBe("Files");
  });

  it("expands and collapses through the twisty without selecting the row", () => {
    const onExpandedChange = vi.fn<(ids: string[]) => void>();
    const onChange = vi.fn<(ids: string[]) => void>();
    const host = render(
      createElement(TreeGrid, {
        columns: COLUMNS,
        items: ITEMS,
        selection: "multiple",
        onExpandedChange,
        onChange,
      }),
    );
    click(twisty(host, "src"));
    expect(row(host, "src")?.getAttribute("aria-expanded")).toBe("true");
    expect(onExpandedChange).toHaveBeenLastCalledWith(["docs", "src"]);
    expect(onChange).not.toHaveBeenCalled();
    click(twisty(host, "src"));
    expect(row(host, "index")).toBeNull();
  });

  it("toggles the selection with Space in multiple mode", () => {
    const onChange = vi.fn<(ids: string[]) => void>();
    const host = render(
      createElement(TreeGrid, { columns: COLUMNS, items: ITEMS, selection: "multiple", onChange }),
    );
    press(tabRow(host) as HTMLElement, " ");
    expect(onChange).toHaveBeenLastCalledWith(["src"]);
    expect(row(host, "src")?.getAttribute("aria-selected")).toBe("true");
    press(tabRow(host) as HTMLElement, " ");
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("opens a parent with Enter and chooses a leaf with Enter", () => {
    const onChange = vi.fn<(ids: string[]) => void>();
    const host = render(
      createElement(TreeGrid, { columns: COLUMNS, items: ITEMS, selection: "single", onChange }),
    );
    press(tabRow(host) as HTMLElement, "Enter");
    expect(row(host, "src")?.getAttribute("aria-expanded")).toBe("true");
    expect(onChange).not.toHaveBeenCalled();
    press(tabRow(host) as HTMLElement, "End");
    expect(tabRow(host)?.getAttribute("data-id")).toBe("guide");
    press(tabRow(host) as HTMLElement, "Enter");
    expect(onChange).toHaveBeenLastCalledWith(["guide"]);
  });

  it("moves down and up over the visible rows and focuses the landed row", () => {
    const host = render(createElement(TreeGrid, { columns: COLUMNS, items: ITEMS, defaultExpanded: ["src"] }));
    press(tabRow(host) as HTMLElement, "ArrowDown");
    expect(tabRow(host)?.getAttribute("data-id")).toBe("index");
    expect(document.activeElement).toBe(row(host, "index"));
    press(tabRow(host) as HTMLElement, "ArrowDown");
    // util.ts is disabled.
    expect(tabRow(host)?.getAttribute("data-id")).toBe("readme");
    press(tabRow(host) as HTMLElement, "ArrowUp");
    expect(tabRow(host)?.getAttribute("data-id")).toBe("index");
  });

  it("lets the controlled expanded prop win over the item flag", () => {
    const onExpandedChange = vi.fn<(ids: string[]) => void>();
    const host = render(
      createElement(TreeGrid, { columns: COLUMNS, items: ITEMS, expanded: [], onExpandedChange }),
    );
    expect(row(host, "docs")?.getAttribute("aria-expanded")).toBe("false");
    click(twisty(host, "docs"));
    expect(onExpandedChange).toHaveBeenLastCalledWith(["docs"]);
    expect(row(host, "docs")?.getAttribute("aria-expanded")).toBe("false");
    rerender(
      createElement(TreeGrid, {
        columns: COLUMNS,
        items: ITEMS,
        expanded: ["docs"],
        onExpandedChange,
      }),
    );
    expect(row(host, "docs")?.getAttribute("aria-expanded")).toBe("true");
    expect(row(host, "guide")).not.toBeNull();
  });

  it("renders the empty state and the fallback column", () => {
    const empty = render(
      createElement(TreeGrid, { columns: COLUMNS, items: [], emptyLabel: "No files" }),
    );
    expect(empty.querySelector('[role="status"]')?.textContent).toBe("No files");
    expect(rows(empty)).toHaveLength(0);

    const fallback = render(createElement(TreeGrid, { columns: [], items: ITEMS }));
    expect(fallback.querySelectorAll("thead th")).toHaveLength(1);
    expect(fallback.querySelector('th[data-column="label"]')).not.toBeNull();
  });

  it("carries kind, alignment and width from the column onto the header", () => {
    const columns: readonly TreeGridColumn[] = [
      { id: "name", header: "Name" },
      { id: "size", header: "Size", kind: "number", align: "right", width: 80 },
    ];
    const host = render(createElement(TreeGrid, { columns, items: ITEMS }));
    const size = host.querySelector<HTMLElement>('th[data-column="size"]');
    expect(size?.getAttribute("data-kind")).toBe("number");
    expect(size?.getAttribute("data-align")).toBe("right");
    expect(size?.getAttribute("style")).toContain("width: 80px");
  });
});
