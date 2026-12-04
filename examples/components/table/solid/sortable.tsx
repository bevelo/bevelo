// The Solid port of components/table/react/sortable.tsx (table-sortable): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Table } from "@bevelo/solid";
import type { TableRow, TableSort } from "@bevelo/core";

const columns = [
  { id: "name", header: "Customer", sortable: true },
  { id: "amount", header: "Amount", kind: "number" as const, sortable: true },
  { id: "date", header: "Issued", kind: "date" as const, sortable: true },
];
const invoices = [
  { id: "inv-1", name: "Ada Lovelace", amount: 1240, date: "2026-03-04" },
  { id: "inv-2", name: "Grace Hopper", amount: 980, date: "2026-02-18" },
  { id: "inv-3", name: "Katherine Johnson", amount: 1610, date: "2026-03-21" },
  { id: "inv-4", name: "Alan Turing", amount: 720, date: "2026-01-30" },
];

/** The table never sorts: it reports the sort, the host orders the rows. */
export function Example() {
  const [sort, setSort] = createSignal<TableSort>({ id: "date", direction: "desc" });
  const rows = (): TableRow[] => {
    const current = sort();
    return [...invoices]
      .sort((left, right) => {
        const a = left[current.id as keyof typeof left];
        const b = right[current.id as keyof typeof right];
        const order =
          typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
        return order * (current.direction === "desc" ? -1 : 1);
      })
      .map((invoice) => ({
        id: invoice.id,
        cells: [invoice.name, "£" + invoice.amount.toFixed(2), invoice.date],
      }));
  };
  return (
    <div class="stack">
      <Table
        label="Invoices, sorted by the host"
        columns={columns}
        rows={rows()}
        sortedBy={sort().id}
        sortDirection={sort().direction}
        onSortChange={(next) => setSort(next ?? { id: "date", direction: "desc" })}
      />
      <p class="muted" data-log>sorted by {sort().id}, {sort().direction}</p>
    </div>
  );
}
