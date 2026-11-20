import { describe, expect, it } from "vite-plus/test";
import { singlePlan, sortablePlan } from "../src/live/plan";
import type { SortablePlanItem } from "../src/live/plan";

/** A row box: the plan reads origins, so width and height are only here to look real. */
function item(id: string, x: number, y: number, width = 240, height = 100): SortablePlanItem {
  return { id, rect: { x, y, width, height } };
}

/** A column of rows: height plus gap is the pitch the displaced rows travel. */
function column(count: number, height = 100, gap = 10): SortablePlanItem[] {
  return Array.from({ length: count }, (_, index) => item("i" + index, 0, index * (height + gap), 240, height));
}

/** A rail of equal cards: width plus gap is the pitch. */
function rail(count: number, width = 100, gap = 10): SortablePlanItem[] {
  return Array.from({ length: count }, (_, index) => item("i" + index, index * (width + gap), 0, width, 40));
}

describe("sortablePlan vertical list", () => {
  it("moves the rows between the active and the over one slot up, and leaves the active out", () => {
    // 3rd row dragged onto the 6th: rows 4, 5 and 6 close the gap left behind.
    const plan = sortablePlan({ items: column(8), activeId: "i2", overId: "i5" });

    expect([...plan.keys()]).toEqual(["i3", "i4", "i5"]);
    expect(plan.get("i3")).toEqual({ x: 0, y: -110 });
    expect(plan.get("i4")).toEqual({ x: 0, y: -110 });
    expect(plan.get("i5")).toEqual({ x: 0, y: -110 });
    // The active item follows the pointer, so a plan entry for it would fight the drag
    // transform; rows outside the moved range are already where they belong.
    expect(plan.has("i2")).toBe(false);
    expect(plan.has("i0")).toBe(false);
    expect(plan.has("i1")).toBe(false);
    expect(plan.has("i6")).toBe(false);
    expect(plan.has("i7")).toBe(false);
    expect(plan.size).toBe(3);
  });

  it("moves the rows between the active and the over one slot down when the drag goes up", () => {
    const plan = sortablePlan({ items: column(8), activeId: "i6", overId: "i2" });

    expect([...plan.keys()]).toEqual(["i2", "i3", "i4", "i5"]);
    expect(plan.get("i2")).toEqual({ x: 0, y: 110 });
    expect(plan.get("i5")).toEqual({ x: 0, y: 110 });
    expect(plan.has("i6")).toBe(false);
  });

  it("uses the measured slot pitch, so a CSS gap is honoured rather than the row height", () => {
    const gapped = sortablePlan({ items: column(4, 100, 10), activeId: "i0", overId: "i2" });
    expect(gapped.get("i1")).toEqual({ x: 0, y: -110 });
    expect(gapped.get("i2")).toEqual({ x: 0, y: -110 });

    // The same list without the gap proves the number came from the rects, not from a
    // constant: the rows are still 100 tall, the step is now 100.
    const gapless = sortablePlan({ items: column(4, 100, 0), activeId: "i0", overId: "i2" });
    expect(gapless.get("i1")).toEqual({ x: 0, y: -100 });
  });
});

describe("sortablePlan horizontal list", () => {
  it("mirrors the vertical rule on the other axis, and keeps the perpendicular axis at zero", () => {
    const plan = sortablePlan({ items: rail(8), activeId: "i2", overId: "i5", orientation: "horizontal" });

    expect([...plan.keys()]).toEqual(["i3", "i4", "i5"]);
    expect(plan.get("i3")).toEqual({ x: -110, y: 0 });
    expect(plan.get("i4")).toEqual({ x: -110, y: 0 });
    expect(plan.get("i5")).toEqual({ x: -110, y: 0 });
    expect(plan.has("i2")).toBe(false);
  });
});

describe("sortablePlan grid", () => {
  it("moves a displaced item by the difference between its slot's top-left and its new one", () => {
    // Three 100x100 cards per row with a 10px gap, then a second row. Dragging the first
    // card onto the last crosses the row boundary, so the plan must move items on both
    // axes instead of pretending the grid is a list.
    const grid: SortablePlanItem[] = [
      item("g0", 0, 0, 100, 100),
      item("g1", 110, 0, 100, 100),
      item("g2", 220, 0, 100, 100),
      item("g3", 0, 110, 100, 100),
      item("g4", 110, 110, 100, 100),
      item("g5", 220, 110, 100, 100),
    ];
    const plan = sortablePlan({ items: grid, activeId: "g0", overId: "g5", orientation: "grid" });

    expect(plan.size).toBe(5);
    expect(plan.get("g1")).toEqual({ x: -110, y: 0 });
    expect(plan.get("g2")).toEqual({ x: -110, y: 0 });
    // g3 takes the top-right slot: right along the row, up across the rows.
    expect(plan.get("g3")).toEqual({ x: 220, y: -110 });
    expect(plan.get("g4")).toEqual({ x: -110, y: 0 });
    expect(plan.get("g5")).toEqual({ x: -110, y: 0 });
    expect(plan.has("g0")).toBe(false);
  });
});

describe("sortablePlan degenerate input", () => {
  it("returns an empty plan when the over id is missing, unknown or the active id itself", () => {
    const items = column(4);
    expect(sortablePlan({ items, activeId: "i0", overId: undefined }).size).toBe(0);
    expect(sortablePlan({ items, activeId: "i0", overId: "i0" }).size).toBe(0);
    expect(sortablePlan({ items, activeId: "i0", overId: "nope" }).size).toBe(0);
    expect(sortablePlan({ items, activeId: "nope", overId: "i2" }).size).toBe(0);
    expect(sortablePlan({ items: [], activeId: "a", overId: "b" }).size).toBe(0);
  });

  it("displaces a disabled row but leaves an unmeasured one out", () => {
    const items: SortablePlanItem[] = [
      item("a", 0, 0),
      { id: "b", rect: { x: 0, y: 110, width: 240, height: 100 }, disabled: true },
      item("c", 0, 220),
      { id: "d", rect: undefined },
      item("e", 0, 330),
    ];
    const plan = sortablePlan({ items, activeId: "a", overId: "e" });

    // dnd-kit's strategies know nothing about disabled: the row still occupies
    // its slot, so it still makes room — leaving it behind would land the rows
    // around it on top of it. The unmeasured row has no slot to answer from.
    expect(plan.has("d")).toBe(false);
    expect([...plan.values()]).not.toContainEqual({ x: 0, y: 0 });
    // Every measurable row between active and over shifts by one active pitch
    // plus the measured 10px gaps: a is 100 tall, slots sit at y = 0, 110, 220,
    // 330 with d's missing rect simply absent from the measurable list.
    expect(plan.get("b")).toEqual({ x: 0, y: -110 });
    expect(plan.get("c")).toEqual({ x: 0, y: -110 });
    expect(plan.get("e")).toEqual({ x: 0, y: -110 });
    expect(plan.has("a")).toBe(false);
  });

  it("treats a broken measurement as no measurement", () => {
    const items: SortablePlanItem[] = [
      item("a", 0, 0),
      { id: "broken", rect: { x: Number.NaN, y: 110, width: 240, height: 100 } },
      item("c", 0, 220),
    ];
    const plan = sortablePlan({ items, activeId: "a", overId: "c" });

    expect(plan.has("broken")).toBe(false);
    expect(plan.get("c")).toEqual({ x: 0, y: -220 });
    for (const entry of plan.values()) {
      expect(Number.isNaN(entry.x) || Number.isNaN(entry.y)).toBe(false);
    }
  });
});

describe("sortablePlan purity", () => {
  it("gives an equal plan on a second call and never touches the items it is given", () => {
    const items = column(6, 100, 10);
    const snapshot = items.map((entry) => ({ id: entry.id, rect: { ...entry.rect } }));
    const input = { items, activeId: "i1", overId: "i4" };

    const first = sortablePlan(input);
    const second = sortablePlan(input);

    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(items).toEqual(snapshot);
    expect(items.map((entry) => entry.id)).toEqual(["i0", "i1", "i2", "i3", "i4", "i5"]);
  });
});

describe("singlePlan", () => {
  it("wraps one entry in its own plan, so two holders cannot mutate each other's", () => {
    const plan = singlePlan("overlay", { x: 0, y: 24 });
    expect([...plan.entries()]).toEqual([["overlay", { x: 0, y: 24 }]]);
    expect(singlePlan("overlay", { x: 1, y: 2 })).not.toBe(plan);
  });
});
