import { describe, expect, it } from "vite-plus/test";
import { closestCenter } from "../src/pure/collision";
import type { Point, Rect, Size } from "../src/pure/geometry";
import {
  applyModifiers,
  axisLock,
  restrictTo,
  restrictToWindow,
  snapToGrid,
  withModifiers,
} from "../src/pure/modifiers";
import type { Modifier, ModifierFrame, ModifierState } from "../src/pure/modifiers";
import { createDragSession } from "../src/pure/session";
import { createPointerSensor } from "../src/pure/sensors";
import type { DragEvent, PointerSensorEvent, PointerSensorState } from "../src/pure/sensors";
import type { DragItem } from "../src/pure/sortable";

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const viewport: Size = { width: 800, height: 600 };

/**
 * A proposed drag state: the rect is the dragged item's measured box, placed at
 * `at`. delta is derived (at - rect origin) rather than passed, because that is the
 * invariant the chain is built on: the origin is always point - delta.
 */
function dragState(
  at: Point,
  options: { rect?: Rect; viewport?: Size; bounds?: Rect } = {},
): ModifierState {
  const box = options.rect ?? rect(0, 0, 100, 40);
  const state: ModifierState = {
    point: at,
    delta: { x: at.x - box.x, y: at.y - box.y },
    rect: { x: at.x, y: at.y, width: box.width, height: box.height },
    viewport: options.viewport ?? viewport,
  };
  if (options.bounds === undefined) return state;
  return { ...state, bounds: options.bounds };
}

describe("restrictToWindow", () => {
  it("leaves a rect that is already inside the viewport alone", () => {
    expect(restrictToWindow()(dragState({ x: 100, y: 100 }))).toEqual({ x: 100, y: 100 });
  });

  it("stops at the far edges instead of letting the rect leave", () => {
    // 800 - 100 wide, 600 - 40 tall: the item's bottom-right corner touches the edge.
    expect(restrictToWindow()(dragState({ x: 750, y: 590 }))).toEqual({ x: 700, y: 560 });
  });

  it("stops negative coordinates at the near edges", () => {
    expect(restrictToWindow()(dragState({ x: -30, y: -10 }))).toEqual({ x: 0, y: 0 });
  });

  it("keeps the padding on every edge", () => {
    expect(restrictToWindow(10)(dragState({ x: 795, y: -5 }))).toEqual({ x: 690, y: 10 });
  });

  it("pins a rect larger than the window to the inset top-left", () => {
    const oversized = dragState({ x: 50, y: 50 }, { rect: rect(0, 0, 900, 700) });
    expect(restrictToWindow(5)(oversized)).toEqual({ x: 5, y: 5 });
  });

  it("uses the viewport it is given, not a global one", () => {
    const small = dragState({ x: 750, y: 590 }, { viewport: { width: 400, height: 300 } });
    expect(restrictToWindow()(small)).toEqual({ x: 300, y: 260 });
  });
});

describe("restrictTo", () => {
  it("clamps into a caller-measured region", () => {
    const bounds = rect(100, 100, 200, 100);
    expect(restrictTo(bounds)(dragState({ x: 0, y: 300 }))).toEqual({ x: 100, y: 160 });
  });

  it("normalises an inverted region the same way geometry does", () => {
    const inverted = rect(300, 300, -200, -100);
    // The region is 100..300 by 200..300 once normalised, so a 100x40 item can sit
    // at x 100..200 and y 200..260.
    expect([
      restrictTo(inverted)(dragState({ x: 50, y: 500 })),
      restrictTo(inverted)(dragState({ x: 500, y: 0 })),
    ]).toEqual([
      { x: 100, y: 260 },
      { x: 200, y: 200 },
    ]);
  });
});

describe("snapToGrid", () => {
  it("rounds both axes to the nearest multiple", () => {
    expect(snapToGrid(10)(dragState({ x: 24, y: 26 }))).toEqual({ x: 20, y: 30 });
  });

  it("rounds a .5 tie towards the positive side, including negatives", () => {
    const snap = snapToGrid(10);
    expect([snap(dragState({ x: 25, y: 35 })), snap(dragState({ x: -25, y: -35 }))]).toEqual([
      { x: 30, y: 40 },
      { x: -20, y: -30 },
    ]);
  });

  it("takes a separate step per axis", () => {
    expect(snapToGrid({ x: 50, y: 30 })(dragState({ x: 30, y: 40 }))).toEqual({ x: 50, y: 30 });
  });

  it("treats a grid that cannot be a grid as no constraint", () => {
    const point = { x: 17, y: 33 };
    expect([
      snapToGrid(0)(dragState(point)),
      snapToGrid(-10)(dragState(point)),
      snapToGrid(Number.NaN)(dragState(point)),
      snapToGrid({ x: 10, y: 0 })(dragState(point)),
      snapToGrid({ x: 10, y: Number.POSITIVE_INFINITY })(dragState(point)),
    ]).toEqual([
      point,
      point,
      point,
      { x: 20, y: 33 },
      { x: 20, y: 33 },
    ]);
  });
});

describe("axisLock", () => {
  it("freezes the named axis at the drag origin and frees the other", () => {
    const state = dragState({ x: 30, y: 20 }, { rect: rect(50, 60, 100, 40) });
    expect([axisLock("x")(state), axisLock("y")(state)]).toEqual([
      { x: 50, y: 20 },
      { x: 30, y: 60 },
    ]);
  });

  it("is the identity for the none axis", () => {
    const state = dragState({ x: 30, y: 20 }, { rect: rect(50, 60, 100, 40) });
    expect(axisLock("none")(state)).toEqual({ x: 30, y: 20 });
  });
});

describe("applyModifiers", () => {
  it("is the identity for an empty chain", () => {
    expect(applyModifiers([], dragState({ x: 120, y: 80 }))).toEqual({ x: 120, y: 80 });
  });

  it("feeds each modifier the previous result", () => {
    const add = (by: number): Modifier => (state) => ({
      x: state.point.x + by,
      y: state.point.y + by,
    });
    expect(applyModifiers([add(10), add(20)], dragState({ x: 0, y: 0 }))).toEqual({ x: 30, y: 30 });
  });

  it("makes order visible: snap then restrict differs from restrict then snap", () => {
    // A 805px viewport makes the clamped position 705, which is not on the grid, so
    // the second order snaps back to 710 and leaves the window.
    const state = dragState({ x: 795, y: 70 }, { viewport: { width: 805, height: 605 } });
    const snap = snapToGrid(10);
    const window = restrictToWindow();
    expect([
      applyModifiers([snap, window], state),
      applyModifiers([window, snap], state),
    ]).toEqual([
      { x: 705, y: 70 },
      { x: 710, y: 70 },
    ]);
  });

  it("propagates a broken measurement as NaN rather than throwing", () => {
    const broken = dragState({ x: Number.NaN, y: 0 }, { rect: rect(Number.NaN, 0, 100, 40) });
    expect(Number.isNaN(restrictToWindow()(broken).x)).toBe(true);
    expect(Number.isNaN(snapToGrid(10)(broken).x)).toBe(true);
  });
});

/** A pointer drag with the modifier chain wrapped around it. */
function dragWith(
  modifiers: readonly Modifier[],
  measure: () => ModifierFrame = () => ({ rect: rect(0, 0, 100, 40), viewport }),
) {
  const sensor = withModifiers(
    { sensor: createPointerSensor({ clock: { now: () => 0 } }), measure },
    modifiers,
  );
  let state: PointerSensorState | undefined;
  const send = (event: PointerSensorEvent): readonly DragEvent[] => {
    const result = sensor(state, event);
    state = result.state;
    return result.emit ?? [];
  };
  return {
    send,
    press: (at: Point = { x: 0, y: 0 }) =>
      send({ type: "pointerdown", id: "card", pointerId: 1, at }),
    move: (at: Point) => send({ type: "pointermove", pointerId: 1, at }),
    release: (at: Point = { x: 0, y: 0 }) => send({ type: "pointerup", pointerId: 1, at }),
  };
}

describe("withModifiers", () => {
  it("rewrites each move to the constrained delta before the session sees it", () => {
    const drag = dragWith([axisLock("x")]);
    expect(drag.press({ x: 0, y: 0 })).toEqual([{ type: "start", id: "card", atTime: 0 }]);
    expect(drag.move({ x: 5, y: 0 })).toEqual([{ type: "activate" }]);
    // The pointer moved (30, 20); the item may only move on y.
    expect(drag.move({ x: 35, y: 20 })).toEqual([
      { type: "move", by: { x: 0, y: 20 }, pointer: { x: 35, y: 20 } },
    ]);
    // The next raw move is still (0, 20) but the emitted delta is relative to the
    // position the chain already produced, so the session accumulates the right total.
    expect(drag.move({ x: 35, y: 40 })).toEqual([
      { type: "move", by: { x: 0, y: 20 }, pointer: { x: 35, y: 40 } },
    ]);
  });

  it("runs the chain before the drop target is resolved", () => {
    const items: readonly DragItem[] = [
      { id: "a", rect: rect(0, 0, 100, 100) },
      { id: "b", rect: rect(100, 0, 100, 100) },
      { id: "c", rect: rect(0, 100, 100, 100) },
      { id: "d", rect: rect(100, 100, 100, 100) },
    ];
    const frame = () => ({ rect: rect(0, 0, 100, 100), viewport });
    const makeSession = (modifiers: readonly Modifier[]) =>
      createDragSession<PointerSensorState, PointerSensorEvent>({
        sensor: withModifiers(
          { sensor: createPointerSensor({ clock: { now: () => 0 } }), measure: frame },
          modifiers,
        ),
        collision: closestCenter,
        items,
      });
    const dragTo = (session: ReturnType<typeof makeSession>, endY: number) => {
      session.dispatch({ type: "pointerdown", id: "a", pointerId: 1, at: { x: 50, y: 50 } });
      session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 140, y: 60 } });
      session.dispatch({ type: "pointermove", pointerId: 1, at: { x: 230, y: endY } });
    };

    // Unmodified, the whole gesture — activation travel included — is over the
    // item to the right: the delta is measured from the press, not from where
    // the threshold happened to trip.
    const freely = makeSession([]);
    dragTo(freely, 70);
    expect([freely.state.context.delta, freely.state.context.overId]).toEqual([
      { x: 180, y: 20 },
      "b",
    ]);

    // With x frozen the same gesture travels further down before it is let go,
    // so the translated centre crosses out of the home slot's territory — the
    // self-droppable only wins while the drag is still near home.
    const locked = makeSession([axisLock("x")]);
    dragTo(locked, 140);
    expect([locked.state.context.delta, locked.state.context.overId]).toEqual([
      { x: 0, y: 90 },
      "c",
    ]);
  });

  it("resets its accumulated translation between drags", () => {
    const drag = dragWith([snapToGrid(100)]);
    drag.press({ x: 0, y: 0 });
    drag.move({ x: 5, y: 0 });
    // 30 snaps back to 0; 60 snaps forward to 100.
    expect(drag.move({ x: 35, y: 0 })).toEqual([
      { type: "move", by: { x: 0, y: 0 }, pointer: { x: 35, y: 0 } },
    ]);
    expect(drag.move({ x: 65, y: 0 })).toEqual([
      { type: "move", by: { x: 100, y: 0 }, pointer: { x: 65, y: 0 } },
    ]);
    expect(drag.release({ x: 65, y: 0 })).toEqual([{ type: "drop" }]);

    drag.press({ x: 0, y: 0 });
    drag.move({ x: 5, y: 0 });
    // A fresh drag starts at its own origin: this is 30 from zero, not 90 with the
    // first drag's translation still accumulated, and must snap back to 0.
    expect(drag.move({ x: 35, y: 0 })).toEqual([
      { type: "move", by: { x: 0, y: 0 }, pointer: { x: 35, y: 0 } },
    ]);
  });

  it("reads the drag's origin rect once, so a re-measure cannot double count", () => {
    let calls = 0;
    const frames: readonly Rect[] = [rect(0, 0, 100, 40), rect(500, 500, 100, 40)];
    const drag = dragWith([], () => {
      const frame = frames[Math.min(calls, frames.length - 1)] ?? rect(0, 0, 100, 40);
      calls += 1;
      return { rect: frame, viewport };
    });
    drag.press({ x: 0, y: 0 });
    drag.move({ x: 5, y: 0 });
    // The first move after activation reports the whole travel since the press.
    expect(drag.move({ x: 15, y: 5 })).toEqual([
      { type: "move", by: { x: 15, y: 5 }, pointer: { x: 15, y: 5 } },
    ]);
    // The second measurement reports the item 500px away; the drag must not jump.
    expect(drag.move({ x: 25, y: 10 })).toEqual([
      { type: "move", by: { x: 10, y: 5 }, pointer: { x: 25, y: 10 } },
    ]);
  });

  it("re-reads the viewport on every move, so a resize re-clamps the drag", () => {
    let width = 800;
    const drag = dragWith([restrictToWindow()], () => ({
      rect: rect(0, 0, 100, 40),
      viewport: { width, height: 600 },
    }));
    drag.press({ x: 0, y: 0 });
    drag.move({ x: 5, y: 0 });
    expect(drag.move({ x: 705, y: 0 })).toEqual([
      { type: "move", by: { x: 700, y: 0 }, pointer: { x: 705, y: 0 } },
    ]);
    width = 500;
    // Same pointer position, narrower window: the item is pulled back to the new edge.
    expect(drag.move({ x: 705, y: 0 })).toEqual([
      { type: "move", by: { x: -300, y: 0 }, pointer: { x: 705, y: 0 } },
    ]);
  });
});
