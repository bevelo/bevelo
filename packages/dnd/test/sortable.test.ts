import { describe, expect, it } from "vite-plus/test";
import { applySort, sortableStrategy } from "../src/sortable";
import type { DragItem } from "../src/sortable";
import { closestCenter } from "../src/collision";
import type { CollisionInput } from "../src/collision";
import type { Rect } from "../src/geometry";

const rect = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
});

const item = (id: string, y: number): DragItem => ({ id, rect: rect(0, y, 100, 100) });

describe("applySort", () => {
  const items = [item("a", 0), item("b", 100), item("c", 200), item("d", 300)];

  it("moves the active item down onto the over item's slot", () => {
    expect(applySort(items, "a", "c")).toEqual(["b", "c", "a", "d"]);
  });

  it("moves the active item up onto the over item's slot", () => {
    expect(applySort(items, "d", "b")).toEqual(["a", "d", "b", "c"]);
  });

  it("keeps the other items' relative order", () => {
    expect(applySort(items, "b", "d")).toEqual(["a", "c", "d", "b"]);
  });

  it("returns the order unchanged when the ids are missing or equal", () => {
    expect(applySort(items, "a", "a")).toEqual(["a", "b", "c", "d"]);
    expect(applySort(items, "nope", "b")).toEqual(["a", "b", "c", "d"]);
    expect(applySort(items, "b", "nope")).toEqual(["a", "b", "c", "d"]);
  });

  it("handles an empty list and a single item", () => {
    expect(applySort([], "a", "b")).toEqual([]);
    expect(applySort([item("a", 0)], "a", "a")).toEqual(["a"]);
  });

  it("never mutates the input and always returns a new array", () => {
    const source = [item("a", 0), item("b", 100)];
    const result = applySort(source, "a", "b");
    expect(source.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(result).not.toBe(source as unknown as string[]);
    expect(result).toEqual(["b", "a"]);
  });
});

describe("sortableStrategy", () => {
  const input = (active: Rect, candidates: readonly { id: string; rect: Rect }[]): CollisionInput => ({
    active: { id: "active", rect: active },
    candidates,
  });

  it("ignores a candidate off the vertical list's axis", () => {
    // "aside" has the same centre y as the active rect, so plain centre distance
    // would pick it; the vertical strategy must prefer the row it shares a column
    // with, which is what "before/after in a list" means.
    const hit = sortableStrategy("vertical")(
      input(rect(0, 100, 100, 40), [
        { id: "aside", rect: rect(300, 100, 100, 40) },
        { id: "row-above", rect: rect(0, 0, 100, 40) },
      ]),
    );
    expect(hit?.id).toBe("row-above");
    expect(hit?.score).toBe(100);
  });

  it("falls back to the axis distance when nothing shares the axis", () => {
    const hit = sortableStrategy("vertical")(
      input(rect(0, 100, 100, 40), [
        { id: "aside", rect: rect(300, 40, 100, 40) },
        { id: "aside-far", rect: rect(300, 400, 100, 40) },
      ]),
    );
    expect(hit?.id).toBe("aside");
  });

  it("mirrors the same rule horizontally", () => {
    const hit = sortableStrategy("horizontal")(
      input(rect(100, 0, 40, 100), [
        { id: "below", rect: rect(100, 300, 40, 100) },
        { id: "before", rect: rect(0, 0, 40, 100) },
      ]),
    );
    expect(hit?.id).toBe("before");
    expect(hit?.score).toBe(100);
  });

  it("defers to closestCenter for a grid", () => {
    const grid = input(rect(0, 0, 100, 100), [
      { id: "far", rect: rect(500, 500, 100, 100) },
      { id: "near", rect: rect(120, 0, 100, 100) },
    ]);
    expect(sortableStrategy("grid")(grid)).toEqual(closestCenter(grid));
  });

  it("is undefined with no candidates", () => {
    expect(sortableStrategy("vertical")(input(rect(0, 0, 10, 10), []))).toBeUndefined();
    expect(sortableStrategy("horizontal")(input(rect(0, 0, 10, 10), []))).toBeUndefined();
  });

  describe("slot rule", () => {
    // Three rows, centres at y = 50, 150, 250. The active rect is the row's
    // translated position; originRect is its slot — the fresh measurement a
    // binding pins separately when the pinned rect cannot serve as the origin.
    // Hysteresis is off so each call answers the pure slot; the dead band has
    // its own case below.
    const rows = [
      { id: "a", rect: rect(0, 0, 100, 100) },
      { id: "b", rect: rect(0, 100, 100, 100) },
      { id: "c", rect: rect(0, 200, 100, 100) },
    ];
    const slotInput = (
      activeId: string,
      index: number,
      y: number,
      originY = rows.findIndex((row) => row.id === activeId) * 100,
    ): CollisionInput => ({
      active: {
        id: activeId,
        rect: rect(0, y, 100, 100),
        index,
        originRect: rect(0, originY, 100, 100),
      },
      candidates: rows.filter((row) => row.id !== activeId),
    });
    const slot = () => sortableStrategy("vertical", { hysteresis: 0 });

    it("answers nothing while the drag has not reached the next row's middle", () => {
      const strategy = slot();
      // The reported bug: the first row nudged a few pixels used to come back
      // "over" the row below and reorder on release.
      expect(strategy(slotInput("a", 0, 20))?.id).toBeUndefined();
      expect(strategy(slotInput("a", 0, 99))?.id).toBeUndefined();
      expect(strategy(slotInput("b", 1, 120))?.id).toBeUndefined();
      expect(strategy(slotInput("b", 1, 80))?.id).toBeUndefined();
    });

    it("flips the slot once the centre passes a middle", () => {
      const strategy = slot();
      expect(strategy(slotInput("a", 0, 101))?.id).toBe("b");
      // Two middles down is still one answer: the item after the last passed
      // middle is the over id, however far the drag travelled.
      expect(strategy(slotInput("a", 0, 200))?.id).toBe("c");
      expect(strategy(slotInput("b", 1, -60))?.id).toBe("a");
      // c on b's middle going up swaps with b; past a's middle too it reaches a.
      expect(strategy(slotInput("c", 2, 100))?.id).toBe("b");
      expect(strategy(slotInput("c", 2, -60))?.id).toBe("a");
    });

    it("resolves a midpoint tie toward the direction of travel", () => {
      const strategy = slot();
      // A keyboard step lands exactly on the next middle: forward travel counts
      // the tie, so one press is one slot.
      expect(strategy(slotInput("a", 0, 100))?.id).toBe("b");
      expect(strategy(slotInput("b", 1, 0))?.id).toBe("a");
      // Past both ends there is no slot left: the edge items stay home however
      // far the drag goes.
      expect(strategy(slotInput("a", 0, -60))?.id).toBeUndefined();
      expect(strategy(slotInput("c", 2, 300))?.id).toBeUndefined();
    });

    it("reads direction against the fresh slot, not the pinned rect", () => {
      const strategy = slot();
      // The list scrolled up under a still pointer: the pinned rect and delta
      // say the drag travelled up, but the slot moved further, so relative to
      // the list the item is travelling down and the middle tie counts.
      const hit = strategy({
        active: {
          id: "b",
          rect: rect(0, -100, 100, 100), // pinned y=100 + delta -200, centre -50
          index: 1,
          originRect: rect(0, -200, 100, 100), // the slot after the scroll, centre -150
        },
        candidates: [
          { id: "a", rect: rect(0, -300, 100, 100) }, // middle -250
          { id: "c", rect: rect(0, -100, 100, 100) }, // middle -50: exactly the tie
        ],
      });
      expect(hit?.id).toBe("c");
    });

    it("holds the slot inside the dead band while the centre jitters", () => {
      const strategy = sortableStrategy("vertical"); // band: 0.25 * 100 = 25 px
      expect(strategy(slotInput("a", 0, 101))?.id).toBe("b"); // over b's slot now
      // Jitter back before b's middle: still inside the band, still "b".
      expect(strategy(slotInput("a", 0, 90))?.id).toBe("b");
      // Well past the band the home slot takes the answer back — undefined,
      // because slot 0 is a's own.
      expect(strategy(slotInput("a", 0, 50))?.id).toBeUndefined();
    });
  });

  describe("hysteresis", () => {
    // Three rows, centres at y = 20, 120, 220; the active rect is 40 tall, so the
    // default band is 0.25 * 40 = 10px of score, ±5px around each midpoint.
    const rows = [
      { id: "a", rect: rect(0, 0, 100, 40) },
      { id: "b", rect: rect(0, 100, 100, 40) },
      { id: "c", rect: rect(0, 200, 100, 40) },
    ];
    const at = (strategy: ReturnType<typeof sortableStrategy>, y: number) =>
      strategy(input(rect(0, y - 20, 100, 40), rows))?.id;

    it("keeps the over id while a challenger is inside the band", () => {
      const strategy = sortableStrategy("vertical");
      expect(at(strategy, 80)).toBe("b"); // past the a/b midpoint at 70
      expect(at(strategy, 66)).toBe("b"); // jitter back before it: still b
      expect(at(strategy, 40)).toBe("a"); // well past the band: a takes over
      expect(at(strategy, 74)).toBe("a"); // inside the band again: a holds
      expect(at(strategy, 78)).toBe("b"); // past midpoint + margin/2: b returns
    });

    it("answers the pure argmin when hysteresis is zero", () => {
      const strategy = sortableStrategy("vertical", { hysteresis: 0 });
      expect(at(strategy, 80)).toBe("b");
      expect(at(strategy, 66)).toBe("a"); // no memory: the nearer row wins at once
    });

    it("forgets the band when a different item starts dragging", () => {
      const strategy = sortableStrategy("vertical");
      // The first drag settles on "a"; its stick must not leak into the next drag.
      const first = { active: { id: "first", rect: rect(0, 10, 100, 40) }, candidates: rows };
      expect(strategy(first)?.id).toBe("a");
      // The second drag's first sample sits just past the a/b midpoint, inside
      // the band a leaked stick would have covered: the argmin answers "b".
      const second = { active: { id: "second", rect: rect(0, 52, 100, 40) }, candidates: rows };
      expect(strategy(second)?.id).toBe("b");
      // From then on the new drag's own band applies: jitter back before the
      // midpoint and "b" still holds.
      const jittered = { active: { id: "second", rect: rect(0, 46, 100, 40) }, candidates: rows };
      expect(strategy(jittered)?.id).toBe("b");
    });
  });
});
