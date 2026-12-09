import { describe, expect, it } from "vite-plus/test";
import { dragTransitionEvent } from "../src/pure/lifecycle";
import { boardZones } from "../src/pure/plugins";
import { dragReducer, idle, noModifiers } from "../src/pure/state";
import type { DragInput, DragState } from "../src/pure/state";
import { layoutOf, listZone, rowCentre } from "./drag-fixtures";

const layout = layoutOf(listZone("list", ["A", "B", "C", "D"]));
const reduce = dragReducer({ plugins: [boardZones()] });

function start(primary = "B"): DragInput {
  return {
    type: "start",
    ids: [primary],
    primary,
    input: "pointer",
    pointer: rowCentre(1),
    layout,
    modifiers: noModifiers,
  };
}

function dragging(state: DragState) {
  if (state.phase !== "dragging") throw new Error("expected dragging, got " + state.phase);
  return state;
}

describe("dragTransitionEvent", () => {
  it("projects start, update, end and settled from state transitions", () => {
    const lifted = dragging(reduce(idle, start()));
    expect(dragTransitionEvent(idle, lifted)).toEqual({ type: "start", state: lifted });

    const moved = dragging(reduce(lifted, { type: "move", pointer: { x: 50, y: 75 } }));
    const update = dragTransitionEvent(lifted, moved);
    expect(update).toMatchObject({ type: "update", state: moved, changes: { targetChanged: true } });

    const dropped = reduce(moved, { type: "drop" });
    if (dropped.phase !== "dropping") throw new Error("expected dropping");
    expect(dragTransitionEvent(moved, dropped)).toEqual({ type: "end", state: dropped });
    expect(dropped).toMatchObject({ input: "pointer", hit: { zoneId: "list" }, operation: "move", target: { kind: "gap" } });
    const settled = reduce(dropped, { type: "settled" });
    expect(dragTransitionEvent(dropped, settled)).toEqual({ type: "settled", state: dropped });
  });

  it("keeps a drop with no result distinct from a cancel", () => {
    const lifted = dragging(reduce(idle, start()));
    const dropped = reduce(lifted, { type: "drop" });
    expect(dropped).toMatchObject({ result: null, outcome: { type: "drop" } });

    const cancelled = reduce(lifted, { type: "cancel", reason: "escape" });
    expect(cancelled).toMatchObject({ result: null, outcome: { type: "cancel", reason: "escape" } });
  });

  it("treats a direct restart from dropping as the next start", () => {
    const lifted = dragging(reduce(idle, start()));
    const dropping = reduce(lifted, { type: "drop" });
    const restarted = dragging(reduce(dropping, start("C")));
    expect(dragTransitionEvent(dropping, restarted)).toEqual({ type: "start", state: restarted });
  });

  it("returns null for identical or non-lifecycle transitions", () => {
    const lifted = dragging(reduce(idle, start()));
    expect(dragTransitionEvent(lifted, lifted)).toBeNull();
    expect(dragTransitionEvent(idle, idle)).toBeNull();
    expect(dragTransitionEvent(lifted, idle)).toBeNull();
  });
});
