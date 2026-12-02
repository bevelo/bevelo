// The waterfall chart on the headless path: the primitive owns the geometry, the
// visible rows, the controlled pair and the keyboard; React owns the elements.
// These tests pin the markup the view-based component produced, the press and the
// keyboard contract.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { WaterfallSpan } from "@bevelo/core/primitives/waterfall-chart";
import { WaterfallChart, createWaterfallChartController } from "../src/waterfall-chart";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  container = undefined;
  document.body.innerHTML = "";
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

describe("WaterfallChart", () => {
  it("renders the list, the header, the axis and the open rows", () => {
    const view = render(<WaterfallChart spans={TRACE} label="Trace" format={ms} />);
    const root = listOf(view.container);
    expect(root.getAttribute("aria-label")).toBe("Trace");
    expect(root.getAttribute("data-part")).toBe("waterfall-chart");
    expect(root.getAttribute("data-slot")).toBe("waterfall");
    expect(root.getAttribute("data-empty")).toBeNull();

    const header = root.querySelector<HTMLElement>('[data-part="header-row"]');
    expect(header?.getAttribute("aria-hidden")).toBe("true");
    expect(header?.querySelectorAll('[data-part="column-header"]')).toHaveLength(2);
    const axis = header?.querySelector<HTMLElement>('[data-part="axis"]');
    expect(axis?.getAttribute("aria-hidden")).toBe("true");
    expect(axis?.querySelectorAll('[data-part="tick"]').length).toBeGreaterThan(0);

    // Only the root span is open.
    expect(rowsOf(root).map((row) => row.getAttribute("data-id"))).toEqual(["checkout"]);
    const row = rowById(root, "checkout");
    expect(row?.getAttribute("role")).toBe("listitem");
    expect(row?.getAttribute("aria-level")).toBe("1");
    expect(row?.getAttribute("data-branch")).toBe("");
    expect(row?.getAttribute("aria-label")).toBe(
      "POST /checkout, starts at 0ms, lasts 920ms",
    );
    expect(row?.getAttribute("style")).toContain("--waterfall-start: 0%");
    expect(row?.querySelector('[data-part="indicator"]')?.getAttribute("aria-expanded")).toBe(
      "false",
    );
    expect(row?.querySelector('[data-part="label"]')?.textContent).toBe("POST /checkout");
    expect(row?.querySelector('[data-part="cell"]')?.textContent).toBe("920ms");
    view.unmount();
  });

  it("selects a span on a press and reports it", () => {
    const onSelect = vi.fn();
    const view = render(
      <WaterfallChart spans={TRACE} onSelect={onSelect} format={ms} />,
    );
    const root = listOf(view.container);
    act(() => {
      rowById(root, "checkout")?.click();
    });
    expect(onSelect).toHaveBeenCalledWith("checkout");
    expect(rowById(root, "checkout")?.getAttribute("aria-selected")).toBe("true");
    expect(rowById(root, "checkout")?.getAttribute("data-selected")).toBe("");
    // The selected span's start is drawn on the axis.
    expect(root.querySelector('[data-part="mark"]')?.getAttribute("style")).toBe(
      "--waterfall-mark: 0%;",
    );
    view.unmount();
  });

  it("expands a branch from its toggle without selecting the row", () => {
    const onSelect = vi.fn();
    const onExpandedChange = vi.fn();
    const view = render(
      <WaterfallChart
        spans={TRACE}
        onSelect={onSelect}
        onExpandedChange={onExpandedChange}
        format={ms}
      />,
    );
    const root = listOf(view.container);
    const toggle = rowById(root, "checkout")?.querySelector<HTMLElement>('[data-part="indicator"]');
    act(() => {
      toggle?.click();
    });

    expect(onExpandedChange).toHaveBeenLastCalledWith(["checkout"]);
    // The toggle stopped the press: the row's own selection did not run.
    expect(onSelect).not.toHaveBeenCalled();
    expect(rowsOf(root).map((row) => row.getAttribute("data-id"))).toEqual([
      "checkout",
      "auth",
      "cart",
      "payment",
    ]);
    expect(
      rowById(root, "checkout")?.querySelector('[data-part="indicator"]')?.getAttribute("aria-expanded"),
    ).toBe("true");
    view.unmount();
  });

  it("leaves controlled expansion and selection to the host", () => {
    const onExpandedChange = vi.fn();
    const onSelect = vi.fn();
    const view = render(
      <WaterfallChart
        spans={TRACE}
        expanded={[]}
        selectedId="checkout"
        onExpandedChange={onExpandedChange}
        onSelect={onSelect}
        format={ms}
      />,
    );
    const root = listOf(view.container);
    act(() => {
      rowById(root, "checkout")?.querySelector<HTMLElement>('[data-part="indicator"]')?.click();
    });
    expect(onExpandedChange).toHaveBeenLastCalledWith(["checkout"]);
    expect(rowsOf(root)).toHaveLength(1);

    act(() => {
      rowById(root, "checkout")?.click();
    });
    // A press on the already-selected span is not a change.
    expect(onSelect).not.toHaveBeenCalled();
    view.unmount();
  });

  it("moves with the keyboard: Right expands, Enter selects, Left collapses", () => {
    const onSelect = vi.fn();
    const view = render(
      <WaterfallChart spans={TRACE} onSelect={onSelect} format={ms} />,
    );
    const root = listOf(view.container);
    // The roving engine established the single tab stop on the row.
    const row = rowById(root, "checkout") as HTMLElement;
    expect(row.getAttribute("tabindex")).toBe("0");
    act(() => row.focus());

    act(() => {
      root.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
    });
    expect(rowsOf(root)).toHaveLength(4);

    act(() => {
      root.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
    });
    expect(onSelect).toHaveBeenCalledWith("checkout");

    act(() => {
      root.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
      );
    });
    expect(rowsOf(root)).toHaveLength(1);
    view.unmount();
  });

  it("renders the empty row when there are no spans", () => {
    const view = render(<WaterfallChart spans={[]} label="Trace" emptyLabel="Nothing here" />);
    const root = listOf(view.container);
    expect(root.getAttribute("data-empty")).toBe("");
    const empty = root.querySelector<HTMLElement>('[data-part="empty"]');
    expect(empty?.getAttribute("role")).toBe("listitem");
    expect(empty?.textContent).toBe("Nothing here");
    expect(empty?.querySelector('[role="status"]')).not.toBeNull();
    view.unmount();
  });

  it("exposes the component API through a controller", () => {
    const chart = createWaterfallChartController();
    const view = render(
      <WaterfallChart spans={TRACE} format={ms} controller={chart} />,
    );
    const root = listOf(view.container);
    expect(chart.visibleIds()).toEqual(["checkout"]);
    act(() => chart.toggle("checkout"));
    expect(chart.expandedIds()).toEqual(["checkout"]);
    act(() => chart.select("payment"));
    expect(rowById(root, "payment")?.getAttribute("aria-selected")).toBe("true");
    view.unmount();
  });
});
