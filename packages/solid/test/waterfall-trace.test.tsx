import { For, createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  createWaterfallController,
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
import type { Controller } from "../src/controller";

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

let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container.firstElementChild as HTMLElement;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

/** A host that renders the rows its expansion shows, as the React example does. */
function renderTrace(options: {
  range?: readonly [number, number];
  controller?: Controller<WaterfallApi>;
  onChange?: (value: string) => void;
  onExpandedChange?: (next: string[]) => void;
} = {}): HTMLElement {
  return renderView(() => {
    const [expanded, setExpanded] = createSignal<string[]>(["root"]);
    const [value, setValue] = createSignal<string | null>(null);
    return (
      <Waterfall
        aria-label="Trace"
        items={trace}
        {...(options.range === undefined ? {} : { range: options.range })}
        {...(options.controller === undefined ? {} : { controller: options.controller })}
        expanded={expanded()}
        onExpandedChange={(next) => {
          setExpanded(next);
          options.onExpandedChange?.(next);
        }}
        value={value()}
        onChange={(next) => {
          setValue(next);
          options.onChange?.(next);
        }}
      >
        <WaterfallHeaderRow>
          <WaterfallColumnHeader>Span</WaterfallColumnHeader>
          <WaterfallColumnHeader aria-label="Timeline">
            <WaterfallAxis maxTicks={3}>
              {({ ticks }) => <For each={ticks}>{(tick) => <WaterfallTick time={tick.time}>{tick.label}</WaterfallTick>}</For>}
            </WaterfallAxis>
            <WaterfallMark time={200}>Loaded</WaterfallMark>
          </WaterfallColumnHeader>
        </WaterfallHeaderRow>
        <For each={visibleWaterfallRows(trace, expanded())}>
          {({ item }) => (
            <WaterfallRow value={item.value}>
              <WaterfallRowHeader>
                {item.children ? <WaterfallIndicator>{">"}</WaterfallIndicator> : null}
                {item.label}
              </WaterfallRowHeader>
              <WaterfallCell>cell</WaterfallCell>
              <WaterfallBar />
            </WaterfallRow>
          )}
        </For>
      </Waterfall>
    );
  });
}

function rowValues(root: Element): (string | null)[] {
  return [...root.querySelectorAll('[data-slot="waterfall-row"]')].map((row) => row.getAttribute("data-value"));
}

describe("Waterfall trace (Solid)", () => {
  it("capability(waterfall.trace) renders a treegrid whose bars, ticks and marks sit on the range", () => {
    const root = renderTrace({ range: [0, 400] });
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
    const root = renderTrace({ onExpandedChange: (next) => reports.push(next), onChange: (value) => selected.push(value) });
    expect(rowValues(root)).toEqual(["root", "a", "b"]);
    const indicator = root.querySelector('[data-value="b"] [data-slot="waterfall-indicator"]') as HTMLButtonElement;
    expect(indicator.getAttribute("aria-expanded")).toBe("false");
    indicator.click();
    expect(reports).toEqual([["root", "b"]]);
    expect(selected).toEqual([]);
    expect(rowValues(root)).toEqual(["root", "a", "b", "b1"]);
    expect(root.querySelector('[data-value="b"] [data-slot="waterfall-indicator"]')?.getAttribute("aria-expanded")).toBe("true");
  });

  it("capability(waterfall.expanded) keeps its own expansion from defaultExpanded", () => {
    const reports: string[][] = [];
    const root = renderView(() => (
      <Waterfall items={trace} defaultExpanded={["root"]} onExpandedChange={(next) => reports.push(next)}>
        <WaterfallRow value="root">
          <WaterfallIndicator />
        </WaterfallRow>
      </Waterfall>
    ));
    const indicator = root.querySelector('[data-slot="waterfall-indicator"]') as HTMLButtonElement;
    expect(indicator.getAttribute("aria-expanded")).toBe("true");
    indicator.click();
    expect(reports).toEqual([[]]);
    expect(indicator.getAttribute("aria-expanded")).toBe("false");
  });

  it("capability(waterfall.value) selects a row on press and reports its value", () => {
    const selected: string[] = [];
    const root = renderTrace({ onChange: (value) => selected.push(value) });
    (root.querySelector('[data-value="a"]') as HTMLElement).click();
    expect(selected).toEqual(["a"]);
    expect(root.querySelector('[data-value="a"]')?.getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector('[data-value="root"]')?.hasAttribute("aria-selected")).toBe(false);
  });

  it("capability(waterfall.value) keeps its own selection from defaultValue", () => {
    const root = renderView(() => (
      <Waterfall items={trace} defaultValue="a">
        <WaterfallRow value="root" />
        <WaterfallRow value="a" />
      </Waterfall>
    ));
    expect(root.querySelector('[data-value="a"]')?.getAttribute("aria-selected")).toBe("true");
    (root.querySelector('[data-value="root"]') as HTMLElement).click();
    expect(root.querySelector('[data-value="root"]')?.getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector('[data-value="a"]')?.hasAttribute("aria-selected")).toBe(false);
  });

  it("capability(waterfall.controller) expands every branch or none through the controller", async () => {
    const reports: string[][] = [];
    const spans = createWaterfallController();
    const root = renderTrace({ controller: spans, onExpandedChange: (next) => reports.push(next) });
    await Promise.resolve();
    spans.expandAll();
    expect(reports.at(-1)).toEqual(["root", "b"]);
    expect(rowValues(root)).toEqual(["root", "a", "b", "b1"]);
    spans.collapseAll();
    expect(reports.at(-1)).toEqual([]);
    expect(rowValues(root)).toEqual(["root"]);
  });

  it("capability(waterfall.controller) keeps the placement api on a masonry waterfall", async () => {
    const grid = createWaterfallController();
    renderView(() => <Waterfall items={[{ id: "x", height: 40 }, { id: "y", height: 20 }]} controller={grid} />);
    await Promise.resolve();
    expect(grid.placements().map((placement) => placement.id)).toEqual(["x", "y"]);
    grid.expandAll();
  });
});
