import "@bevelo/web/elements/table";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const table = document.createElement("bevelo-table");
  table.label = "Invoices";
  table.caption = "Invoices this month";
  table.selection = "multiple";
  table.columns = [
    { id: "number", header: "Invoice", sortable: true },
    { id: "client", header: "Client" },
    { id: "amount", header: "Amount", sortable: true },
  ];
  table.rows = [
    { id: "1", cells: ["INV-001", "Acme", "1,200"] },
    { id: "2", cells: ["INV-002", "Globex", "860"] },
    { id: "3", cells: ["INV-003", "Initech", "2,400"] },
  ];
  table.addEventListener("bevelo-sort-change", (event) => log(root, "sort: " + JSON.stringify(event.detail)));
  table.addEventListener("bevelo-change", (event) => {
    table.selected = event.detail;
    log(root, "selected: " + event.detail.join(", "));
  });
  root.append(table);
}
