import { describe, expect, it } from "vite-plus/test";
import type { Rect } from "../src/pure/geometry";
import type { BoardMove, BoardState, Container } from "../src/pure/multi-container";
import {
  applyBoardMove,
  containerAt,
  createBoardTransferMachine,
  insertionFor,
  moveAcrossContainers,
} from "../src/pure/multi-container";
import { applySort } from "../src/pure/sortable";
import type { DragItem } from "../src/pure/sortable";
import { closestCenter } from "../src/pure/collision";
import { createDragSession } from "../src/pure/session";
import { createPointerSensor } from "../src/pure/sensors";

const rect = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
});

/** A vertical container whose items are 50px rows, in id order. */
function column(id: string, x: number, ids: readonly string[]): Container {
  return {
    id,
    rect: rect(x, 0, 200, 400),
    items: ids.map((itemId, index) => ({
      id: itemId,
      index,
      rect: rect(x, index * 50, 200, 50),
    })),
  };
}

/** A horizontal container whose items are 50px columns, in id order. */
function row(id: string, ids: readonly string[]): Container {
  return {
    id,
    rect: rect(0, 0, 400, 100),
    items: ids.map((itemId, index) => ({
      id: itemId,
      index,
      rect: rect(index * 50, 0, 50, 100),
    })),
  };
}

const left = column("left", 0, ["a", "b", "c"]);
const right = column("right", 200, ["d", "e"]);
const empty = (id: string, x: number): Container => ({
  id,
  rect: rect(x, 0, 200, 400),
  items: [],
});

const board = (
  containers: readonly Container[],
  active: BoardState["active"] = null,
): BoardState => ({ containers, active, over: null });

const move = (
  from: string,
  fromIndex: number,
  to: string,
  toIndex: number,
): BoardMove => ({
  from: { containerId: from, index: fromIndex },
  to: { containerId: to, index: toIndex },
});

const ids = (container: Container | undefined): readonly string[] =>
  container === undefined ? [] : container.items.map((item) => item.id);

describe("containerAt", () => {
  it("finds the container a point is inside", () => {
    expect(containerAt([left, right], { x: 100, y: 100 })?.id).toBe("left");
    expect(containerAt([left, right], { x: 300, y: 300 })?.id).toBe("right");
  });

  it("prefers the innermost container when boxes overlap", () => {
    const outer: Container = { id: "outer", rect: rect(0, 0, 400, 400), items: [] };
    const inner: Container = { id: "inner", rect: rect(50, 50, 100, 100), items: [] };
    // Both orders: the answer is the smaller area, not the render order.
    expect(containerAt([outer, inner], { x: 100, y: 100 })?.id).toBe("inner");
    expect(containerAt([inner, outer], { x: 100, y: 100 })?.id).toBe("inner");
  });

  it("breaks an equal-area tie by input order", () => {
    const first: Container = { id: "first", rect: rect(0, 0, 100, 100), items: [] };
    const second: Container = { id: "second", rect: rect(0, 0, 100, 100), items: [] };
    expect(containerAt([first, second], { x: 50, y: 50 })?.id).toBe("first");
    expect(containerAt([second, first], { x: 50, y: 50 })?.id).toBe("second");
  });

  it("returns undefined outside every container and ignores a broken rect", () => {
    const broken: Container = {
      id: "broken",
      rect: rect(Number.NaN, 0, 100, 100),
      items: [],
    };
    expect(containerAt([left, broken], { x: -10, y: -10 })).toBeUndefined();
    expect(containerAt([left, broken], { x: Number.NaN, y: 10 })).toBeUndefined();
    expect(containerAt([], { x: 0, y: 0 })).toBeUndefined();
  });
});

describe("insertionFor", () => {
  it("inserts at the start before the first midpoint", () => {
    expect(insertionFor(left, { x: 100, y: 10 }, "vertical").index).toBe(0);
    expect(insertionFor(left, { x: 0, y: 0 }, "vertical").index).toBe(0);
  });

  it("inserts between items using the midpoint rule", () => {
    // a's midpoint is 25 and b's is 75: 60 has passed a but not b.
    expect(insertionFor(left, { x: 100, y: 60 }, "vertical").index).toBe(1);
    // 90 has passed b's midpoint and not c's.
    expect(insertionFor(left, { x: 100, y: 90 }, "vertical").index).toBe(2);
  });

  it("inserts at the end once the point passed every midpoint", () => {
    expect(insertionFor(left, { x: 100, y: 400 }, "vertical").index).toBe(3);
    expect(insertionFor(left, { x: 100, y: 200 }, "vertical").index).toBe(3);
  });

  it("treats an exact midpoint as passing the item", () => {
    // 75 is b's midpoint, so the item goes after b, not before it.
    expect(insertionFor(left, { x: 100, y: 75 }, "vertical").index).toBe(2);
  });

  it("measures along x when the axis is horizontal", () => {
    const horizontal = row("row", ["a", "b", "c"]);
    expect(insertionFor(horizontal, { x: 10, y: 50 }, "horizontal").index).toBe(0);
    expect(insertionFor(horizontal, { x: 60, y: 50 }, "horizontal").index).toBe(1);
    expect(insertionFor(horizontal, { x: 400, y: 50 }, "horizontal").index).toBe(3);
  });

  it("accepts into an empty container at index 0", () => {
    expect(insertionFor(empty("empty", 200), { x: 300, y: 100 }, "vertical").index).toBe(0);
  });

  it("skips an item with a broken measurement", () => {
    const broken: Container = {
      id: "broken",
      rect: rect(0, 0, 200, 400),
      items: [
        { id: "broken", index: 0, rect: rect(Number.NaN, 0, 200, 50) },
        { id: "b", index: 1, rect: rect(0, 50, 200, 50) },
      ],
    };
    // The first usable midpoint is b's (75), so the item goes before b.
    expect(insertionFor(broken, { x: 100, y: 60 }, "vertical").index).toBe(1);
  });

  it("agrees with applySort for a point over an item's leading half", () => {
    const items: readonly DragItem[] = left.items.map(({ id, rect: box }) => ({
      id,
      rect: box,
    }));
    for (const [index, target] of [items[0], items[1]].entries()) {
      const overId = target?.id ?? "";
      const point = { x: 100, y: index * 50 + 5 };
      expect(insertionFor(left, point, "vertical").index).toBe(index);
      expect(applySort(items, "c", overId).indexOf("c")).toBe(index);
    }
  });
});

describe("moveAcrossContainers", () => {
  it("reports a cross-container move with both indices", () => {
    const state = board([left, right], { id: "b", containerId: "left" });
    expect(moveAcrossContainers(state, { x: 300, y: 60 })).toEqual(
      move("left", 1, "right", 1),
    );
  });

  it("reports a move into an empty container at index 0", () => {
    const target = empty("empty", 200);
    const state = board([left, target], { id: "b", containerId: "left" });
    expect(moveAcrossContainers(state, { x: 300, y: 100 })).toEqual(
      move("left", 1, "empty", 0),
    );
  });

  it("reports a move inside one container with the same id on both sides", () => {
    const state = board([left, right], { id: "a", containerId: "left" });
    expect(moveAcrossContainers(state, { x: 100, y: 200 })).toEqual(
      move("left", 0, "left", 3),
    );
  });

  it("reads a horizontal container's axis when the point lands in it", () => {
    const horizontal = row("row", ["a", "b", "c"]);
    const state = board([left, horizontal], { id: "b", containerId: "left" });
    // The row is smaller than the column, so the point belongs to the row.
    expect(moveAcrossContainers(state, { x: 60, y: 50 })).toEqual(
      move("left", 1, "row", 1),
    );
  });

  it("returns undefined when the point is outside every container", () => {
    const state = board([left, right], { id: "b", containerId: "left" });
    expect(moveAcrossContainers(state, { x: -50, y: 100 })).toBeUndefined();
    expect(moveAcrossContainers(state, { x: 500, y: 500 })).toBeUndefined();
  });

  it("returns undefined when no drag is active", () => {
    expect(moveAcrossContainers(board([left, right]), { x: 100, y: 100 })).toBeUndefined();
  });

  it("resolves an item whose recorded container is stale", () => {
    const state = board([left, right], { id: "d", containerId: "left" });
    // d is in right, and the point is past right's last midpoint.
    expect(moveAcrossContainers(state, { x: 300, y: 100 })).toEqual(
      move("right", 0, "right", 2),
    );
  });
});

describe("applyBoardMove", () => {
  it("moves an item across containers", () => {
    const state = board([left, right], { id: "b", containerId: "left" });
    const next = applyBoardMove(state, move("left", 1, "right", 1), "b");
    expect(next.map((container) => container.id)).toEqual(["left", "right"]);
    expect(ids(next[0])).toEqual(["a", "c"]);
    expect(ids(next[1])).toEqual(["d", "b", "e"]);
  });

  it("keeps an origin container that the move left empty", () => {
    const only: Container = {
      id: "only",
      rect: rect(0, 0, 200, 400),
      items: [{ id: "x", index: 0, rect: rect(0, 0, 200, 50) }],
    };
    const target = empty("target", 200);
    const next = applyBoardMove(
      board([only, target], { id: "x", containerId: "only" }),
      move("only", 0, "target", 0),
      "x",
    );
    expect(next.map((container) => container.id)).toEqual(["only", "target"]);
    expect(ids(next[0])).toEqual([]);
    expect(ids(next[1])).toEqual(["x"]);
  });

  it("adjusts the index when moving down inside one container", () => {
    const state = board([left, right], { id: "a", containerId: "left" });
    // 2 is measured while a is still first, so it lands between b and c.
    expect(ids(applyBoardMove(state, move("left", 0, "left", 2), "a")[0])).toEqual([
      "b",
      "a",
      "c",
    ]);
    // 3 is the end of the list as it was, which is the end after the removal too.
    expect(ids(applyBoardMove(state, move("left", 0, "left", 3), "a")[0])).toEqual([
      "b",
      "c",
      "a",
    ]);
  });

  it("moving up inside one container needs no adjustment", () => {
    const state = board([left, right], { id: "c", containerId: "left" });
    expect(ids(applyBoardMove(state, move("left", 2, "left", 0), "c")[0])).toEqual([
      "c",
      "a",
      "b",
    ]);
  });

  it("keeps every id and renumbers indices to their positions", () => {
    const state = board([left, right], { id: "b", containerId: "left" });
    const next = applyBoardMove(state, move("left", 1, "right", 1), "b");
    const allIds = next.flatMap((container) => container.items.map((item) => item.id));
    expect([...allIds].sort()).toEqual(["a", "b", "c", "d", "e"]);
    expect(next.map((container) => container.items.length)).toEqual([2, 3]);
    for (const container of next) {
      container.items.forEach((item, index) => {
        expect(item.index).toBe(index);
      });
    }
  });

  it("does not mutate the input board and reuses untouched containers", () => {
    const untouched = empty("untouched", 400);
    const state = board([left, right, untouched], { id: "b", containerId: "left" });
    const snapshot = JSON.stringify(state);
    const next = applyBoardMove(state, move("left", 1, "right", 1), "b");
    expect(JSON.stringify(state)).toBe(snapshot);
    expect(next).not.toBe(state.containers);
    // The affected containers are new objects; the untouched one keeps its identity.
    expect(next[0]).not.toBe(left);
    expect(next[1]).not.toBe(right);
    expect(next[2]).toBe(untouched);
  });

  it("returns the containers unchanged for an unknown destination", () => {
    const state = board([left, right], { id: "b", containerId: "left" });
    expect(applyBoardMove(state, move("left", 1, "missing", 0), "b")).toEqual(
      state.containers,
    );
  });

  it("returns the containers unchanged for an item that is not on the board", () => {
    const state = board([left, right], { id: "ghost", containerId: "left" });
    expect(applyBoardMove(state, move("left", 0, "right", 0), "ghost")).toEqual(
      state.containers,
    );
  });

  it("clamps a destination index past the end of the container", () => {
    const state = board([left, right], { id: "b", containerId: "left" });
    const next = applyBoardMove(state, move("left", 1, "right", 99), "b");
    expect(ids(next[1])).toEqual(["d", "e", "b"]);
  });

  it("clamps a destination index below zero", () => {
    const state = board([left, right], { id: "b", containerId: "left" });
    const next = applyBoardMove(state, move("left", 1, "right", -5), "b");
    expect(ids(next[1])).toEqual(["b", "d", "e"]);
  });
});

describe("multi-container drag end to end", () => {
  it("drives a pointer session across two containers into a board move", () => {
    let now = 0;
    const dragItems: readonly DragItem[] = [...left.items, ...right.items].map(
      (item) => ({ id: item.id, rect: item.rect }),
    );
    const session = createDragSession({
      sensor: createPointerSensor({
        clock: { now: () => now },
        activationDistance: 4,
      }),
      collision: closestCenter,
      items: dragItems,
    });

    session.dispatch({ type: "pointerdown", id: "b", pointerId: 1, at: { x: 100, y: 75 } });
    session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 100, y: 80 } });
    expect(session.state.phase).toBe("dragging");

    now = 1;
    session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 300, y: 60 } });
    const { delta, activeId } = session.state.context;
    expect(activeId).toBe("b");

    // The session measures the drag from the activation point, so the point the
    // board has to resolve is that point plus the accumulated delta.
    const point = { x: 100 + delta.x, y: 80 + delta.y };
    const state: BoardState = {
      containers: [left, right],
      active: { id: "b", containerId: "left" },
      over: null,
    };
    const boardMove = moveAcrossContainers(state, point);
    expect(boardMove).toEqual(move("left", 1, "right", 1));

    const containers = applyBoardMove(state, boardMove ?? move("", 0, "", 0), "b");
    expect(containers.map(ids)).toEqual([["a", "c"], ["d", "b", "e"]]);

    session.dispatch({ type: "pointerup", pointerId: 1, at: point });
    expect(session.state.phase).toBe("settling");
    session.settle();
    expect(session.state.phase).toBe("idle");
  });
});

describe("createBoardTransferMachine", () => {
  it("transfers across containers with hysteresis, empty-container fallback, gap retention, and cancel rollback", () => {
    const machine = createBoardTransferMachine({
      containers: [left, empty("mid", 220), right],
      hysteresisPx: 10,
    });

    // Fix right's x past the 20px gap around mid (220..420) by building a spaced board.
    const spacedRight = column("right", 440, ["d", "e"]);
    machine.setContainers([left, empty("mid", 220), spacedRight]);

    const started = machine.start("b");
    expect(started.phase).toBe("dragging");
    expect(started.originContainerId).toBe("left");
    expect(started.currentContainerId).toBe("left");

    // Hover inside left -> stays left.
    machine.move({ x: 100, y: 120 });
    expect(machine.snapshot.overContainerId).toBe("left");

    // Move into the gap (x=210) -> preserves previous valid target "left".
    const overGap = machine.move({ x: 210, y: 120 });
    expect(overGap.overContainerId).toBe("left");

    // Barely cross into empty "mid" (left edge x=220, point at x=224 -> 4px < hysteresisPx 10):
    // stays in "left" instead of oscillating on the border.
    const shallow = machine.move({ x: 224, y: 120 });
    expect(shallow.currentContainerId).toBe("left");

    // Penetrate deep into empty "mid" -> transfers to "mid" at index 0.
    const deepMid = machine.move({ x: 280, y: 120 });
    expect(deepMid.currentContainerId).toBe("mid");
    expect(deepMid.overContainerId).toBe("mid");
    expect(deepMid.overIndex).toBe(0);
    expect(deepMid.containers.map(ids)).toEqual([["a", "c"], ["b"], ["d", "e"]]);

    // Move outside containers with an activeRect mostly overlapping right column -> fallback transfers to right.
    const rectFallback = machine.move({ x: 430, y: 60 }, rect(430, 10, 180, 50));
    expect(rectFallback.currentContainerId).toBe("right");

    // Cancel restores initial containers cleanly.
    const cancelled = machine.cancel();
    expect(cancelled.phase).toBe("idle");
    expect(cancelled.containers.map(ids)).toEqual([["a", "b", "c"], [], ["d", "e"]]);

    // Re-run transfer and commit -> persists moved containers.
    machine.start("a");
    machine.move({ x: 300, y: 50 });
    const committed = machine.commit();
    expect(committed.phase).toBe("idle");
    expect(committed.containers.map(ids)).toEqual([["b", "c"], ["a"], ["d", "e"]]);
  });
});
