import { describe, expect, it } from "vite-plus/test";
import {
  applyMultiSort,
  applySort,
  horizontalSortingStrategy,
  rectSortingStrategy,
  sortingStrategy,
  verticalSortingStrategy,
} from "../src/pure/sortable";
import type { DragItem, SortingInput } from "../src/pure/sortable";
import type { Rect } from "../src/pure/geometry";

const rect = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
});

const item = (id: string, y: number): DragItem => ({ id, rect: rect(0, y, 100, 100) });

// Three contiguous rows of pitch 100, as a vertical list measures them.
const ROWS = [rect(0, 0, 100, 100), rect(0, 100, 100, 100), rect(0, 200, 100, 100)];

const sortInput = (
  activeIndex: number,
  overIndex: number,
  index: number,
  rects: readonly Rect[] = ROWS,
  activeRect?: Rect,
): SortingInput => ({
  rects,
  activeIndex,
  overIndex,
  index,
  ...(activeRect === undefined ? {} : { activeRect }),
});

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

describe("applyMultiSort", () => {
  const order = ["a", "b", "c", "d", "e"];

  it("moves a selected block down after the target, preserving its rendered order", () => {
    expect(applyMultiSort(order, "a", "d", ["a", "c"])).toEqual(["b", "d", "a", "c", "e"]);
  });

  it("moves a selected block up before the target, preserving its rendered order", () => {
    expect(applyMultiSort(order, "d", "b", ["c", "d"])).toEqual(["a", "c", "d", "b", "e"]);
  });

  it("collapses to applySort's answer for a one-item selection", () => {
    expect(applyMultiSort(order, "a", "c", ["a"])).toEqual(["b", "c", "a", "d", "e"]);
    expect(applyMultiSort(order, "d", "b", ["d"])).toEqual(["a", "d", "b", "c", "e"]);
  });

  it("drops unknown or cargo targets without producing a false order", () => {
    expect(applyMultiSort(order, "a", "missing", ["a", "c"])).toEqual(order);
    expect(applyMultiSort(order, "a", "c", ["a", "c"])).toEqual(order);
  });

  it("keeps only measurable selected ids, in the list's order rather than selection order", () => {
    expect(applyMultiSort(order, "a", "e", ["c", "ghost", "a"])).toEqual(["b", "d", "e", "a", "c"]);
  });
});

describe("verticalSortingStrategy", () => {
  // dnd-kit's verticalListSortingStrategy: rows between active and over shift
  // by the active item's height plus the measured gap; everything else is the
  // unit transform.
  it("shifts the rows between active and over down by one slot", () => {
    // a (index 0) dragged onto c (index 2): b slides up into a's slot.
    expect(verticalSortingStrategy(sortInput(0, 2, 1))).toEqual({
      x: 0,
      y: -100,
      scaleX: 1,
      scaleY: 1,
    });
  });

  it("shifts the rows between active and over up when dragging down-to-up", () => {
    // c (index 2) dragged onto a (index 0): b slides down into c's slot.
    expect(verticalSortingStrategy(sortInput(2, 0, 1))).toEqual({
      x: 0,
      y: 100,
      scaleX: 1,
      scaleY: 1,
    });
  });

  it("leaves rows outside the moved range at the unit transform", () => {
    const rects = [
      rect(0, 0, 100, 100),
      rect(0, 100, 100, 100),
      rect(0, 200, 100, 100),
      rect(0, 300, 100, 100),
    ];
    // a onto c: only index 1 (b) moves; index 3 (d) is untouched.
    expect(verticalSortingStrategy(sortInput(0, 2, 3, rects))).toEqual({
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
    });
  });

  it("adds the measured gap between rows to the displacement", () => {
    // Rows of height 100 with an 8px gap: pitch 108, gap 8.
    const gapped = [rect(0, 0, 100, 100), rect(0, 108, 100, 100), rect(0, 216, 100, 100)];
    expect(verticalSortingStrategy(sortInput(0, 2, 1, gapped))).toEqual({
      x: 0,
      y: -108,
      scaleX: 1,
      scaleY: 1,
    });
  });

  it("answers the active row's landing offset at its own index", () => {
    // The active row's transform in dnd-kit is where it would land; the plan
    // skips it (the pointer owns it), but the strategy still answers it.
    expect(verticalSortingStrategy(sortInput(0, 2, 0))).toEqual({
      x: 0,
      y: 200,
      scaleX: 1,
      scaleY: 1,
    });
  });

  it("answers the unit transform outside the moved range, null only without rects", () => {
    // dnd-kit bounds nothing here: an index past the end simply falls outside
    // both displacement branches and answers "stay put". Null is reserved for
    // the cases where no answer exists — no active rect, or the active row's
    // own landing with no over rect to land on.
    expect(verticalSortingStrategy(sortInput(0, 2, 9))).toEqual({
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
    });
    expect(verticalSortingStrategy({ rects: [], activeIndex: 0, overIndex: 0, index: 0 })).toBeNull();
    expect(verticalSortingStrategy(sortInput(0, 2, 0, [ROWS[0] as Rect]))).toBeNull();
  });
});

describe("horizontalSortingStrategy", () => {
  const cols = [rect(0, 0, 100, 40), rect(110, 0, 100, 40), rect(220, 0, 100, 40)];

  it("displaces on x, by width plus gap", () => {
    expect(horizontalSortingStrategy(sortInput(0, 2, 1, cols))).toEqual({
      x: -110,
      y: 0,
      scaleX: 1,
      scaleY: 1,
    });
  });
});

describe("rectSortingStrategy", () => {
  it("moves every row to the rect arrayMove would give it, with scale", () => {
    // dnd-kit's rectSortingStrategy: index 0 (a) moves to index 2's rect.
    // For the displaced row b (index 1), its new rect is a's old rect — so the
    // transform is newRect.origin − oldRect.origin plus a scale ratio.
    const grid = [rect(0, 0, 100, 100), rect(100, 0, 100, 100), rect(200, 0, 100, 100)];
    const transform = rectSortingStrategy(sortInput(0, 2, 1, grid));
    expect(transform).not.toBeNull();
    // b's new rect is a's rect (0,0,100,100); its old rect is (100,0,100,100):
    // translate −100 on x, scale 1.
    expect(transform?.x).toBe(-100);
    expect(transform?.y).toBe(0);
    expect(transform?.scaleX).toBe(1);
    expect(transform?.scaleY).toBe(1);
  });

  it("scales when the destination rect differs in size", () => {
    const mixed = [rect(0, 0, 100, 100), rect(200, 0, 200, 50)];
    // a (index 0, 100x100) onto b (index 1, 200x50): b's new rect is a's old
    // rect... arrayMove(rects, overIndex=1, activeIndex=0) gives [b,a] order —
    // b at index 0 takes a's rect (0,0,100,100): scaleX = 100/200 = 0.5,
    // scaleY = 100/50 = 2, translate = newOrigin − oldOrigin = (0,0)−(200,0).
    const transform = rectSortingStrategy(sortInput(0, 1, 1, mixed));
    expect(transform?.x).toBe(-200);
    expect(transform?.y).toBe(0);
    expect(transform?.scaleX).toBeCloseTo(0.5);
    expect(transform?.scaleY).toBeCloseTo(2);
  });
});

describe("sortingStrategy", () => {
  it("selects the strategy for the orientation", () => {
    expect(sortingStrategy("vertical")).toBe(verticalSortingStrategy);
    expect(sortingStrategy("horizontal")).toBe(horizontalSortingStrategy);
    expect(sortingStrategy("grid")).toBe(rectSortingStrategy);
  });

  it("returns finite unit scale when oldRect is zero-sized in rectSortingStrategy", () => {
    const rects = [rect(0, 0, 100, 40), rect(200, 0, 0, 0)];
    const transform = rectSortingStrategy(sortInput(0, 1, 1, rects));
    expect(transform).toEqual({ x: -200, y: 0, scaleX: 1, scaleY: 1 });
  });
});
