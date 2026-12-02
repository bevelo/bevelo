// The waterfall chart's trace rows, expansion, selection, keyboard, and empty state in svelte.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import WaterfallChart from "../src/waterfall-chart.svelte";
import RefuseHarness from "./waterfall-chart-refuse-harness.svelte";

const TRACE = [
  { id: "checkout", label: "POST /checkout", startMs: 0, durationMs: 920, depth: 1, children: ["auth", "cart", "payment"] },
  { id: "auth", label: "auth.verify", startMs: 12, durationMs: 64, depth: 2 },
  { id: "cart", label: "cart.load", startMs: 80, durationMs: 310, depth: 2, children: ["cart-db"] },
  { id: "cart-db", label: "db.query carts", startMs: 96, durationMs: 140, depth: 3 },
  { id: "payment", label: "payments.charge", startMs: 400, durationMs: 470, depth: 2, status: "error" },
];
const ms = (value: number): string => String(value) + "ms";
const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});
function mountChart(props: Record<string, unknown>, component: unknown = WaterfallChart): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(component as typeof WaterfallChart, { target, props }) as never);
  flushSync();
  return target;
}
const listOf = (root: ParentNode): HTMLElement => root.querySelector("[role='list']") as HTMLElement;
const rowsOf = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>("[data-part='row']")];
const rowById = (root: ParentNode, id: string): HTMLElement => root.querySelector(`[data-part='row'][data-id='${id}']`) as HTMLElement;
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};
const key = (element: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  flushSync();
  return event;
};

describe("svelte waterfall chart", () => {
  it("renders the list, header, axis, and open rows", () => {
    const view = mountChart({ spans: TRACE, label: "Trace", defaultExpanded: ["checkout", "cart"], selectedId: "cart", format: ms });
    const root = listOf(view);
    expect(root.getAttribute("aria-label")).toBe("Trace");
    expect(root.querySelectorAll("[data-part='column-header']")).toHaveLength(2);
    expect(root.querySelectorAll("[data-part='axis'] [data-part='tick']").length).toBeGreaterThan(0);
    expect(rowsOf(view)).toHaveLength(5);
    expect(rowById(view, "checkout").getAttribute("aria-level")).toBe("1");
    expect(rowById(view, "cart").getAttribute("aria-selected")).toBe("true");
    expect(root.querySelector("[data-part='tick']")?.textContent).toContain("ms");
  });

  it("selects a span on press and reports it", () => {
    const onSelect = vi.fn();
    const view = mountChart({ spans: TRACE, defaultExpanded: ["checkout"], onSelect, format: ms });
    click(rowById(view, "checkout"));
    expect(onSelect).toHaveBeenCalledWith("checkout");
    expect(rowById(view, "checkout").getAttribute("aria-selected")).toBe("true");
    expect(listOf(view).querySelector("[data-part='mark']")).not.toBeNull();
  });

  it("expands a branch from its toggle without selecting the row", () => {
    const onSelect = vi.fn();
    const onExpandedChange = vi.fn();
    const view = mountChart({ spans: TRACE, onSelect, onExpandedChange, format: ms });
    expect(rowsOf(view)).toHaveLength(1);
    click(rowById(view, "checkout").querySelector("[data-part='indicator']")!);
    expect(onExpandedChange).toHaveBeenLastCalledWith(["checkout"]);
    expect(onSelect).not.toHaveBeenCalled();
    expect(rowsOf(view)).toHaveLength(4);
  });

  it("keeps the expansion a host refuses", () => {
    const onExpandedChange = vi.fn();
    const view = mountChart({ spans: TRACE, onExpandedChange, format: ms }, RefuseHarness);
    click(rowById(view, "checkout").querySelector("[data-part='indicator']")!);
    expect(onExpandedChange).toHaveBeenLastCalledWith(["checkout"]);
    expect(rowsOf(view)).toHaveLength(1);
  });

  it("moves with the keyboard: Right expands and Enter selects", () => {
    const onSelect = vi.fn();
    const view = mountChart({ spans: TRACE, onSelect, format: ms });
    const row = rowById(view, "checkout");
    expect(row.getAttribute("tabindex")).toBe("0");
    row.focus();
    key(listOf(view), "ArrowRight");
    expect(rowsOf(view)).toHaveLength(4);
    key(listOf(view), "Enter");
    expect(onSelect).toHaveBeenCalledWith("checkout");
    expect(rowById(view, "checkout").getAttribute("aria-selected")).toBe("true");
  });

  it("renders the empty row with the host's label", () => {
    const view = mountChart({ spans: [], label: "Trace", emptyLabel: "Nothing here" });
    expect(listOf(view).getAttribute("data-empty")).toBe("");
    const empty = view.querySelector("[data-part='empty']");
    expect(empty?.getAttribute("role")).toBe("listitem");
    expect(empty?.textContent).toBe("Nothing here");
    expect(empty?.querySelector("[role='status']")).not.toBeNull();
  });
});
