// The waterfall's trace mode, its compound parts and the api of both waterfalls in svelte.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { WaterfallData } from "@bevelo/core";
import Waterfall from "../src/waterfall.svelte";
import WaterfallChart from "../src/waterfall-chart.svelte";
import Harness from "./waterfall-trace-harness.svelte";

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

const apps: Array<Record<string, unknown>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

function mountHarness(props: Record<string, unknown>): { root: HTMLElement; app: { api(): { expandAll(): void; collapseAll(): void } } } {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(Harness, { target, props: { items: trace, ...props } as never });
  apps.push(app as never);
  flushSync();
  return { root: target.firstElementChild as HTMLElement, app: app as never };
}

const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};
const rowValues = (root: Element): (string | null)[] =>
  [...root.querySelectorAll('[data-slot="waterfall-row"]')].map((row) => row.getAttribute("data-value"));

describe("Waterfall trace (Svelte)", () => {
  it("capability(waterfall.trace) renders a treegrid whose bars, ticks and marks sit on the range", () => {
    const { root } = mountHarness({ range: [0, 400] });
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

  it("capability(waterfall.expanded) toggles a span from its indicator and reports the expanded values", () => {
    const reports: string[][] = [];
    const selected: string[] = [];
    const { root } = mountHarness({ onExpandedChange: (next: string[]) => reports.push(next), onChange: (value: string) => selected.push(value) });
    expect(rowValues(root)).toEqual(["root", "a", "b"]);
    const indicator = root.querySelector('[data-value="b"] [data-slot="waterfall-indicator"]') as HTMLButtonElement;
    expect(indicator.getAttribute("aria-expanded")).toBe("false");
    click(indicator);
    expect(reports).toEqual([["root", "b"]]);
    expect(selected).toEqual([]);
    expect(rowValues(root)).toEqual(["root", "a", "b", "b1"]);
    expect(root.querySelector('[data-value="b"] [data-slot="waterfall-indicator"]')?.getAttribute("aria-expanded")).toBe("true");
  });

  it("capability(waterfall.expanded) keeps its own expansion from defaultExpanded", () => {
    const reports: string[][] = [];
    const { root } = mountHarness({ controlled: false, onExpandedChange: (next: string[]) => reports.push(next) });
    const indicator = root.querySelector('[data-slot="waterfall-indicator"]') as HTMLButtonElement;
    expect(indicator.getAttribute("aria-expanded")).toBe("true");
    click(indicator);
    expect(reports).toEqual([[]]);
    expect(indicator.getAttribute("aria-expanded")).toBe("false");
  });

  it("capability(waterfall.value) selects a row on press and reports its value", () => {
    const selected: string[] = [];
    const { root } = mountHarness({ onChange: (value: string) => selected.push(value) });
    click(root.querySelector('[data-value="a"]') as HTMLElement);
    expect(selected).toEqual(["a"]);
    expect(root.querySelector('[data-value="a"]')?.getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector('[data-value="root"]')?.hasAttribute("aria-selected")).toBe(false);
  });

  it("capability(waterfall.value) keeps its own selection from defaultValue", () => {
    const { root } = mountHarness({ controlled: false });
    expect(root.querySelector('[data-value="a"]')?.getAttribute("aria-selected")).toBe("true");
    click(root.querySelector('[data-value="root"]') as HTMLElement);
    expect(root.querySelector('[data-value="root"]')?.getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector('[data-value="a"]')?.hasAttribute("aria-selected")).toBe(false);
  });

  it("capability(waterfall.controller) expands every branch or none through api()", () => {
    const reports: string[][] = [];
    const { root, app } = mountHarness({ onExpandedChange: (next: string[]) => reports.push(next) });
    app.api().expandAll();
    flushSync();
    expect(reports.at(-1)).toEqual(["root", "b"]);
    expect(rowValues(root)).toEqual(["root", "a", "b", "b1"]);
    app.api().collapseAll();
    flushSync();
    expect(reports.at(-1)).toEqual([]);
    expect(rowValues(root)).toEqual(["root"]);
  });

  it("capability(waterfall.controller) keeps the placement api on a masonry waterfall", () => {
    const target = document.createElement("div");
    document.body.append(target);
    const app = mount(Waterfall, { target, props: { items: [{ id: "x", height: 40 }, { id: "y", height: 20 }] } });
    apps.push(app as never);
    flushSync();
    expect(app.api().placements().map((placement) => placement.id)).toEqual(["x", "y"]);
    app.api().expandAll();
  });
});

describe("WaterfallChart api (Svelte)", () => {
  it("capability(waterfall-chart.controller) exposes the chart api for toggling and selecting spans", () => {
    const selected: string[] = [];
    const target = document.createElement("div");
    document.body.append(target);
    const app = mount(WaterfallChart, {
      target,
      props: {
        spans: [
          { id: "root", label: "root", startMs: 0, durationMs: 100, depth: 1, children: ["child"] },
          { id: "child", label: "child", startMs: 10, durationMs: 20, depth: 2 },
        ],
        onSelect: (id: string) => selected.push(id),
      },
    });
    apps.push(app as never);
    flushSync();
    expect(app.api().visibleIds()).toEqual(["root"]);
    app.api().toggle("root");
    flushSync();
    expect(app.api().expandedIds()).toEqual(["root"]);
    expect(app.api().visibleIds()).toEqual(["root", "child"]);
    app.api().select("child");
    expect(selected).toEqual(["child"]);
  });
});
