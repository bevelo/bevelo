// The waterfall chart's contract: geometry as custom properties the stylesheet
// reads, a list of rows whose accessible name carries the numbers, one roving tab
// stop, and a collapse that hides a subtree while leaving its toggle behind.
//
// The geometry is asserted twice: as pure functions on plain numbers (so the
// scale and the tick algorithm are pinned without a DOM) and again through the
// rendered attributes (so the view cannot invent a different coordinate space).

import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  visibleWaterfallRows,
  waterfallChart,
  waterfallFormat,
  waterfallPercentAt,
  waterfallPlacement,
  waterfallRange,
  waterfallTickTimes,
  waterfallTicks,
} from "../src/components/waterfall-chart";
import type { WaterfallSpan } from "../src/components/waterfall-chart";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof waterfallChart>;
type Options = NonNullable<Parameters<typeof waterfallChart>[0]>;

const instances: Instance[] = [];

/** A trace whose roots are the only rows until the host expands them. */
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
  { id: "payment", label: "payments.charge", startMs: 400, durationMs: 470, depth: 2, status: "error" },
];

/** `format` that stays readable in an assertion and never depends on a locale. */
const ms = (value: number): string => String(value) + "ms";

function mount(options: Options = {}): Instance {
  const instance = waterfallChart(options);
  document.body.append(instance.element);
  instances.push(instance);
  return instance;
}

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  document.body.innerHTML = "";
});

const rows = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[data-slot="waterfall-row"]'),
];
const rowById = (root: Element, id: string): HTMLElement | null =>
  root.querySelector<HTMLElement>('[data-slot="waterfall-row"][data-id="' + id + '"]');
const rowIds = (root: Element): string[] =>
  rows(root).map((row) => row.getAttribute("data-id") ?? "");
const variables = (row: HTMLElement): Record<string, string> => {
  const style = row.getAttribute("style") ?? "";
  const out: Record<string, string> = {};
  for (const declaration of style.split(";")) {
    const [name, value] = declaration.split(":");
    if (name?.trim() !== undefined && name?.trim().startsWith("--")) {
      out[name.trim()] = (value ?? "").trim();
    }
  }
  return out;
};
const ticks = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[data-slot="waterfall-tick"]'),
];
const toggles = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("[data-toggle]"),
];
const tabStops = (root: Element): HTMLElement[] =>
  rows(root).filter((row) => row.getAttribute("tabindex") === "0");
const barOf = (root: Element, id: string): Element | null =>
  rowById(root, id)?.querySelector('[data-slot="waterfall-bar"]') ?? null;

const press = (target: Element, key: string): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

describe("waterfallRange", () => {
  it("spans the earliest start and the latest end of every span", () => {
    expect(waterfallRange([])).toEqual([0, 0]);
    expect(waterfallRange([{ id: "a", label: "a", startMs: 40, durationMs: 10, depth: 1 }])).toEqual([
      40, 50,
    ]);
    expect(
      waterfallRange([
        { id: "a", label: "a", startMs: 0, durationMs: 100, depth: 1 },
        { id: "b", label: "b", startMs: 400, durationMs: 100, depth: 2 },
      ]),
    ).toEqual([0, 500]);
  });

  it("treats a negative duration, a missing duration and a non-number as zero", () => {
    expect(
      waterfallRange([
        { id: "a", label: "a", startMs: 10, durationMs: -50, depth: 1 },
        { id: "b", label: "b", startMs: 20, durationMs: Number.NaN, depth: 1 },
        { id: "c", label: "c", startMs: Number.NaN, durationMs: 5, depth: 1 },
      ]),
    ).toEqual([0, 20]);
  });
});

describe("waterfallPercentAt and waterfallPlacement", () => {
  it("follows the scale, across three data sets", () => {
    // One span fills the axis.
    const single = waterfallRange([{ id: "a", label: "a", startMs: 0, durationMs: 500, depth: 1 }]);
    expect(waterfallPlacement({ id: "a", label: "a", startMs: 0, durationMs: 500, depth: 1 }, single)).toEqual({
      start: 0,
      size: 100,
    });

    // Two spans that share the axis: 100 of 500 is a fifth, and 400 starts at 80%.
    const spaced = waterfallRange([
      { id: "a", label: "a", startMs: 0, durationMs: 100, depth: 1 },
      { id: "b", label: "b", startMs: 400, durationMs: 100, depth: 1 },
    ]);
    expect(waterfallPlacement({ id: "a", label: "a", startMs: 0, durationMs: 100, depth: 1 }, spaced)).toEqual({
      start: 0,
      size: 20,
    });
    expect(waterfallPlacement({ id: "b", label: "b", startMs: 400, durationMs: 100, depth: 1 }, spaced)).toEqual({
      start: 80,
      size: 20,
    });

    // Thirds: 125 of 375 rounds to four decimals, which is what the attribute holds.
    const thirds = waterfallRange([
      { id: "a", label: "a", startMs: 0, durationMs: 250, depth: 1 },
      { id: "b", label: "b", startMs: 125, durationMs: 250, depth: 2 },
    ]);
    expect(waterfallPlacement({ id: "b", label: "b", startMs: 125, durationMs: 250, depth: 2 }, thirds)).toEqual({
      start: 33.3333,
      size: 66.6667,
    });
  });

  it("clamps to the ends and answers 0 for a range with no width", () => {
    expect(waterfallPercentAt(-100, [0, 200])).toBe(0);
    expect(waterfallPercentAt(500, [0, 200])).toBe(100);
    expect(waterfallPercentAt(50, [200, 200])).toBe(0);
    expect(waterfallPercentAt(Number.NaN, [0, 200])).toBe(0);
  });
});

describe("waterfallTickTimes and waterfallTicks", () => {
  it("puts the ticks on round steps and leaves a step of room after the last one", () => {
    // 920 wide, at most 5 ticks: 920/6 wants 153, so the step is 200 and 800 is
    // dropped because its label would run past the axis.
    expect(waterfallTickTimes([0, 920], 5)).toEqual([0, 200, 400, 600]);
    expect(waterfallTickTimes([0, 1000], 5)).toEqual([0, 200, 400, 600, 800]);
    expect(waterfallTickTimes([0, 100], 5)).toEqual([0, 20, 40, 60, 80]);
  });

  it("labels them with the chart's format and places them by percentage", () => {
    const chartTicks = waterfallTicks([0, 1000], 5, ms);
    expect(chartTicks.map((tick) => tick.label)).toEqual(["0ms", "200ms", "400ms", "600ms", "800ms"]);
    expect(chartTicks.map((tick) => tick.position)).toEqual([0, 20, 40, 60, 80]);
  });

  it("still answers one tick for a range that is one instant or no width at all", () => {
    expect(waterfallTickTimes([120, 120], 5)).toEqual([120]);
    expect(waterfallTickTimes([0, 200], 0)).toEqual([0]);
  });

  it("reads milliseconds, seconds and minutes", () => {
    expect(waterfallFormat(120)).toMatch(/^120\s?ms$/u);
    expect(waterfallFormat(1500)).toMatch(/^1\.5\s?secs?$/u);
    expect(waterfallFormat(90_000)).toMatch(/^1\.5\s?mins?$/u);
  });
});

describe("visibleWaterfallRows", () => {
  it("keeps a branch's children out until it is expanded", () => {
    expect(visibleWaterfallRows(TRACE, []).map((row) => row.span.id)).toEqual(["checkout"]);
    expect(visibleWaterfallRows(TRACE, ["checkout"]).map((row) => row.span.id)).toEqual([
      "checkout",
      "auth",
      "cart",
      "payment",
    ]);
    expect(visibleWaterfallRows(TRACE, ["checkout", "cart"]).map((row) => row.span.id)).toEqual([
      "checkout",
      "auth",
      "cart",
      "cart-db",
      "payment",
    ]);
  });

  it("counts only children that exist, and survives a malformed cycle", () => {
    const broken: readonly WaterfallSpan[] = [
      { id: "a", label: "a", startMs: 0, durationMs: 10, depth: 1, children: ["missing", "b"] },
      { id: "b", label: "b", startMs: 0, durationMs: 10, depth: 2, children: ["a"] },
    ];
    const collapsed = visibleWaterfallRows(broken, []);
    expect(collapsed.map((row) => row.span.id)).toEqual(["a"]);
    expect(collapsed[0]?.branch).toBe(true);
    expect(visibleWaterfallRows(broken, ["a"]).map((row) => row.span.id)).toEqual(["a", "b"]);
    // b's child is a, which is already rendered: the walk terminates either way.
    expect(visibleWaterfallRows(broken, ["a", "b"]).map((row) => row.span.id)).toEqual(["a", "b"]);
  });

  it("reports depth as the level, clamped to at least 1", () => {
    const rows_ = visibleWaterfallRows(
      [
        { id: "a", label: "a", startMs: 0, durationMs: 1, depth: 0 },
        { id: "b", label: "b", startMs: 0, durationMs: 1, depth: -3 },
      ],
      [],
    );
    expect(rows_.map((row) => row.level)).toEqual([1, 1]);
  });
});

describe("waterfallChart", () => {
  it("renders a labelled list with the header row, the rows and the empty state", () => {
    const instance = mount({ spans: TRACE, label: "Checkout trace" });
    const root = instance.element;
    expect(root.getAttribute("role")).toBe("list");
    expect(root.getAttribute("aria-label")).toBe("Checkout trace");
    expect(root.getAttribute("data-slot")).toBe("waterfall");
    expect(root.querySelector('[data-slot="waterfall-header-row"]')?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(root.querySelectorAll('[data-slot="waterfall-column-header"]').length).toBe(2);
    expect(rowIds(root)).toEqual(["checkout"]);
    expect(root.hasAttribute("data-empty")).toBe(false);
  });

  it("writes the bar percentages and the depth as custom properties", () => {
    const instance = mount({
      spans: TRACE,
      defaultExpanded: ["checkout", "cart"],
    });
    const root = instance.element;
    const cart = rowById(root, "cart");
    const cartDb = rowById(root, "cart-db");
    expect(cart).not.toBeNull();
    expect(cartDb).not.toBeNull();
    // The axis is 0..920 for the whole trace, open or closed. The size is the
    // rounded ends subtracted, so start + size lands exactly on the rounded end.
    expect(variables(cart as HTMLElement)).toEqual({
      "--waterfall-level": "2",
      "--waterfall-start": "8.6957%",
      "--waterfall-size": "33.6956%",
    });
    expect(variables(cartDb as HTMLElement)["--waterfall-level"]).toBe("3");
    expect(cart?.getAttribute("data-level")).toBe("2");
    expect(cartDb?.getAttribute("aria-level")).toBe("3");
    expect(barOf(root, "cart")).not.toBeNull();
  });

  it("draws the ticks from the time scale", () => {
    const instance = mount({ spans: TRACE, format: ms, maxTicks: 5 });
    const rendered = ticks(instance.element);
    expect(rendered.map((tick) => tick.textContent)).toEqual(["0ms", "200ms", "400ms", "600ms"]);
    expect(rendered[1]?.getAttribute("style")).toBe("--waterfall-tick: 21.7391%");
    expect(
      instance.element.querySelector('[data-slot="waterfall-axis"]')?.getAttribute("aria-hidden"),
    ).toBe("true");
  });

  it("keeps a branch's children out of the DOM and its toggle in it", () => {
    const reports: string[][] = [];
    const instance = mount({
      spans: TRACE,
      defaultExpanded: ["checkout"],
      onExpandedChange: (ids) => reports.push(ids),
    });
    const root = instance.element;
    expect(rowIds(root)).toEqual(["checkout", "auth", "cart", "payment"]);
    const toggle = rowById(root, "checkout")?.querySelector<HTMLElement>("[data-toggle]");
    expect(toggle).not.toBeNull();
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");

    toggle?.click();
    flush();

    expect(rowIds(root)).toEqual(["checkout"]);
    expect(reports).toEqual([[]]);
    // The toggle survives the collapse, and now says so.
    const after = rowById(root, "checkout")?.querySelector<HTMLElement>("[data-toggle]");
    expect(after).not.toBeNull();
    expect(after?.getAttribute("aria-expanded")).toBe("false");
    expect(after?.getAttribute("aria-label")).toBe("Expand");
    expect(rowById(root, "checkout")?.hasAttribute("data-expanded")).toBe(false);
  });

  it("only gives a toggle to a span whose children exist", () => {
    const instance = mount({
      spans: [
        { id: "a", label: "a", startMs: 0, durationMs: 10, depth: 1, children: ["nowhere"] },
        { id: "b", label: "b", startMs: 0, durationMs: 10, depth: 1 },
      ],
    });
    expect(toggles(instance.element).length).toBe(0);
    expect(rows(instance.element).length).toBe(2);
  });

  it("reports a selected span on a press and marks it", () => {
    const chosen: string[] = [];
    const instance = mount({
      spans: TRACE,
      defaultExpanded: ["checkout"],
      format: ms,
      onSelect: (id) => chosen.push(id),
    });
    const root = instance.element;
    expect(root.querySelector('[data-slot="waterfall-mark"]')).toBeNull();

    rowById(root, "auth")?.click();
    flush();

    expect(chosen).toEqual(["auth"]);
    expect(rowById(root, "auth")?.getAttribute("aria-selected")).toBe("true");
    expect(rowById(root, "cart")?.hasAttribute("aria-selected")).toBe(false);
    expect(rowById(root, "auth")?.hasAttribute("data-selected")).toBe(true);
    const mark = root.querySelector<HTMLElement>('[data-slot="waterfall-mark"]');
    expect(mark?.getAttribute("style")).toBe("--waterfall-mark: 1.3043%");
    expect(mark?.textContent).toBe("12ms");

    // Pressing the same row again reports nothing: a selection did not change.
    rowById(root, "auth")?.click();
    flush();
    expect(chosen).toEqual(["auth"]);
  });

  it("does not select the row when its toggle is pressed", () => {
    const chosen: string[] = [];
    const instance = mount({
      spans: TRACE,
      defaultExpanded: ["checkout"],
      onSelect: (id) => chosen.push(id),
    });
    rowById(instance.element, "checkout")
      ?.querySelector<HTMLElement>("[data-toggle]")
      ?.click();
    flush();
    expect(chosen).toEqual([]);
  });

  it("lets the host control the selection and the expansion", () => {
    const instance = mount({ spans: TRACE, selectedId: "cart", expanded: ["checkout"] });
    const root = instance.element;
    expect(rowById(root, "cart")?.getAttribute("aria-selected")).toBe("true");

    rowById(root, "auth")?.click();
    flush();
    // Controlled: the press is reported but the rendered selection is the host's.
    expect(rowById(root, "auth")?.hasAttribute("aria-selected")).toBe(false);
    expect(rowById(root, "cart")?.getAttribute("aria-selected")).toBe("true");

    instance.update({ spans: TRACE, selectedId: "auth", expanded: ["checkout", "cart"] });
    flush();
    expect(rowById(root, "auth")?.getAttribute("aria-selected")).toBe("true");
    expect(rowById(root, "cart-db")).not.toBeNull();
  });

  it("spells the numbers out in the row's accessible name, and hides the bar", () => {
    const instance = mount({ spans: TRACE, format: ms });
    const row = rowById(instance.element, "checkout");
    expect(row?.getAttribute("aria-label")).toBe(
      "POST /checkout, starts at 0ms, lasts 920ms",
    );
    expect(row?.querySelector('[data-part="cell"]')?.textContent).toBe("920ms");
    expect(barOf(instance.element, "checkout")?.getAttribute("aria-hidden")).toBe("true");
    expect(row?.querySelector('[data-slot="waterfall-row-header"]')?.textContent).toBe(
      "POST /checkout",
    );
  });

  it("says a status out loud unless it is ok", () => {
    const instance = mount({
      spans: [
        { id: "bad", label: "bad", startMs: 0, durationMs: 10, depth: 1, status: "error" },
        { id: "warn", label: "warn", startMs: 0, durationMs: 10, depth: 1, status: "warning" },
        { id: "fine", label: "fine", startMs: 0, durationMs: 10, depth: 1, status: "ok" },
      ],
      format: ms,
    });
    const root = instance.element;
    expect(rowById(root, "bad")?.getAttribute("data-status")).toBe("error");
    expect(rowById(root, "bad")?.getAttribute("aria-label")).toBe(
      "bad, starts at 0ms, lasts 10ms, error",
    );
    expect(rowById(root, "warn")?.getAttribute("aria-label")).toBe(
      "warn, starts at 0ms, lasts 10ms, warning",
    );
    expect(rowById(root, "fine")?.getAttribute("aria-label")).toBe(
      "fine, starts at 0ms, lasts 10ms",
    );
  });

  it("keeps one roving tab stop, and moves it with the arrow keys", () => {
    const instance = mount({ spans: TRACE, defaultExpanded: ["checkout"] });
    const root = instance.element;
    expect(tabStops(root).length).toBe(1);
    expect(tabStops(root)[0]?.getAttribute("data-id")).toBe("checkout");

    rows(root)[0]?.focus();
    press(rows(root)[0] as Element, "ArrowDown");
    flush();

    expect(document.activeElement?.getAttribute("data-id")).toBe("auth");
    expect(tabStops(root).length).toBe(1);
    expect(tabStops(root)[0]?.getAttribute("data-id")).toBe("auth");

    press(document.activeElement as Element, "End");
    flush();
    expect(document.activeElement?.getAttribute("data-id")).toBe("payment");

    press(document.activeElement as Element, "Home");
    flush();
    expect(document.activeElement?.getAttribute("data-id")).toBe("checkout");
  });

  it("expands with ArrowRight and collapses with ArrowLeft", () => {
    const instance = mount({ spans: TRACE });
    const root = instance.element;
    rows(root)[0]?.focus();

    press(document.activeElement as Element, "ArrowRight");
    flush();
    expect(rowIds(root)).toEqual(["checkout", "auth", "cart", "payment"]);
    expect(document.activeElement?.getAttribute("data-id")).toBe("checkout");

    // Right on an open branch has nowhere to go: it is not a grid movement.
    press(document.activeElement as Element, "ArrowRight");
    flush();
    expect(rowIds(root)).toEqual(["checkout", "auth", "cart", "payment"]);

    press(document.activeElement as Element, "ArrowLeft");
    flush();
    expect(rowIds(root)).toEqual(["checkout"]);

    // Left on a closed branch is not the parent's: the branch is already shut.
    press(document.activeElement as Element, "ArrowLeft");
    flush();
    expect(rowIds(root)).toEqual(["checkout"]);
  });

  it("selects with Enter, and never selects through the toggle", () => {
    const chosen: string[] = [];
    const instance = mount({
      spans: TRACE,
      defaultExpanded: ["checkout"],
      onSelect: (id) => chosen.push(id),
    });
    const root = instance.element;
    rows(root)[1]?.focus();
    press(document.activeElement as Element, "Enter");
    flush();
    expect(chosen).toEqual(["auth"]);
    expect(rowById(root, "auth")?.getAttribute("aria-selected")).toBe("true");

    const toggle = rowById(root, "cart")?.querySelector<HTMLElement>("[data-toggle]");
    toggle?.focus();
    const event = press(toggle as Element, "Enter");
    flush();
    // The button's own Enter is the expansion, not a selection of the row.
    expect(chosen).toEqual(["auth"]);
    expect(event.defaultPrevented).toBe(false);
  });

  it("moves the tab stop out of a subtree that collapses under it", () => {
    const instance = mount({ spans: TRACE, defaultExpanded: ["checkout", "cart"] });
    const root = instance.element;
    rows(root)[3]?.focus();
    expect(document.activeElement?.getAttribute("data-id")).toBe("cart-db");

    instance.api.toggle("cart");
    flush();

    expect(rowIds(root)).toEqual(["checkout", "auth", "cart", "payment"]);
    expect(tabStops(root).length).toBe(1);
    expect(tabStops(root)[0]?.getAttribute("data-id")).not.toBe("cart-db");
  });

  it("keeps the scale when a branch closes", () => {
    const instance = mount({ spans: TRACE, defaultExpanded: ["checkout"] });
    const root = instance.element;
    const before = variables(rowById(root, "payment") as HTMLElement);
    instance.api.toggle("checkout");
    flush();
    instance.api.toggle("checkout");
    flush();
    expect(variables(rowById(root, "payment") as HTMLElement)).toEqual(before);
  });

  it("drops the mark when the selected span is hidden", () => {
    const instance = mount({
      spans: TRACE,
      defaultExpanded: ["checkout"],
      selectedId: "cart",
      expanded: ["checkout"],
    });
    const root = instance.element;
    expect(root.querySelector('[data-slot="waterfall-mark"]')).not.toBeNull();
    instance.update({ spans: TRACE, selectedId: "cart", expanded: [] });
    flush();
    expect(root.querySelector('[data-slot="waterfall-mark"]')).toBeNull();
  });

  it("renders one empty row and no bars when there are no spans", () => {
    const instance = mount({ spans: [], label: "Trace", emptyLabel: "Nothing traced" });
    const root = instance.element;
    expect(root.getAttribute("role")).toBe("list");
    expect(root.hasAttribute("data-empty")).toBe(true);
    expect(rows(root).length).toBe(0);
    expect(ticks(root).length).toBe(1);
    const items = [...root.querySelectorAll('[role="listitem"]')];
    expect(items.length).toBe(1);
    expect(items[0]?.textContent).toBe("Nothing traced");
    expect(tabStops(root).length).toBe(0);
  });

  it("reports the visible and expanded ids, and toggles through the api", () => {
    const instance = mount({ spans: TRACE, defaultExpanded: ["checkout"] });
    expect(instance.api.visibleIds()).toEqual(["checkout", "auth", "cart", "payment"]);
    expect(instance.api.expandedIds()).toEqual(["checkout"]);
    instance.api.toggle("cart");
    flush();
    expect(instance.api.expandedIds()).toEqual(["checkout", "cart"]);
    expect(instance.api.visibleIds()).toEqual(["checkout", "auth", "cart", "cart-db", "payment"]);
    instance.api.select("cart");
    flush();
    expect(instance.api.selectedId).toBe("cart");
    expect(rowById(instance.element, "cart")?.getAttribute("aria-selected")).toBe("true");
  });

  it("stops listening once it is disposed", () => {
    const chosen: string[] = [];
    const instance = waterfallChart({
      spans: TRACE,
      defaultExpanded: ["checkout"],
      onSelect: (id) => chosen.push(id),
    });
    document.body.append(instance.element);
    const root = instance.element;
    expect(tabStops(root).length).toBe(1);
    instance.dispose();
    rows(root)[1]?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(chosen).toEqual([]);
    // Disposing twice is a no-op, which is what an adapter that unmounts during a
    // failed mount relies on.
    instance.dispose();
  });
});
