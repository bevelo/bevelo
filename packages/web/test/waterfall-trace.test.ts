import { afterEach, describe, expect, it } from "vite-plus/test";
import type { WaterfallData } from "@bevelo/core";
import { UiWaterfallTraceElement } from "../src/elements/waterfall";
import "../src/elements/waterfall-chart";

const trace: WaterfallData = [
  {
    value: "root",
    label: "root",
    start: 0,
    duration: 400,
    children: [
      { value: "a", label: "a", start: 100, duration: 100 },
      { value: "b", label: "b", start: 200, duration: 200, children: [{ value: "b1", label: "b1", start: 220, duration: 20 }] },
    ],
  },
];

afterEach(() => {
  document.body.innerHTML = "";
});

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function rowsHtml(expanded: readonly string[]): string {
  const out: string[] = [];
  const walk = (list: WaterfallData): void => {
    for (const item of list) {
      out.push(
        `<div data-slot="waterfall-row" data-value="${item.value}"><div data-slot="waterfall-row-header">` +
          (item.children ? '<button data-slot="waterfall-indicator">&gt;</button>' : "") +
          `${item.label}</div><div data-slot="waterfall-cell">cell</div><div data-slot="waterfall-bar"></div></div>`,
      );
      if (item.children && expanded.includes(item.value)) walk(item.children);
    }
  };
  walk(trace);
  return out.join("");
}

/** A host that re-renders its rows on every expansion report, as the React example does. */
function mountTrace(range?: readonly [number, number]): UiWaterfallTraceElement {
  const element = document.createElement("bevelo-waterfall-trace");
  element.label = "Trace";
  element.items = trace;
  element.range = range;
  element.expanded = ["root"];
  const header =
    '<div data-slot="waterfall-header-row"><div data-slot="waterfall-column-header">Span</div>' +
    '<div data-slot="waterfall-column-header" aria-label="Timeline">' +
    '<div data-slot="waterfall-axis" data-max-ticks="3"><template><span data-slot="waterfall-tick"></span></template></div>' +
    '<div data-slot="waterfall-mark" data-time="200">Loaded</div></div></div>';
  const body = document.createElement("div");
  body.style.display = "contents";
  element.innerHTML = header;
  element.append(body);
  body.innerHTML = rowsHtml(element.expanded);
  element.addEventListener("bevelo-expanded-change", (event) => {
    body.innerHTML = rowsHtml((event as CustomEvent<string[]>).detail);
  });
  document.body.append(element);
  return element;
}

const rowValues = (root: Element): (string | null)[] =>
  [...root.querySelectorAll('[data-slot="waterfall-row"]')].map((row) => row.getAttribute("data-value"));

describe("<bevelo-waterfall-trace>", () => {
  it("capability(waterfall.trace) is a treegrid whose bars, ticks and marks sit on the range", () => {
    const root = mountTrace([0, 400]);
    expect(root.getAttribute("role")).toBe("treegrid");
    expect(root.getAttribute("aria-label")).toBe("Trace");
    expect(root.querySelector('[data-slot="waterfall-header-row"]')?.getAttribute("role")).toBe("row");
    expect(root.querySelectorAll('[role="columnheader"]')).toHaveLength(2);
    expect(root.querySelector('[role="rowheader"]')?.textContent).toContain("root");
    expect(root.querySelector('[data-slot="waterfall-cell"]')?.getAttribute("role")).toBe("cell");
    const bar = root.querySelector('[data-value="a"] [data-slot="waterfall-bar"]') as HTMLElement;
    expect(bar.style.getPropertyValue("--waterfall-start")).toBe("25%");
    expect(bar.style.getPropertyValue("--waterfall-size")).toBe("25%");
    const ticks = [...root.querySelectorAll('[data-slot="waterfall-tick"]')] as HTMLElement[];
    expect(ticks.map((tick) => tick.textContent)).toEqual(["0 ms", "200 ms", "400 ms"]);
    expect(ticks[1]?.style.left).toBe("50%");
    expect((root.querySelector('[data-slot="waterfall-mark"]') as HTMLElement).style.left).toBe("50%");
  });

  it("capability(waterfall.expanded) toggles a span from its indicator and reports the expanded values", async () => {
    const root = mountTrace();
    const reports: string[][] = [];
    const selected: string[] = [];
    root.addEventListener("bevelo-expanded-change", (event) => reports.push((event as CustomEvent<string[]>).detail));
    root.addEventListener("bevelo-change", (event) => selected.push((event as CustomEvent<string>).detail));
    expect(rowValues(root)).toEqual(["root", "a", "b"]);
    const indicator = root.querySelector('[data-value="b"] [data-slot="waterfall-indicator"]') as HTMLButtonElement;
    expect(indicator.getAttribute("aria-expanded")).toBe("false");
    expect(indicator.type).toBe("button");
    indicator.click();
    await flush();
    expect(reports).toEqual([["root", "b"]]);
    expect(selected).toEqual([]);
    expect(rowValues(root)).toEqual(["root", "a", "b", "b1"]);
    expect(root.querySelector('[data-value="b"] [data-slot="waterfall-indicator"]')?.getAttribute("aria-expanded")).toBe("true");
    expect(root.expanded).toEqual(["root", "b"]);
  });

  it("capability(waterfall.value) selects a row on press and reports its value", async () => {
    const root = mountTrace();
    const selected: string[] = [];
    root.addEventListener("bevelo-change", (event) => selected.push((event as CustomEvent<string>).detail));
    (root.querySelector('[data-value="a"]') as HTMLElement).click();
    await flush();
    expect(selected).toEqual(["a"]);
    expect(root.value).toBe("a");
    expect(root.querySelector('[data-value="a"]')?.getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector('[data-value="root"]')?.hasAttribute("aria-selected")).toBe(false);
    root.setAttribute("value", "root");
    expect(root.querySelector('[data-value="root"]')?.getAttribute("aria-selected")).toBe("true");
  });

  it("capability(waterfall.controller) expands every branch or none through the element's api", async () => {
    const root = mountTrace();
    const reports: string[][] = [];
    root.addEventListener("bevelo-expanded-change", (event) => reports.push((event as CustomEvent<string[]>).detail));
    root.api.expandAll();
    await flush();
    expect(reports.at(-1)).toEqual(["root", "b"]);
    expect(rowValues(root)).toEqual(["root", "a", "b", "b1"]);
    root.api.collapseAll();
    await flush();
    expect(reports.at(-1)).toEqual([]);
    expect(rowValues(root)).toEqual(["root"]);
  });

  it("capability(waterfall.controller) keeps the placement api on <bevelo-waterfall>", () => {
    const grid = document.createElement("bevelo-waterfall");
    grid.items = [{ id: "x", height: 40 }, { id: "y", height: 20 }];
    document.body.append(grid);
    expect(grid.api.placements().map((placement: { id: string }) => placement.id)).toEqual(["x", "y"]);
  });
});

describe("<bevelo-waterfall-chart> api", () => {
  it("capability(waterfall-chart.controller) exposes the chart api for toggling and selecting spans", () => {
    const chart = document.createElement("bevelo-waterfall-chart");
    chart.spans = [
      { id: "root", label: "root", startMs: 0, durationMs: 100, depth: 1, children: ["child"] },
      { id: "child", label: "child", startMs: 10, durationMs: 20, depth: 2 },
    ];
    const selected: string[] = [];
    chart.addEventListener("bevelo-select", (event) => selected.push((event as CustomEvent<string>).detail));
    document.body.append(chart);
    expect(chart.api.visibleIds()).toEqual(["root"]);
    chart.api.toggle("root");
    expect(chart.api.expandedIds()).toEqual(["root"]);
    expect(chart.api.visibleIds()).toEqual(["root", "child"]);
    chart.api.select("child");
    expect(selected).toEqual(["child"]);
  });
});
