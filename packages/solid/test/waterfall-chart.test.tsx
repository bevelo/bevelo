// The waterfall chart on Solid's headless path: the primitive owns the geometry,
// the visible rows, the controlled pair and the keyboard; Solid owns the elements.
// These tests pin the markup, the press, the keyboard contract, the DOM ref and
// the controller.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { WaterfallSpan } from "@bevelo/core/primitives/waterfall-chart";
import {
  WaterfallChart,
  createWaterfallChartController,
} from "../src/waterfall-chart";

const TRACE: readonly WaterfallSpan[] = [
  {
    id: "checkout",
    label: "POST /checkout",
    startMs: 0,
    durationMs: 920,
    depth: 1,
    children: ["auth", "cart", "payment"],
  },
  { id: "auth", label: "auth.verify", startMs: 12, durationMs: 64, depth: 2 },
  {
    id: "cart",
    label: "cart.load",
    startMs: 80,
    durationMs: 310,
    depth: 2,
    children: ["cart-db"],
  },
  { id: "cart-db", label: "db.query carts", startMs: 96, durationMs: 140, depth: 3 },
  {
    id: "payment",
    label: "payments.charge",
    startMs: 400,
    durationMs: 470,
    depth: 2,
    status: "error",
  },
];

const ms = (value: number): string => String(value) + "ms";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

const frame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
      return;
    }
    setTimeout(resolve, 25);
  });

const listOf = (host: HTMLElement): HTMLElement => {
  const element = host.querySelector<HTMLElement>('[role="list"]');
  if (element === null) {
    throw new Error("no chart");
  }
  return element;
};

const rowsOf = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[data-part="row"]'),
];

const rowById = (root: HTMLElement, id: string): HTMLElement | null =>
  root.querySelector<HTMLElement>('[data-part="row"][data-id="' + id + '"]');

describe("Solid WaterfallChart", () => {
  it("renders the list, the header, the axis and the open rows", () => {
    const rendered = renderView(() => (
      <WaterfallChart spans={TRACE} label="Trace" format={ms} />
    ));
    const root = listOf(rendered);
    expect(root.getAttribute("aria-label")).toBe("Trace");
    expect(root.getAttribute("data-part")).toBe("waterfall-chart");
    expect(root.getAttribute("data-slot")).toBe("waterfall");

    const header = root.querySelector<HTMLElement>('[data-part="header-row"]');
    expect(header?.getAttribute("aria-hidden")).toBe("true");
    expect(header?.querySelectorAll('[data-part="column-header"]')).toHaveLength(2);
    expect(
      header?.querySelectorAll('[data-part="axis"] [data-part="tick"]').length,
    ).toBeGreaterThan(0);

    expect(rowsOf(root).map((row) => row.getAttribute("data-id"))).toEqual(["checkout"]);
    const row = rowById(root, "checkout");
    expect(row?.getAttribute("role")).toBe("listitem");
    expect(row?.getAttribute("aria-level")).toBe("1");
    expect(row?.getAttribute("data-branch")).toBe("");
    expect(row?.getAttribute("aria-label")).toBe(
      "POST /checkout, starts at 0ms, lasts 920ms",
    );
    expect(row?.querySelector('[data-part="indicator"]')?.getAttribute("aria-expanded")).toBe(
      "false",
    );
    expect(row?.querySelector('[data-part="label"]')?.textContent).toBe("POST /checkout");
    expect(row?.querySelector('[data-part="cell"]')?.textContent).toBe("920ms");
  });

  it("selects a span on a press and reports it", () => {
    const onSelect = vi.fn();
    const rendered = renderView(() => (
      <WaterfallChart spans={TRACE} onSelect={onSelect} format={ms} />
    ));
    const root = listOf(rendered);
    rowById(root, "checkout")?.click();
    expect(onSelect).toHaveBeenCalledWith("checkout");
    expect(rowById(root, "checkout")?.getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector('[data-part="mark"]')?.getAttribute("style")).toBe(
      "--waterfall-mark: 0%;",
    );
  });

  it("expands a branch from its toggle without selecting the row", () => {
    const onSelect = vi.fn();
    const onExpandedChange = vi.fn();
    const rendered = renderView(() => (
      <WaterfallChart
        spans={TRACE}
        onSelect={onSelect}
        onExpandedChange={onExpandedChange}
        format={ms}
      />
    ));
    const root = listOf(rendered);
    rowById(root, "checkout")?.querySelector<HTMLElement>('[data-part="indicator"]')?.click();

    expect(onExpandedChange).toHaveBeenLastCalledWith(["checkout"]);
    // The toggle stopped the native event, so the row's own press did not run.
    expect(onSelect).not.toHaveBeenCalled();
    expect(rowsOf(root).map((row) => row.getAttribute("data-id"))).toEqual([
      "checkout",
      "auth",
      "cart",
      "payment",
    ]);
  });

  it("leaves controlled expansion to the host", () => {
    const onExpandedChange = vi.fn();
    // The host hears the gesture and does not apply it: the chart must stay on
    // the value it was given.
    const rendered = renderView(() => (
      <WaterfallChart
        spans={TRACE}
        expanded={[]}
        onExpandedChange={onExpandedChange}
        format={ms}
      />
    ));
    const root = listOf(rendered);
    rowById(root, "checkout")?.querySelector<HTMLElement>('[data-part="indicator"]')?.click();
    expect(onExpandedChange).toHaveBeenLastCalledWith(["checkout"]);
    expect(rowsOf(root)).toHaveLength(1);
  });

  it("follows the host's controlled value when the host applies it", async () => {
    const [expanded, setExpanded] = createSignal<readonly string[]>([]);
    const rendered = renderView(() => (
      <WaterfallChart
        spans={TRACE}
        expanded={expanded()}
        onExpandedChange={(ids) => setExpanded(ids)}
        format={ms}
      />
    ));
    const root = listOf(rendered);
    rowById(root, "checkout")?.querySelector<HTMLElement>('[data-part="indicator"]')?.click();
    await frame();
    expect(rowsOf(root)).toHaveLength(4);
  });

  it("moves with the keyboard: Right expands, Enter selects, Left collapses", () => {
    const onSelect = vi.fn();
    const rendered = renderView(() => (
      <WaterfallChart spans={TRACE} onSelect={onSelect} format={ms} />
    ));
    const root = listOf(rendered);
    const row = rowById(root, "checkout") as HTMLElement;
    // The roving engine established the single tab stop.
    expect(row.getAttribute("tabindex")).toBe("0");
    row.focus();

    root.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
    );
    expect(rowsOf(root)).toHaveLength(4);

    root.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    expect(onSelect).toHaveBeenCalledWith("checkout");

    root.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
    );
    expect(rowsOf(root)).toHaveLength(1);
  });

  it("renders the empty row when there are no spans", () => {
    const rendered = renderView(() => (
      <WaterfallChart spans={[]} label="Trace" emptyLabel="Nothing here" />
    ));
    const root = listOf(rendered);
    expect(root.getAttribute("data-empty")).toBe("");
    const empty = root.querySelector<HTMLElement>('[data-part="empty"]');
    expect(empty?.getAttribute("role")).toBe("listitem");
    expect(empty?.textContent).toBe("Nothing here");
    expect(empty?.querySelector('[role="status"]')).not.toBeNull();
  });

  it("capability(waterfall-chart.controller) hands ref the chart element and reaches the api through the controller", async () => {
    const chart = createWaterfallChartController();
    let element: HTMLElement | undefined;
    const rendered = renderView(() => (
      <WaterfallChart
        spans={TRACE}
        format={ms}
        controller={chart}
        ref={(node) => {
          element = node;
        }}
      />
    ));
    const root = listOf(rendered);
    expect(element).toBe(root);
    await frame();
    expect(chart.visibleIds()).toEqual(["checkout"]);
    chart.toggle("checkout");
    expect(chart.expandedIds()).toEqual(["checkout"]);
    expect(chart.visibleIds()).toHaveLength(4);
    chart.select("payment");
    // The controller is method-only; the selection is read back from the DOM.
    expect(rowById(root, "payment")?.getAttribute("aria-selected")).toBe("true");
  });
});
