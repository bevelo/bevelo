import "@bevelo/web/elements/waterfall-chart";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const chart = document.createElement("bevelo-waterfall-chart");
  chart.label = "Request trace";
  chart.spans = [
    { id: "request", label: "GET /orders", startMs: 0, durationMs: 180, depth: 1 },
    { id: "auth", label: "auth", startMs: 4, durationMs: 22, depth: 2 },
    { id: "query", label: "SELECT orders", startMs: 30, durationMs: 120, depth: 2 },
    { id: "render", label: "render", startMs: 152, durationMs: 24, depth: 2 },
  ];
  chart.addEventListener("bevelo-select", (event) => log(root, "span " + event.detail));
  root.append(chart);
}
