import { describe, expect, it } from "vite-plus/test";
import { trackFromRects } from "@bevelo/runtime/geometry";
import type { Axis } from "@bevelo/runtime/geometry";
import { axisOverlap } from "../src/pure/axis-overlap";
import { selection } from "../src/live/plugins";
import { dragReducer, idle, noModifiers, resultOf, shiftOf } from "../src/pure/state";
import type { DragInput, DragLayout, DragState, ListZone } from "../src/pure/state";

function axisZone(id: string, axis: Axis, keys: readonly string[], sizes: readonly number[]): ListZone {
  const starts: number[] = [];
  let total = 0;
  for (const size of sizes) {
    starts.push(total);
    total += size;
  }
  const index = new Map(keys.map((key, i) => [key, i]));
  const track = trackFromRects(
    keys,
    (key) => {
      const i = index.get(key) ?? 0;
      const size = sizes[i] ?? 0;
      return axis === "x" ? { x: starts[i] ?? 0, y: 0, width: size, height: 20 } : { x: 0, y: starts[i] ?? 0, width: 100, height: size };
    },
    axis,
    1,
  );
  return {
    kind: "list",
    id,
    axis,
    frame: axis === "x" ? { x: 0, y: 0, width: total, height: 20 } : { x: 0, y: 0, width: 100, height: total },
    origin: { x: 0, y: 0 },
    track,
  };
}

function layout(zone: ListZone): DragLayout {
  return { zones: [zone] };
}

function start(layoutValue: DragLayout, primary: string, pointer: { x: number; y: number }, input: "pointer" | "keyboard" = "pointer"): DragInput {
  return { type: "start", ids: [primary], primary, input, pointer, layout: layoutValue, modifiers: noModifiers };
}

function move(x: number, y: number): DragInput {
  return { type: "move", pointer: { x, y } };
}

function dragging<Op extends "move">(state: DragState<Op>) {
  if (state.phase !== "dragging") throw new Error("expected dragging, got " + state.phase);
  return state;
}

describe("axisOverlap", () => {
  it("inserts after an overlapped target even when the pointer is before its midpoint", () => {
    const zone = axisZone("rows", "y", ["A", "B", "C", "D"], [20, 20, 20, 20]);
    const reduce = dragReducer<"move">({ plugins: [axisOverlap()] });
    const lifted = reduce(idle, start(layout(zone), "B", { x: 50, y: 30 }));
    const state = dragging(reduce(lifted, move(50, 65)));

    expect(state.target).toMatchObject({ kind: "gap", index: 3, placement: { parentId: "rows", before: null } });
    expect(resultOf(state)).toMatchObject({ operation: "move", ids: ["B"], to: { parentId: "rows", before: null } });
  });

  it("inserts before an overlapped earlier target even when the pointer is after its midpoint", () => {
    const zone = axisZone("rows", "y", ["A", "B", "C", "D"], [20, 20, 20, 20]);
    const reduce = dragReducer<"move">({ plugins: [axisOverlap()] });
    const lifted = reduce(idle, start(layout(zone), "C", { x: 50, y: 50 }));
    const state = dragging(reduce(lifted, move(50, 15)));

    expect(state.target).toMatchObject({ kind: "gap", index: 0, placement: { parentId: "rows", before: "A" } });
    expect(resultOf(state)).toMatchObject({ operation: "move", ids: ["C"], to: { parentId: "rows", before: "A" } });
  });

  it("uses the overlap fraction of the target, so a small dragged row cannot overlap a tall row", () => {
    const zone = axisZone("rows", "y", ["A", "B", "C", "D"], [20, 20, 100, 20]);
    const reduce = dragReducer<"move">({ plugins: [axisOverlap()] });
    const lifted = reduce(idle, start(layout(zone), "B", { x: 50, y: 30 }));

    const upper = dragging(reduce(lifted, move(50, 70)));
    expect(upper.target).toMatchObject({ kind: "gap", index: 1, placement: { parentId: "rows", before: "C" } });
    const lower = dragging(reduce(upper, move(50, 110)));
    expect(lower.target).toMatchObject({ kind: "gap", index: 2, placement: { parentId: "rows", before: "D" } });
  });

  it("applies the same band-overlap rule on a horizontal axis", () => {
    const zone = axisZone("columns", "x", ["A", "B", "C", "D"], [20, 20, 20, 20]);
    const reduce = dragReducer<"move">({ plugins: [axisOverlap()] });
    const lifted = reduce(idle, start(layout(zone), "B", { x: 30, y: 10 }));
    const state = dragging(reduce(lifted, move(65, 10)));

    expect(state.target).toMatchObject({ kind: "gap", index: 3, placement: { parentId: "columns", before: null } });
    expect(resultOf(state)).toMatchObject({ operation: "move", ids: ["B"], to: { parentId: "columns", before: null } });
  });

  it("keeps overlap projection when the primary carries selected rows", () => {
    const zone = axisZone("rows", "y", ["A", "B", "C", "D", "E"], [20, 20, 20, 20, 20]);
    const reduce = dragReducer<"move">({ plugins: [axisOverlap(), selection(() => ["B", "C"])] });
    const lifted = reduce(idle, {
      type: "start",
      ids: ["B", "C"],
      primary: "B",
      input: "pointer",
      pointer: { x: 50, y: 30 },
      layout: layout(zone),
      modifiers: noModifiers,
    });
    const state = dragging(reduce(lifted, move(50, 65)));

    expect(state.target).toMatchObject({ kind: "gap", index: 2, placement: { parentId: "rows", before: "E" } });
    expect(state.target?.kind === "gap" ? state.target.facts : undefined).toBeUndefined();
    expect(state.target?.kind === "gap" ? state.target.siblingShifts : undefined).toBeUndefined();
    expect(resultOf(state)).toMatchObject({ operation: "move", ids: ["B", "C"], to: { parentId: "rows", before: "E" } });
  });

  it("projects a multi-row pointer target as an exact insertion edge in indicator mode", () => {
    const zone = axisZone("rows", "y", ["A", "B", "C", "D", "E"], [20, 20, 20, 20, 20]);
    const reduce = dragReducer<"move">({ plugins: [axisOverlap({ multiSelection: "indicator" }), selection(() => ["B", "C"])] });
    const lifted = reduce(idle, {
      type: "start",
      ids: ["B", "C"],
      primary: "B",
      input: "pointer",
      pointer: { x: 50, y: 30 },
      layout: layout(zone),
      modifiers: noModifiers,
    });
    const state = dragging(reduce(lifted, move(50, 65)));

    expect(state.target).toMatchObject({
      kind: "gap",
      index: 2,
      placement: { parentId: "rows", before: "E" },
      facts: { key: "E", edge: "before" },
      siblingShifts: false,
    });
    expect(shiftOf(state, "D")).toEqual({ x: 0, y: 0 });
    expect(resultOf(state)).toMatchObject({ operation: "move", ids: ["B", "C"], to: { parentId: "rows", before: "E" } });
  });

  it("uses the previous row edge for end insertion in indicator mode", () => {
    const zone = axisZone("rows", "y", ["A", "B", "C", "D", "E"], [20, 20, 20, 20, 20]);
    const reduce = dragReducer<"move">({ plugins: [axisOverlap({ multiSelection: "indicator" }), selection(() => ["B", "C"])] });
    const lifted = reduce(idle, {
      type: "start",
      ids: ["B", "C"],
      primary: "B",
      input: "pointer",
      pointer: { x: 50, y: 30 },
      layout: layout(zone),
      modifiers: noModifiers,
    });
    const state = dragging(reduce(lifted, move(50, 95)));

    expect(state.target).toMatchObject({
      kind: "gap",
      index: 3,
      placement: { parentId: "rows", before: null },
      facts: { key: "E", edge: "after" },
      siblingShifts: false,
    });
  });

  it("projects multi-row keyboard targets as insertion edges in indicator mode", () => {
    const zone = axisZone("rows", "y", ["A", "B", "C", "D", "E"], [20, 20, 20, 20, 20]);
    const reduce = dragReducer<"move">({ plugins: [axisOverlap({ multiSelection: "indicator" }), selection(() => ["B", "C"])] });
    const lifted = reduce(idle, {
      type: "start",
      ids: ["B", "C"],
      primary: "B",
      input: "keyboard",
      pointer: { x: 50, y: 30 },
      layout: layout(zone),
      modifiers: noModifiers,
    });
    const state = dragging(reduce(lifted, { type: "step", direction: "next" }));

    expect(state.target).toMatchObject({
      kind: "gap",
      facts: { key: "E", edge: "before" },
      siblingShifts: false,
    });
    expect(shiftOf(state, "D")).toEqual({ x: 0, y: 0 });
  });

  it("keeps ordinary slot movement for keyboard drags", () => {
    const zone = axisZone("rows", "y", ["A", "B", "C", "D"], [20, 20, 20, 20]);
    const reduce = dragReducer<"move">({ plugins: [axisOverlap()] });
    const lifted = reduce(idle, start(layout(zone), "B", { x: 50, y: 30 }, "keyboard"));
    const state = dragging(reduce(lifted, { type: "step", direction: "next" }));

    expect(state.target).toMatchObject({ kind: "gap", index: 2, placement: { parentId: "rows", before: "D" } });
  });

  it("honours a rejecting policy", () => {
    const zone = axisZone("rows", "y", ["A", "B", "C", "D"], [20, 20, 20, 20]);
    const reduce = dragReducer<"move">({ plugins: [axisOverlap()], policy: () => null });
    const lifted = reduce(idle, start(layout(zone), "B", { x: 50, y: 30 }));
    const state = dragging(reduce(lifted, move(50, 65)));

    expect(state.operation).toBeNull();
    expect(state.target).toBeNull();
    expect(resultOf(state)).toBeNull();
  });

  it("policies the final overlap-adjusted end gap", () => {
    const zone = axisZone("rows", "y", ["A", "B", "C", "D"], [20, 20, 20, 20]);
    const seen: Array<string | null> = [];
    const reduce = dragReducer<"move">({
      plugins: [axisOverlap()],
      policy: ({ gap }) => {
        seen.push(gap?.placement.before ?? null);
        return gap?.placement.before === null ? null : "move";
      },
    });
    const lifted = reduce(idle, start(layout(zone), "B", { x: 50, y: 30 }));
    const state = dragging(reduce(lifted, move(50, 65)));

    expect(seen.at(-1)).toBeNull();
    expect(state.operation).toBeNull();
    expect(state.target).toBeNull();
    expect(resultOf(state)).toBeNull();
  });
});
