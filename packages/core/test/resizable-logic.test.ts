// The resizable group's pure layout maths: one panel's new size with its
// neighbour absorbing the change, and the controller that maps panel ids onto it.

import { describe, expect, it } from "vite-plus/test";
import { resizableController, resizePanelIn } from "../src/primitives/resizable-logic";

describe("resizePanelIn", () => {
  it.each([
    [[50, 50], 0, 30, [30, 70]],
    [[50, 50], 1, 30, [70, 30]],
    [[20, 30, 50], 1, 40, [20, 40, 40]],
    [[20, 30, 50], 0, 60, [60, 0, 50]],
    [[100], 0, 40, [40]],
    [[], 0, 40, []],
    [[50, 50], 5, 10, [50, 50]],
    [[50, 50], -1, 10, [50, 50]],
    [[50, 50], 0, Number.NaN, [50, 50]],
  ])("%o with panel %i at %d is %o", (sizes, index, size, expected) => {
    expect(resizePanelIn(sizes, index, size)).toEqual(expected);
  });

  it("never mutates the given layout", () => {
    const sizes = Object.freeze([50, 50]);
    resizePanelIn(sizes, 0, 20);
    expect(sizes).toEqual([50, 50]);
  });
});

describe("resizableController", () => {
  const panels = [
    { id: "nav", defaultSize: 25 },
    { id: "main", defaultSize: 75 },
  ];
  /** A group whose `adjust` moves the pair around one separator, as the primitive's does. */
  function fake(initial: number[]) {
    let current = initial;
    return {
      api: {
        sizes: () => current,
        adjust: (index: number, move: number) => {
          const next = [...current];
          next[index] = (next[index] ?? 0) + move;
          next[index + 1] = (next[index + 1] ?? 0) - move;
          current = next;
        },
      },
      now: () => current,
    };
  }

  it("resizes by id, collapses, expands and answers isCollapsed", () => {
    const group = fake([25, 75]);
    const controller = resizableController(group.api, () => panels);
    controller.resize("nav", "40");
    expect(group.now()).toEqual([40, 60]);
    controller.collapse("nav");
    expect(group.now()).toEqual([0, 100]);
    expect(controller.isCollapsed("nav")).toBe(true);
    controller.expand("nav");
    expect(group.now()).toEqual([25, 75]);
    expect(controller.isCollapsed("nav")).toBe(false);
    controller.resize([10, 90]);
    expect(controller.getLayout()).toEqual([10, 90]);
    expect(controller.sizes()).toEqual([10, 90]);
  });

  it("walks a three-panel target layout one separator at a time, the last panel included", () => {
    const group = fake([20, 30, 50]);
    const controller = resizableController(group.api, () => [
      { id: "a", defaultSize: 20 },
      { id: "b", defaultSize: 30 },
      { id: "c", defaultSize: 50 },
    ]);
    controller.resize([10, 50, 40]);
    expect(group.now()).toEqual([10, 50, 40]);
    controller.resize("c", 60);
    expect(group.now()).toEqual([10, 30, 60]);
  });

  it("ignores an unknown id and an unreadable size", () => {
    const group = fake([25, 75]);
    const controller = resizableController(group.api, () => panels);
    controller.resize("missing", 10);
    controller.resize("nav", "wide");
    controller.collapse("missing");
    expect(group.now()).toEqual([25, 75]);
    expect(controller.isCollapsed("missing")).toBe(false);
  });
});
