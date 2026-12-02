import { useState } from "react";
import { Table } from "@bevelo/react";
import type { Child, TableColumn, TableRow, TableSort } from "@bevelo/core";
import type { ComponentDoc } from "../types";

/** The host's data; the table only ever sees rows derived from it. */
interface Invoice {
  readonly id: string;
  readonly name: string;
  readonly amount: number;
  readonly date: string;
}

const invoices: readonly Invoice[] = [
  { id: "inv-1", name: "Ada Lovelace", amount: 1240, date: "2026-03-04" },
  { id: "inv-2", name: "Grace Hopper", amount: 980, date: "2026-02-18" },
  { id: "inv-3", name: "Katherine Johnson", amount: 1610, date: "2026-03-21" },
  { id: "inv-4", name: "Alan Turing", amount: 720, date: "2026-01-30" },
];

const formatAmount = (amount: number): string => "£" + amount.toFixed(2);

/**
 * The fields the sortable columns map to. The table reports a column id and a
 * direction; turning that into an order is the host's work, which is the point
 * of the split: a server can answer the same report.
 */
const fieldOf: Record<string, keyof Invoice> = {
  name: "name",
  amount: "amount",
  date: "date",
};

function ordered(sort: TableSort | undefined): readonly Invoice[] {
  if (sort === undefined) {
    return invoices;
  }
  const field = fieldOf[sort.id] ?? "name";
  const direction = sort.direction === "desc" ? -1 : 1;
  return [...invoices].sort((left, right) => {
    const a = left[field];
    const b = right[field];
    const result = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
    return result * direction;
  });
}

const invoiceColumns: readonly TableColumn[] = [
  { id: "name", header: "Customer", sortable: true, width: 220 },
  { id: "amount", header: "Amount", kind: "number", sortable: true, width: 120 },
  { id: "date", header: "Issued", kind: "date", sortable: true, width: 130 },
];

function invoiceRows(list: readonly Invoice[], removed: readonly string[] = []): readonly TableRow[] {
  return list
    .filter((invoice) => !removed.includes(invoice.id))
    .map((invoice) => ({
      id: invoice.id,
      cells: [invoice.name, formatAmount(invoice.amount), invoice.date],
    }));
}

const emptyColumns: readonly TableColumn[] = [
  { id: "name", header: "Customer", width: 220 },
  { id: "amount", header: "Amount", kind: "number", width: 120 },
];

export const doc: ComponentDoc = {
  name: "table",
  title: "Table",
  description:
    "A table of the host's rows in typed columns: a sortable header, selection, and one roving tab stop for the keyboard. The table sorts nothing and owns no selection of its own — it reports what the next press asks for and renders what the host passes back, so a server round trip can sit behind either.",
  spec: "APG: Grid (row selection)",
  keyboard: [
    {
      keys: "Enter Space",
      does: "On a sortable column header button: cycles the sort asc, desc, none and reports it through onSortChange.",
    },
    {
      keys: "ArrowDown",
      does: "On a column header button: moves focus to the first enabled row, so the header is a way into the data.",
    },
    {
      keys: "ArrowDown",
      does: "On a row: moves to the next enabled row, skipping disabled ones and clamping at the end.",
    },
    {
      keys: "ArrowUp",
      does: "On a row: moves to the previous enabled row, clamping at the start.",
    },
    { keys: "Home", does: "Moves to the first enabled row." },
    { keys: "End", does: "Moves to the last enabled row." },
    { keys: "PageDown", does: "Moves ten enabled rows down, clamping at the last." },
    { keys: "PageUp", does: "Moves ten enabled rows up, clamping at the first." },
    {
      keys: "Space",
      does: "Toggles the focused row in multiple selection, or selects it in single selection.",
    },
    {
      keys: "Enter",
      does: "Reports the focused row through onActivate, the same report a double click makes.",
    },
    {
      keys: "mod+a",
      does: "In multiple selection, selects every enabled row or clears them — the select-all checkbox only answers a pointer, so this is its keyboard path.",
    },
  ],
  notes: [
    "Sorting is reported, never performed: a press on a sortable header reports the sort it wants, and aria-sort is written from sortedBy and sortDirection. A table that showed aria-sort without being reordered by the host would be announcing an order it does not have.",
    "Selection is the host's too. selected is what renders, onSelectionChange is what the next press asks for, and the ids arrive in row order — including the ids the host selected that are not on screen.",
    "The select-all checkbox is derived from the enabled rows only: a disabled row is never selected by it, and a selection the host already had on a disabled row survives both select-all and clear-all. In single selection the checkbox renders unavailable rather than producing several ids for a single-select host.",
    "The row is both the selection target and the activation target, so the table renders role=grid. A table with selection=\"none\" and no onActivate has no interactive rows, so it stays role=table and keeps screen reader table navigation.",
    "A control inside a cell keeps its own press: clicking a button in an actions column does not move the row cursor, and a double click on it does not activate the row.",
    "A disabled row is announced, is skipped by arrow keys, and cannot be selected or activated. If every row is disabled the table has no tab stop at all.",
    "An empty table still renders the header and a role=status cell with emptyLabel, so the absence of rows is announced instead of being an empty region.",
    "column.cell is the seam for content that is not data: an actions column of buttons, or a status column. It receives the whole row, so the host builds the cell rather than indexing cells.",
    "Cells here are description children ({ tag, attrs, on, children }), because a row is a data prop and the React adapter only converts JSX in children props. A kit Button therefore cannot sit inside a cell; a description button is a real button and the table treats it as a control.",
  ],
  examples: [
    {
      id: "table-sortable",
      title: "Sortable columns",
      description:
        "Three sortable columns and a host that does the sorting. Pressing a header reports a sort, the host reorders and passes sortedBy back, and aria-sort reflects what was rendered — press the same header again to go from ascending to descending to none.",
      render() {
        const [sort, setSort] = useState<TableSort | undefined>({
          id: "date",
          direction: "desc",
        });
        return (
          <div className="stack">
            <Table
              label="Invoices, sorted by the host"
              columns={invoiceColumns}
              rows={invoiceRows(ordered(sort))}
              sortedBy={sort?.id ?? ""}
              sortDirection={sort?.direction ?? "asc"}
              onSortChange={(next) => setSort(next)}
            />
            <p className="muted" data-log>
              {sort === undefined
                ? "sorted by nothing: the rows are in the order the host passed"
                : `sorted by ${sort.id}, ${sort.direction}`}
            </p>
          </div>
        );
      },
    },
    {
      id: "table-multiple-selection",
      title: "Multiple selection and select all",
      description:
        "The disabled invoice is selected by the host before anything happens. Pressing the header checkbox selects the enabled rows and leaves that disabled selection alone, which is why the header still reads mixed afterwards; press it again to clear the enabled rows.",
      render() {
        const [selected, setSelected] = useState<readonly string[]>(["inv-3"]);
        const rows: readonly TableRow[] = invoiceRows(invoices).map((row) =>
          row.id === "inv-3" ? { ...row, disabled: true } : row,
        );
        return (
          <div className="stack">
            <Table
              label="Invoices to pay"
              columns={invoiceColumns}
              rows={rows}
              selection="multiple"
              selected={selected}
              onSelectionChange={(ids) => setSelected(ids)}
            />
            <p className="muted" data-log>
              selected: {selected.length === 0 ? "none" : selected.join(", ")}
            </p>
          </div>
        );
      },
    },
    {
      id: "table-actions",
      title: "An actions column",
      description:
        "The actions column is built by column.cell rather than by a cell value, and its buttons really remove a row. The press belongs to the button: the row cursor does not move and neither does the tab stop.",
      render() {
        const [removed, setRemoved] = useState<readonly string[]>([]);
        const [log, setLog] = useState("nothing removed yet");
        const actions: TableColumn = {
          id: "actions",
          header: "Actions",
          kind: "actions",
          width: 110,
          cell(row): Child[] {
            const button: Child = {
              tag: "button",
              attrs: { type: "button", "data-action": "remove" },
              on: {
                click: () => {
                  setRemoved((current) => [...current, row.id]);
                  setLog("removed " + row.id);
                },
              },
              children: ["Remove"],
            };
            return [button];
          },
        };
        const rows = invoiceRows(invoices, removed);
        return (
          <div className="stack">
            <Table
              label="Invoices with a remove action"
              columns={[...invoiceColumns, actions]}
              rows={rows}
              onActivate={(id) => setLog("activated " + id)}
            />
            <p className="muted" data-log>
              {log} — {rows.length} of {invoices.length} rows left
            </p>
          </div>
        );
      },
    },
    {
      id: "table-single-selection",
      title: "Single selection and activation",
      description:
        "selection=\"single\" makes the checkbox column a one-of set, and Enter or a double click reports the row through onActivate. The tab stop opens on the host's selected row.",
      render() {
        const [selected, setSelected] = useState<readonly string[]>(["inv-2"]);
        const [log, setLog] = useState("nothing opened yet");
        return (
          <div className="stack">
            <Table
              label="Invoice to open"
              columns={invoiceColumns}
              rows={invoiceRows(invoices)}
              selection="single"
              selected={selected}
              onSelectionChange={(ids) => setSelected(ids)}
              onActivate={(id) => setLog("opened " + id)}
            />
            <p className="muted" data-log>
              selected: {selected[0] ?? "none"}; {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "table-empty",
      title: "Empty",
      description:
        "No rows still renders the header band and a status cell carrying emptyLabel, and with selection=\"multiple\" the select-all checkbox is unavailable because there is nothing to select.",
      render() {
        return (
          <div className="stack">
            <Table
              label="Invoices for this month"
              caption="March 2026"
              columns={emptyColumns}
              rows={[]}
              selection="multiple"
              emptyLabel="No invoices this month"
            />
            <p className="muted" data-log>
              The host passed no rows; the message is the emptyLabel prop.
            </p>
          </div>
        );
      },
    },
  ],
};
