import "@bevelo/web/elements/waterfall";
import type { WaterfallData } from "@bevelo/core";
import { waterfallTraceRows } from "@bevelo/core";
import { log } from "../../../mount/web-log";

const trace: WaterfallData = [
  {
    value: "checkout",
    label: "POST /checkout",
    start: 0,
    duration: 920,
    children: [
      { value: "auth", label: "auth.verify", start: 12, duration: 64 },
      {
        value: "cart",
        label: "cart.load",
        start: 80,
        duration: 310,
        children: [
          { value: "cart-db", label: "db.query carts", start: 96, duration: 140 },
          { value: "prices", label: "pricing.quote", start: 240, duration: 136 },
        ],
      },
      {
        value: "payment",
        label: "payments.charge",
        start: 400,
        duration: 470,
        children: [
          { value: "fraud", label: "fraud.score", start: 410, duration: 120 },
          { value: "gateway", label: "gateway.capture", start: 540, duration: 310 },
        ],
      },
      { value: "email", label: "email.enqueue", start: 880, duration: 30 },
    ],
  },
];

function button(label: string, onClick: () => void): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.addEventListener("click", onClick);
  return element;
}

/** The rows the expansion shows, as light-DOM children the element dresses. */
function renderRows(target: HTMLElement, expanded: readonly string[]): void {
  target.replaceChildren(
    ...waterfallTraceRows(trace, expanded).map(({ item }) => {
      const row = document.createElement("div");
      row.dataset["slot"] = "waterfall-row";
      row.dataset["value"] = item.value;
      const header = document.createElement("div");
      header.dataset["slot"] = "waterfall-row-header";
      if (item.children) {
        const indicator = document.createElement("button");
        indicator.dataset["slot"] = "waterfall-indicator";
        indicator.innerHTML = '<span aria-hidden="true">›</span>';
        header.append(indicator);
      }
      header.append(item.label ?? item.value);
      const bar = document.createElement("div");
      bar.dataset["slot"] = "waterfall-bar";
      row.append(header, bar);
      return row;
    }),
  );
}

export function mount(root: HTMLElement) {
  const stack = document.createElement("div");
  stack.dataset["slot"] = "stack";
  const waterfall = document.createElement("bevelo-waterfall-trace");
  waterfall.label = "Checkout trace";
  waterfall.items = trace;
  waterfall.expanded = ["checkout"];
  waterfall.innerHTML =
    '<div data-slot="waterfall-header-row"><div data-slot="waterfall-column-header">Span</div>' +
    '<div data-slot="waterfall-column-header" aria-label="Timeline"><div data-slot="waterfall-axis"></div></div></div>';
  const rows = document.createElement("div");
  rows.style.display = "contents";
  waterfall.append(rows);
  renderRows(rows, waterfall.expanded);
  waterfall.addEventListener("bevelo-expanded-change", (event) => renderRows(rows, event.detail));
  waterfall.addEventListener("bevelo-change", (event) => log(root, `Selected ${event.detail}`));

  const controls = document.createElement("div");
  controls.dataset["slot"] = "controls";
  controls.append(
    button("Expand All", () => waterfall.api.expandAll()),
    button("Collapse All", () => waterfall.api.collapseAll()),
  );
  stack.append(controls, waterfall);
  root.append(stack);
}
