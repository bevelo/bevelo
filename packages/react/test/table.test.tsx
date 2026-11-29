// The React table, on the headless primitive: the markup, the sort cycle, the
// selection reports (including the older onSelectionChange name), the roving row
// cursor and the DOM focus the adapter moves, the empty state and the transition
// from no rows to rows (which must not change the hook order).

import { act, createElement } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { TableColumn, TableRow, TableSort } from "@ui-kit/core";
import { Table } from "../src/table";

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

const COLUMNS: readonly TableColumn[] = [
  { id: "name", header: "Name", sortable: true },
  { id: "stars", header: "Stars", kind: "number", sortable: true },
];
const ROWS: readonly TableRow[] = [
  { id: "a", cells: ["Alpha", "1"] },
  { id: "b", cells: ["Beta", "2"] },
  { id: "c", cells: ["Gamma", "3"], disabled: true },
  { id: "d", cells: ["Delta", "4"] },
];

const table = (host: ParentNode): HTMLTableElement => host.querySelector("table") as HTMLTableElement;
const bodyRows = (host: ParentNode): HTMLElement[] => [
  ...host.querySelectorAll<HTMLElement>("tbody tr[data-row]"),
];
const row = (host: ParentNode, id: string): HTMLElement | null =>
  host.querySelector<HTMLElement>('tbody tr[data-row="' + id + '"]');
const tabRow = (host: ParentNode): HTMLElement | undefined =>
  bodyRows(host).find((element) => element.getAttribute("tabindex") === "0");
const key = (target: Element, name: string, init: KeyboardEventInit = {}): boolean => {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init });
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

describe("React Table", () => {
  it("renders the header band and one cell per column per row", () => {
    const host = render(createElement(Table, { label: "Components", columns: COLUMNS, rows: ROWS }));
    expect(table(host).getAttribute("role")).toBe("table");
    expect(table(host).getAttribute("aria-label")).toBe("Components");
    const headers = [...host.querySelectorAll("thead th")];
    expect(headers.map((header) => header.textContent)).toEqual(["Name", "Stars"]);
    expect(bodyRows(host)).toHaveLength(4);
    const first = [...(row(host, "a")?.querySelectorAll("td") ?? [])];
    expect(first).toHaveLength(2);
    expect(first[0]?.textContent).toBe("Alpha");
    expect(first[1]?.getAttribute("data-column")).toBe("stars");
    expect(first[1]?.getAttribute("data-align")).toBe("end");
  });

  it("renders a caption and leaves the table unnamed without a label", () => {
    const host = render(
      createElement(Table, { caption: "Under test", columns: COLUMNS, rows: ROWS }),
    );
    expect(host.querySelector("caption")?.textContent).toBe("Under test");
    expect(table(host).hasAttribute("aria-label")).toBe(false);
  });

  it("becomes a grid when rows are selectable or activatable", () => {
    const selected = render(createElement(Table, { columns: COLUMNS, rows: ROWS, selection: "single" }));
    expect(table(selected).getAttribute("role")).toBe("grid");
    const multiple = render(
      createElement(Table, { columns: COLUMNS, rows: ROWS, selection: "multiple" }),
    );
    expect(table(multiple).getAttribute("aria-multiselectable")).toBe("true");
  });

  it("cycles the sort through onSortChange on click and on Enter", () => {
    const onSortChange = vi.fn<(sort: TableSort | undefined) => void>();
    const host = render(
      createElement(Table, { columns: COLUMNS, rows: ROWS, onSortChange }),
    );
    const button = host.querySelector<HTMLElement>('th[data-column="name"] button[data-sort]');
    expect(button?.getAttribute("type")).toBe("button");
    click(button as HTMLElement);
    expect(onSortChange).toHaveBeenLastCalledWith({ id: "name", direction: "asc" });

    rerender(
      createElement(Table, {
        columns: COLUMNS,
        rows: ROWS,
        sortedBy: "name",
        sortDirection: "asc",
        onSortChange,
      }),
    );
    expect(host.querySelector('th[data-column="name"]')?.getAttribute("aria-sort")).toBe("ascending");
    click(button as HTMLElement);
    expect(onSortChange).toHaveBeenLastCalledWith({ id: "name", direction: "desc" });

    rerender(
      createElement(Table, {
        columns: COLUMNS,
        rows: ROWS,
        sortedBy: "name",
        sortDirection: "desc",
        onSortChange,
      }),
    );
    expect(key(button as HTMLElement, "Enter")).toBe(true);
    expect(onSortChange).toHaveBeenLastCalledWith(undefined);
  });

  it("reports a selection through the older onSelectionChange name", () => {
    const onSelectionChange = vi.fn<(ids: string[]) => void>();
    const host = render(
      createElement(Table, {
        columns: COLUMNS,
        rows: ROWS,
        selection: "multiple",
        onSelectionChange,
      }),
    );
    const box = row(host, "b")?.querySelector<HTMLElement>("[data-row-selection]");
    expect(box?.getAttribute("aria-label")).toBe("Select Beta");
    click(box as HTMLElement);
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenLastCalledWith(["b"]);
  });

  it("selects every enabled row from the select-all control, skipping disabled ones", () => {
    const onSelectionChange = vi.fn<(ids: string[]) => void>();
    const host = render(
      createElement(Table, {
        columns: COLUMNS,
        rows: ROWS,
        selection: "multiple",
        onSelectionChange,
      }),
    );
    click(host.querySelector('thead th[data-selection] [role="checkbox"]') as HTMLElement);
    expect(onSelectionChange).toHaveBeenLastCalledWith(["a", "b", "d"]);
  });

  it("shows the select-all as mixed and checked from the host's selection", () => {
    const host = render(
      createElement(Table, { columns: COLUMNS, rows: ROWS, selection: "multiple", selected: ["a"] }),
    );
    const all = host.querySelector<HTMLElement>('thead [role="checkbox"]');
    expect(all?.getAttribute("aria-checked")).toBe("mixed");
    rerender(
      createElement(Table, {
        columns: COLUMNS,
        rows: ROWS,
        selection: "multiple",
        selected: ["a", "b", "d"],
      }),
    );
    expect(host.querySelector('thead [role="checkbox"]')?.getAttribute("aria-checked")).toBe("true");
  });

  it("moves the tab stop with the arrows and focuses the landed row", () => {
    const host = render(createElement(Table, { columns: COLUMNS, rows: ROWS }));
    expect(tabRow(host)?.getAttribute("data-row")).toBe("a");
    expect(key(tabRow(host) as HTMLElement, "ArrowDown")).toBe(true);
    expect(tabRow(host)?.getAttribute("data-row")).toBe("b");
    expect(document.activeElement).toBe(row(host, "b"));
    // c is disabled, so the next enabled row is d.
    key(tabRow(host) as HTMLElement, "ArrowDown");
    expect(tabRow(host)?.getAttribute("data-row")).toBe("d");
    expect(document.activeElement).toBe(row(host, "d"));
  });

  it("steps from a sort header into the first row with ArrowDown", () => {
    const host = render(createElement(Table, { columns: COLUMNS, rows: ROWS }));
    const button = host.querySelector<HTMLElement>('th[data-column="name"] button[data-sort]');
    key(button as HTMLElement, "ArrowDown");
    expect(tabRow(host)?.getAttribute("data-row")).toBe("a");
    expect(document.activeElement).toBe(row(host, "a"));
  });

  it("selects with Space and activates with Enter", () => {
    const onSelectionChange = vi.fn<(ids: string[]) => void>();
    const onActivate = vi.fn<(id: string) => void>();
    const host = render(
      createElement(Table, {
        columns: COLUMNS,
        rows: ROWS,
        selection: "single",
        onSelectionChange,
        onActivate,
      }),
    );
    key(tabRow(host) as HTMLElement, " ");
    expect(onSelectionChange).toHaveBeenLastCalledWith(["a"]);
    key(tabRow(host) as HTMLElement, "Enter");
    expect(onActivate).toHaveBeenLastCalledWith("a");
  });

  it("renders a role=status cell and an ordinary table when there are no rows", () => {
    const host = render(
      createElement(Table, { columns: COLUMNS, rows: [], emptyLabel: "Nothing here" }),
    );
    const status = host.querySelector<HTMLElement>('tbody [role="status"]');
    expect(status?.textContent).toBe("Nothing here");
    expect(status?.getAttribute("colspan")).toBe("2");
    expect(table(host).hasAttribute("data-empty")).toBe(true);
  });

  it("renders rows after an empty pass without changing the hook order", () => {
    const host = render(createElement(Table, { columns: COLUMNS, rows: [] }));
    expect(bodyRows(host)).toHaveLength(0);
    rerender(createElement(Table, { columns: COLUMNS, rows: ROWS }));
    expect(bodyRows(host)).toHaveLength(4);
    expect(row(host, "a")?.querySelector("td")?.textContent).toBe("Alpha");
  });

  it("renders a cell built by column.cell and keeps a control's own press", () => {
    const presses: string[] = [];
    const columns: readonly TableColumn[] = [
      { id: "name", header: "Name" },
      {
        id: "actions",
        header: "Actions",
        cell: (entry) => [
          {
            tag: "button",
            attrs: { type: "button", "data-delete": entry.id },
            on: { click: () => presses.push(entry.id) },
          },
        ],
      },
    ];
    const host = render(createElement(Table, { columns, rows: ROWS.slice(0, 1) }));
    const button = host.querySelector<HTMLElement>('button[data-delete="a"]');
    act(() => {
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(presses).toEqual(["a"]);
    // The press belonged to the button, so the row cursor did not move.
    expect(tabRow(host)?.getAttribute("data-row")).toBe("a");
  });

  it("renders the composition parts", () => {
    const host = render(
      createElement(
        Table as never,
        { columns: COLUMNS, rows: ROWS, label: "Composed" },
      ),
    );
    expect(host.querySelector('thead[data-part="head"]')).not.toBeNull();
    expect(host.querySelector('tbody[data-part="body"]')).not.toBeNull();
  });
});
