// The table's grid keyboard contract in svelte: rows render from part props,
// but DOM focus must follow the primitive's cursor after its key handler has
// accepted the move. That ordering is the behavior this suite locks down.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Table from "../src/table.svelte";
import type { TableColumn, TableRow, TableSort } from "@bevelo/core";

const apps: Array<Record<string, never>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

function mountTable(props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Table, { target, props }) as never);
  flushSync();
  return target;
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
  host.querySelector<HTMLElement>(`tbody tr[data-row="${id}"]`);
const tabRow = (host: ParentNode): HTMLElement | undefined =>
  bodyRows(host).find((element) => element.getAttribute("tabindex") === "0");
const key = (target: Element, name: string): boolean => {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  flushSync();
  return event.defaultPrevented;
};
const click = (target: Element): void => {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};

describe("svelte table", () => {
  it("renders the header band and one cell per column per row", () => {
    const host = mountTable({ label: "Components", columns: COLUMNS, rows: ROWS });
    expect(table(host).getAttribute("role")).toBe("table");
    expect(table(host).getAttribute("aria-label")).toBe("Components");
    const headers = [...host.querySelectorAll("thead th")];
    expect(headers.map((header) => header.textContent)).toEqual(["Name", "Stars"]);
    expect(bodyRows(host)).toHaveLength(4);
    const first = [...(row(host, "a")?.querySelectorAll("td") ?? [])];
    expect(first[0]?.textContent).toBe("Alpha");
    expect(first[1]?.getAttribute("data-column")).toBe("stars");
    expect(first[1]?.getAttribute("data-align")).toBe("end");
  });

  it("cycles the sort on click and reports it", () => {
    const onSortChange = vi.fn<(sort: TableSort | undefined) => void>();
    const host = mountTable({ columns: COLUMNS, rows: ROWS, onSortChange });
    const button = host.querySelector<HTMLElement>('th[data-column="name"] button[data-sort]');
    click(button as HTMLElement);
    expect(onSortChange).toHaveBeenLastCalledWith({ id: "name", direction: "asc" });
    click(button as HTMLElement);
    expect(onSortChange).toHaveBeenLastCalledWith({ id: "name", direction: "desc" });
  });

  it("reports row selection and select-all without disabled rows", () => {
    const onSelectionChange = vi.fn<(ids: string[]) => void>();
    const host = mountTable({ columns: COLUMNS, rows: ROWS, selection: "multiple", onSelectionChange });
    const box = row(host, "b")?.querySelector<HTMLElement>("[data-row-selection]");
    expect(box?.getAttribute("aria-label")).toBe("Select Beta");
    click(box as HTMLElement);
    expect(onSelectionChange).toHaveBeenLastCalledWith(["b"]);

    click(host.querySelector('thead th[data-selection] [role="checkbox"]') as HTMLElement);
    expect(onSelectionChange).toHaveBeenLastCalledWith(["a", "b", "d"]);
  });

  it("moves the tab stop with arrows and focuses the landed row", () => {
    const host = mountTable({ columns: COLUMNS, rows: ROWS });
    expect(tabRow(host)?.getAttribute("data-row")).toBe("a");
    expect(key(tabRow(host) as HTMLElement, "ArrowDown")).toBe(true);
    expect(tabRow(host)?.getAttribute("data-row")).toBe("b");
    expect(document.activeElement).toBe(row(host, "b"));

    key(tabRow(host) as HTMLElement, "ArrowDown");
    expect(tabRow(host)?.getAttribute("data-row")).toBe("d");
    expect(document.activeElement).toBe(row(host, "d"));
  });

  it("renders the empty state as a status cell", () => {
    const host = mountTable({ columns: COLUMNS, rows: [], emptyLabel: "Nothing here" });
    expect(host.querySelector('tbody [role="status"]')?.textContent).toBe("Nothing here");
  });

  it("renders a cell built by column.cell with a working listener", () => {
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
    const host = mountTable({ columns, rows: ROWS.slice(0, 1) });
    const button = host.querySelector<HTMLElement>('button[data-delete="a"]');
    click(button as HTMLElement);
    expect(presses).toEqual(["a"]);
    expect(tabRow(host)?.getAttribute("data-row")).toBe("a");
  });
});
