import "@bevelo/web/elements/meter";

const meters: { label: string; value: number; max?: number; format?: Intl.NumberFormatOptions | ((value: number) => string); locale?: string }[] = [
  { label: "Storage", value: 120, max: 250, format: { style: "unit", unit: "gigabyte" } },
  { label: "Budget", value: 1840, max: 2500, format: { style: "currency", currency: "USD", maximumFractionDigits: 0 } },
  { label: "Seats", value: 18, max: 25, format: (seats: number) => `${seats} of 25 seats` },
  { label: "Auslastung", value: 40, locale: "de-DE" },
];

export function mount(root: HTMLElement) {
  const stack = document.createElement("div");
  stack.setAttribute("data-slot", "stack");
  for (const meter of meters) {
    const element = document.createElement("bevelo-meter");
    element.setAttribute("value", String(meter.value));
    if (meter.max !== undefined) element.setAttribute("max", String(meter.max));
    element.setAttribute("label", meter.label);
    element.setAttribute("show-label", "");
    // Functions and option objects travel as properties, not attributes.
    Object.assign(element, { format: meter.format, locale: meter.locale });
    stack.append(element);
  }
  root.replaceChildren(stack);
}
