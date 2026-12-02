import "@bevelo/web/elements/progress";

const bars: { label: string; value: number; max?: number; format?: Intl.NumberFormatOptions | ((value: number) => string); locale?: string }[] = [
  { label: "Download", value: 120, max: 250, format: { style: "unit", unit: "gigabyte" } },
  { label: "Video render", value: 87.25, format: { style: "percent", maximumFractionDigits: 1 } },
  { label: "Backup", value: 45, max: 60, format: (minutes: number) => `${60 - minutes} min left` },
  { label: "Synchronisierung", value: 40, locale: "de-DE" },
];

export function mount(root: HTMLElement) {
  const stack = document.createElement("div");
  stack.setAttribute("data-slot", "stack");
  for (const bar of bars) {
    const element = document.createElement("bevelo-progress");
    element.setAttribute("value", String(bar.value));
    if (bar.max !== undefined) element.setAttribute("max", String(bar.max));
    element.setAttribute("label", bar.label);
    element.setAttribute("show-label", "");
    element.setAttribute("show-value", "");
    // Functions and option objects travel as properties, not attributes.
    Object.assign(element, { format: bar.format, locale: bar.locale });
    stack.append(element);
  }
  root.replaceChildren(stack);
}
