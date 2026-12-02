import "@bevelo/web/elements/waterfall";
import type { WaterfallData } from "@bevelo/core";

const trace: WaterfallData = [
  {
    value: "render",
    label: "render /dashboard",
    start: 0,
    duration: 1200,
    children: [
      { value: "session", label: "session", start: 20, duration: 80 },
      { value: "metrics", label: "metrics", start: 110, duration: 640 },
      { value: "alerts", label: "alerts", start: 110, duration: 260 },
      { value: "html", label: "stream html", start: 760, duration: 420 },
    ],
  },
];

const spans = [trace[0]!, ...trace[0]!.children!];
const full: [number, number] = [0, 1200];

function zoomed([start, end]: readonly [number, number], factor: number): [number, number] {
  const center = (start + end) / 2;
  const half = Math.min(((end - start) * factor) / 2, full[1] / 2);
  const from = Math.min(Math.max(full[0], center - half), full[1] - half * 2);
  return [from, from + half * 2];
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.addEventListener("click", onClick);
  return element;
}

export function mount(root: HTMLElement) {
  const stack = document.createElement("div");
  stack.dataset["slot"] = "stack";
  const waterfall = document.createElement("bevelo-waterfall-trace");
  waterfall.label = "Dashboard render";
  waterfall.items = trace;
  waterfall.range = full;
  waterfall.expanded = ["render"];
  waterfall.value = "metrics";
  // The axis template is stamped once per tick; each stamp gets its time and label.
  waterfall.innerHTML =
    '<div data-slot="waterfall-header-row"><div data-slot="waterfall-column-header">Span</div>' +
    '<div data-slot="waterfall-column-header" aria-label="Timeline"><div data-slot="waterfall-axis">' +
    '<template><span data-slot="waterfall-tick"></span></template></div></div></div>' +
    spans
      .map(
        (span) =>
          `<div data-slot="waterfall-row" data-value="${span.value}"><div data-slot="waterfall-row-header">` +
          (span.children ? '<button data-slot="waterfall-indicator"><span aria-hidden="true">›</span></button>' : "") +
          `${span.label}</div><div data-slot="waterfall-bar"></div></div>`,
      )
      .join("");

  const controls = document.createElement("div");
  controls.dataset["slot"] = "controls";
  const zoom = (next: readonly [number, number]): void => {
    waterfall.range = next;
  };
  controls.append(
    button("Zoom In", () => zoom(zoomed(waterfall.range ?? full, 0.5))),
    button("Zoom Out", () => zoom(zoomed(waterfall.range ?? full, 2))),
    button("Reset", () => zoom(full)),
  );
  stack.append(controls, waterfall);
  root.append(stack);
}
