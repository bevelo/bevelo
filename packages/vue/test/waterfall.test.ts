import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vite-plus/test";
import { defineComponent, h, nextTick, ref } from "vue";
import type { WaterfallSpan } from "@bevelo/core";
import {
  visibleWaterfallRows,
  Waterfall,
  WaterfallAxis,
  WaterfallBar,
  WaterfallCell,
  WaterfallColumnHeader,
  WaterfallHeaderRow,
  WaterfallIndicator,
  WaterfallMark,
  WaterfallRow,
  WaterfallRowHeader,
  WaterfallTick,
} from "../src/waterfall";
import type { WaterfallApi, WaterfallData } from "../src/waterfall";
import { WaterfallChart } from "../src/waterfall-chart";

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

/** A host that renders the rows its expansion shows, as the React example does. */
function traceHost(options: { range?: readonly [number, number]; onChange?: (value: string) => void; onExpandedChange?: (next: string[]) => void } = {}) {
  return defineComponent({
    setup(_props, { expose }) {
      const expanded = ref<string[]>(["root"]);
      const value = ref<string | null>(null);
      const waterfall = ref<{ api: WaterfallApi } | null>(null);
      expose({ waterfall });
      return () =>
        h(
          Waterfall,
          {
            ref: waterfall,
            "aria-label": "Trace",
            items: trace,
            ...(options.range === undefined ? {} : { range: options.range }),
            expanded: expanded.value,
            "onUpdate:expanded": (next: string[]) => {
              expanded.value = next;
              options.onExpandedChange?.(next);
            },
            modelValue: value.value,
            "onUpdate:modelValue": (next: string) => {
              value.value = next;
              options.onChange?.(next);
            },
          } as Record<string, unknown>,
          () => [
            h(WaterfallHeaderRow, null, () => [
              h(WaterfallColumnHeader, null, () => "Span"),
              h(WaterfallColumnHeader, { "aria-label": "Timeline" }, () => [
                h(WaterfallAxis, { maxTicks: 3 }, {
                  default: ({ ticks }: { ticks: readonly { time: number; label: string }[] }) =>
                    ticks.map((tick) => h(WaterfallTick, { key: tick.time, time: tick.time }, () => tick.label)),
                }),
                h(WaterfallMark, { time: 200 }, () => "Loaded"),
              ]),
            ]),
            ...visibleWaterfallRows(trace, expanded.value).map(({ item }) =>
              h(WaterfallRow, { key: item.value, value: item.value }, () => [
                h(WaterfallRowHeader, null, () => [item.children ? h(WaterfallIndicator, null, () => ">") : null, item.label]),
                h(WaterfallCell, null, () => "cell"),
                h(WaterfallBar),
              ]),
            ),
          ],
        );
    },
  });
}

function rowValues(root: Element): (string | null)[] {
  return [...root.querySelectorAll('[data-slot="waterfall-row"]')].map((row) => row.getAttribute("data-value"));
}

describe("Waterfall trace (Vue)", () => {
  it("capability(waterfall.trace) renders a treegrid whose bars, ticks and marks sit on the range", async () => {
    const wrapper = mount(traceHost({ range: [0, 400] }), { attachTo: document.body });
    await nextTick();
    const root = wrapper.element as HTMLElement;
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
    wrapper.unmount();
  });

  it("capability(waterfall.expanded) toggles a span from its indicator and reports the expanded values", async () => {
    const reports: string[][] = [];
    const selected: string[] = [];
    const wrapper = mount(traceHost({ onExpandedChange: (next) => reports.push(next), onChange: (value) => selected.push(value) }), { attachTo: document.body });
    await nextTick();
    const root = wrapper.element as HTMLElement;
    expect(rowValues(root)).toEqual(["root", "a", "b"]);
    const indicator = root.querySelector('[data-value="b"] [data-slot="waterfall-indicator"]') as HTMLButtonElement;
    expect(indicator.getAttribute("aria-expanded")).toBe("false");
    indicator.click();
    await nextTick();
    expect(reports).toEqual([["root", "b"]]);
    expect(selected).toEqual([]);
    expect(rowValues(root)).toEqual(["root", "a", "b", "b1"]);
    expect(root.querySelector('[data-value="b"] [data-slot="waterfall-indicator"]')?.getAttribute("aria-expanded")).toBe("true");
    wrapper.unmount();
  });

  it("capability(waterfall.expanded) keeps its own expansion from defaultExpanded", async () => {
    const reports: string[][] = [];
    const wrapper = mount(Waterfall, {
      props: { items: trace, defaultExpanded: ["root"], onExpandedChange: (next: string[]) => reports.push(next) },
      slots: { default: () => h(WaterfallRow, { value: "root" }, () => h(WaterfallIndicator)) },
      attachTo: document.body,
    });
    const indicator = wrapper.element.querySelector('[data-slot="waterfall-indicator"]') as HTMLButtonElement;
    expect(indicator.getAttribute("aria-expanded")).toBe("true");
    indicator.click();
    await nextTick();
    expect(reports).toEqual([[]]);
    expect(indicator.getAttribute("aria-expanded")).toBe("false");
    wrapper.unmount();
  });

  it("capability(waterfall.value) selects a row on press and reports its value", async () => {
    const selected: string[] = [];
    const wrapper = mount(traceHost({ onChange: (value) => selected.push(value) }), { attachTo: document.body });
    await nextTick();
    const root = wrapper.element as HTMLElement;
    (root.querySelector('[data-value="a"]') as HTMLElement).click();
    await nextTick();
    expect(selected).toEqual(["a"]);
    expect(root.querySelector('[data-value="a"]')?.getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector('[data-value="root"]')?.hasAttribute("aria-selected")).toBe(false);
    wrapper.unmount();
  });

  it("capability(waterfall.value) keeps its own selection from defaultValue", async () => {
    const wrapper = mount(Waterfall, {
      props: { items: trace, defaultValue: "a" },
      slots: { default: () => [h(WaterfallRow, { value: "root" }), h(WaterfallRow, { value: "a" })] },
      attachTo: document.body,
    });
    expect(wrapper.element.querySelector('[data-value="a"]')?.getAttribute("aria-selected")).toBe("true");
    (wrapper.element.querySelector('[data-value="root"]') as HTMLElement).click();
    await nextTick();
    expect(wrapper.element.querySelector('[data-value="root"]')?.getAttribute("aria-selected")).toBe("true");
    expect(wrapper.emitted("change")).toEqual([["root"]]);
    wrapper.unmount();
  });

  it("capability(waterfall.controller) exposes expandAll and collapseAll beside the placement api", async () => {
    const reports: string[][] = [];
    const wrapper = mount(traceHost({ onExpandedChange: (next) => reports.push(next) }), { attachTo: document.body });
    await nextTick();
    const api = (wrapper.vm as unknown as { waterfall: { api: WaterfallApi } }).waterfall.api;
    api.expandAll();
    await nextTick();
    expect(reports.at(-1)).toEqual(["root", "b"]);
    expect(rowValues(wrapper.element)).toEqual(["root", "a", "b", "b1"]);
    api.collapseAll();
    await nextTick();
    expect(reports.at(-1)).toEqual([]);
    expect(rowValues(wrapper.element)).toEqual(["root"]);
    wrapper.unmount();

    const masonry = mount(Waterfall, { props: { items: [{ id: "x", height: 40 }, { id: "y", height: 20 }] }, attachTo: document.body });
    const masonryApi = (masonry.vm as unknown as { api: WaterfallApi }).api;
    expect(masonryApi.placements().map((placement) => placement.id)).toEqual(["x", "y"]);
    masonryApi.expandAll();
    masonry.unmount();
  });
});

describe("WaterfallChart api (Vue)", () => {
  it("capability(waterfall-chart.controller) exposes the chart api for toggling and selecting spans", async () => {
    const spans: WaterfallSpan[] = [
      { id: "root", label: "root", startMs: 0, durationMs: 100, depth: 1, children: ["child"] },
      { id: "child", label: "child", startMs: 10, durationMs: 20, depth: 2 },
    ];
    const selected: string[] = [];
    const wrapper = mount(WaterfallChart, { props: { spans, onSelect: (id: string) => selected.push(id) }, attachTo: document.body });
    const api = (wrapper.vm as unknown as { api: { visibleIds(): string[]; toggle(id: string): void; select(id: string): void; expandedIds(): string[] } }).api;
    expect(api.visibleIds()).toEqual(["root"]);
    api.toggle("root");
    await nextTick();
    expect(api.expandedIds()).toEqual(["root"]);
    expect(api.visibleIds()).toEqual(["root", "child"]);
    api.select("child");
    expect(selected).toEqual(["child"]);
    wrapper.unmount();
  });
});
