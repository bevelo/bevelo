// The Solid table, on the headless primitive: the markup, the sort cycle, the
// selection reports through the older onSelectionChange name, the roving cursor
// and the DOM focus the adapter moves, and the empty state.

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { TableColumn, TableRow, TableSort } from "@bevelo/core";
import { Table } from "../src/table";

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
  target.dispatchEvent(event);
  return event.defaultPrevented;
};
const click = (target: Element): void => {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
};

describe("Solid Table", () => {
  it("renders the header band and one cell per column per row", () => {
    const host = renderView(() => (
      <Table label="Components" columns={COLUMNS} rows={ROWS} />
    ));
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
    const host = renderView(() => (
      <Table columns={COLUMNS} rows={ROWS} onSortChange={onSortChange} />
    ));
    const button = host.querySelector<HTMLElement>('th[data-column="name"] button[data-sort]');
    click(button as HTMLElement);
    expect(onSortChange).toHaveBeenLastCalledWith({ id: "name", direction: "asc" });
  });

  it("reports a selection through onSelectionChange", () => {
    const onSelectionChange = vi.fn<(ids: string[]) => void>();
    const host = renderView(() => (
      <Table columns={COLUMNS} rows={ROWS} selection="multiple" onSelectionChange={onSelectionChange} />
    ));
    const box = row(host, "b")?.querySelector<HTMLElement>("[data-row-selection]");
    expect(box?.getAttribute("aria-label")).toBe("Select Beta");
    click(box as HTMLElement);
    expect(onSelectionChange).toHaveBeenLastCalledWith(["b"]);
  });

  it("selects every enabled row from the select-all control", () => {
    const onSelectionChange = vi.fn<(ids: string[]) => void>();
    const host = renderView(() => (
      <Table columns={COLUMNS} rows={ROWS} selection="multiple" onSelectionChange={onSelectionChange} />
    ));
    click(host.querySelector('thead th[data-selection] [role="checkbox"]') as HTMLElement);
    expect(onSelectionChange).toHaveBeenLastCalledWith(["a", "b", "d"]);
  });

  it("moves the tab stop with the arrows and focuses the landed row", async () => {
    const host = renderView(() => <Table columns={COLUMNS} rows={ROWS} />);
    expect(tabRow(host)?.getAttribute("data-row")).toBe("a");
    expect(key(tabRow(host) as HTMLElement, "ArrowDown")).toBe(true);
    await Promise.resolve();
    expect(tabRow(host)?.getAttribute("data-row")).toBe("b");
    expect(document.activeElement).toBe(row(host, "b"));
    // c is disabled, so the next enabled row is d.
    key(tabRow(host) as HTMLElement, "ArrowDown");
    await Promise.resolve();
    expect(tabRow(host)?.getAttribute("data-row")).toBe("d");
    expect(document.activeElement).toBe(row(host, "d"));
  });

  it("renders a role=status cell when there are no rows, then follows a row list", async () => {
    const [rows, setRows] = createSignal<readonly TableRow[]>([]);
    const host = renderView(() => <Table columns={COLUMNS} rows={rows()} emptyLabel="Nothing here" />);
    expect(host.querySelector('tbody [role="status"]')?.textContent).toBe("Nothing here");
    setRows(ROWS);
    await Promise.resolve();
    expect(bodyRows(host)).toHaveLength(4);
    expect(row(host, "a")?.querySelector("td")?.textContent).toBe("Alpha");
  });

  it("renders a cell built by column.cell with a working listener", async () => {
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
    const host = renderView(() => <Table columns={columns} rows={ROWS.slice(0, 1)} />);
    const button = host.querySelector<HTMLElement>('button[data-delete="a"]');
    click(button as HTMLElement);
    await Promise.resolve();
    expect(presses).toEqual(["a"]);
    expect(tabRow(host)?.getAttribute("data-row")).toBe("a");
  });
});
