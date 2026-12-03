// @vitest-environment node
// The strict sortable boundary, driven without elements: measurements and input
// are plain facts, capture/focus are returned effects, and row movement is a
// declarative transform attribute rather than a DOM write.

import { describe, expect, it, vi } from "vite-plus/test";
import { sortableStrictPrimitive } from "../src/primitives/sortable-strict";
import type { PrimitiveSortableStrictMeasurement } from "../src/primitives/sortable-strict";
import type { PrimitiveSortableModifier as Modifier } from "../src/primitives/sortable-strict";

/** Freezes the named axis at the drag's origin. */
const axisLock = (axis: "x" | "y"): Modifier => (state) =>
  axis === "x"
    ? { x: state.point.x - state.delta.x, y: state.point.y }
    : { x: state.point.x, y: state.point.y - state.delta.y };
/** Rounds the proposed position to a grid. */
const snapToGrid = (step: number): Modifier => (state) => ({
  x: Math.round(state.point.x / step) * step,
  y: Math.round(state.point.y / step) * step,
});

const ITEMS = ["a", "b", "c"] as const;

function layout(): PrimitiveSortableStrictMeasurement[] {
  return ITEMS.map((id, index) => ({
    id,
    rect: { x: 0, y: index * 100, width: 200, height: 100 },
  }));
}

function part(instance: ReturnType<typeof sortableStrictPrimitive>, name: string, index?: number) {
  const found = instance.part(name, index === undefined ? undefined : { index });
  if (found === undefined) throw new Error("missing part " + name);
  return found;
}

function down(instance: ReturnType<typeof sortableStrictPrimitive>, id = "a") {
  return instance.api.pointerDown({
    id,
    pointerId: 1,
    clientX: 20,
    clientY: 50,
    atTime: 1000,
  });
}

function move(instance: ReturnType<typeof sortableStrictPrimitive>, clientY: number, atTime: number) {
  return instance.api.pointerMove({ pointerId: 1, clientX: 20, clientY, atTime });
}

describe("sortableStrictPrimitive", () => {
  it("describes the list and repeated rows without a document", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS, label: "Sections", id: "sections" });
    const root = part(instance, "root");
    expect(root.attrs["role"]).toBe("list");
    expect(root.attrs["aria-label"]).toBe("Sections");
    expect(root.attrs["aria-describedby"]).toBe("sections-instructions");

    const first = part(instance, "item", 0);
    expect(first.attrs["role"]).toBe("listitem");
    expect(first.attrs["data-id"]).toBe("a");
    expect(first.attrs["tabindex"]).toBe(0);
    expect(part(instance, "item", 1).attrs["tabindex"]).toBe(-1);
    expect(instance.part("item", { index: 3 })).toBeUndefined();
    instance.dispose();
  });

  it("drags with plain pointer facts and reports the settled order once", () => {
    const onSortChange = vi.fn();
    const instance = sortableStrictPrimitive({ items: ITEMS, onSortChange });
    instance.api.setLayout(layout());

    const press = down(instance);
    expect(press).toMatchObject({ preventDefault: true, capturePointer: true, focusItem: "a" });
    move(instance, 62, 1016);
    move(instance, 170, 1032);

    expect(instance.get().phase).toBe("dragging");
    expect(instance.get().activeId).toBe("a");
    expect(instance.get().overId).toBe("b");
    expect(instance.api.order()).toEqual(["b", "a", "c"]);
    expect(part(instance, "item", 0).attrs["data-dragging"]).toBe("");
    expect(part(instance, "item", 1).attrs["data-over"]).toBe("");
    expect(String(part(instance, "item", 0).attrs["style"])).toContain("translate3d(0px, 120px, 0)");
    expect(String(part(instance, "item", 1).attrs["style"])).toContain("translate3d(0px, -100px, 0)");

    const release = instance.api.pointerUp({ pointerId: 1, clientX: 20, clientY: 170, atTime: 1048 });
    expect(release.releasePointer).toBe(true);
    expect(onSortChange).toHaveBeenCalledTimes(1);
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(instance.get().phase).toBe("idle");
    // The host has not adopted the order, so the committed arrangement is held:
    // the phase reads idle while the rows keep their prospective positions.
    expect(String(part(instance, "item", 0).attrs["style"])).toContain("translate3d(0px, 100px, 0)");
    // The patience timer's path: a second settle with no adoption releases the
    // hold and the rows snap back to the order on screen.
    instance.api.settle();
    expect(part(instance, "item", 0).attrs["style"]).toBeUndefined();
    instance.dispose();
  });

  it("cancels without reporting and clears the prospective transforms", () => {
    const onSortChange = vi.fn();
    const instance = sortableStrictPrimitive({ items: ITEMS, onSortChange });
    instance.api.setLayout(layout());
    down(instance);
    move(instance, 62, 1016);
    move(instance, 170, 1032);
    expect(part(instance, "item", 0).attrs["style"]).toBeDefined();

    instance.api.cancel();
    expect(instance.get().phase).toBe("idle");
    expect(part(instance, "item", 0).attrs["style"]).toBeUndefined();
    expect(onSortChange).not.toHaveBeenCalled();
    instance.dispose();
  });

  it("lifts, moves by the measured row pitch and drops with plain key facts", () => {
    const onSortChange = vi.fn();
    const instance = sortableStrictPrimitive({ items: ITEMS, onSortChange });
    instance.api.setLayout(layout());

    const lift = instance.api.keyDown({ key: " ", id: "a", atTime: 1000 });
    expect(lift.preventDefault).toBe(true);
    expect(instance.get().phase).toBe("dragging");

    instance.api.keyDown({ key: "ArrowDown", atTime: 1016 });
    expect(instance.get().overId).toBe("b");
    expect(instance.api.order()).toEqual(["b", "a", "c"]);

    instance.api.keyDown({ key: "Enter", atTime: 1032 });
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(instance.get().phase).toBe("idle");
    instance.dispose();
  });

  it("answers an idle arrow as a focus intent instead of focusing a row", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS });
    const effect = instance.api.keyDown({ key: "ArrowDown", atTime: 1000 });
    expect(effect).toMatchObject({ preventDefault: true, focusItem: "b" });
    expect(instance.get().focusedId).toBe("b");
    expect(part(instance, "item", 1).attrs["tabindex"]).toBe(0);
    instance.dispose();
  });

  it("activates a held press from a plain held-point tick, never from a core timer", () => {
    const instance = sortableStrictPrimitive({
      items: ITEMS,
      activationDistance: 1000,
      activationDelayMs: 100,
    });
    instance.api.setLayout(layout());
    down(instance);
    expect(instance.get().phase).toBe("pending");

    move(instance, 50, 1099);
    expect(instance.get().phase).toBe("pending");
    move(instance, 50, 1100);
    expect(instance.get().phase).toBe("dragging");
    expect(instance.get().activeId).toBe("a");
    instance.dispose();
  });

  it("cancels a delayed press when plain pointer facts pass the tolerance", () => {
    const instance = sortableStrictPrimitive({
      items: ITEMS,
      activationDistance: 1000,
      activationDelayMs: 100,
      activationDelayTolerance: 8,
    });
    instance.api.setLayout(layout());
    down(instance);
    move(instance, 55, 1050);
    expect(instance.get().phase).toBe("pending");
    move(instance, 59, 1060);
    expect(instance.get().phase).toBe("idle");
    expect(instance.get().activeId).toBeUndefined();
    instance.dispose();
  });

  it("keeps a drop in settling until the adapter's timer or motion says to settle", () => {
    const onSortChange = vi.fn();
    const instance = sortableStrictPrimitive({ items: ITEMS, onSortChange, settleDurationMs: 120 });
    instance.api.setLayout(layout());
    down(instance);
    move(instance, 62, 1016);
    move(instance, 170, 1032);

    const release = instance.api.pointerUp({ pointerId: 1, clientX: 20, clientY: 170, atTime: 1048 });
    expect(release.settleAfterMs).toBe(120);
    expect(instance.get().phase).toBe("settling");
    expect(part(instance, "item", 0).attrs["style"]).toBeDefined();
    // The commit is a fact of the drop, not of the settle: the host learns the
    // order now so its adoption can land inside the settle window.
    expect(onSortChange).toHaveBeenCalledTimes(1);
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);

    instance.api.settle();
    expect(instance.get().phase).toBe("idle");
    // The settle does not report twice.
    expect(onSortChange).toHaveBeenCalledTimes(1);
    instance.dispose();
  });

  it("keeps the incumbent drop target inside the hysteresis band around a midpoint", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS });
    instance.api.setLayout(layout());
    down(instance);
    move(instance, 62, 1016);
    move(instance, 260, 1032);
    expect(instance.get().overId).toBe("c");

    // The dragged row's centre is back above c's midpoint (250), but by less than the band.
    move(instance, 245, 1048);
    expect(instance.get().overId).toBe("c");

    // Past the band the gap moves above c.
    move(instance, 240, 1064);
    expect(instance.get().overId).toBe("b");
    instance.dispose();
  });

  it("drags horizontally with pointer facts and horizontal arrows", () => {
    const onSortChange = vi.fn();
    const instance = sortableStrictPrimitive({ items: ITEMS, orientation: "horizontal", onSortChange });
    instance.api.setLayout(
      ITEMS.map((id, index) => ({
        id,
        rect: { x: index * 100, y: 0, width: 100, height: 40 },
      })),
    );

    instance.api.keyDown({ key: " ", id: "a", atTime: 1000 });
    instance.api.keyDown({ key: "ArrowRight", atTime: 1016 });
    expect(instance.get().overId).toBe("b");
    expect(instance.api.order()).toEqual(["b", "a", "c"]);
    instance.api.keyDown({ key: "Enter", atTime: 1032 });
    expect(onSortChange).toHaveBeenCalledWith(["b", "a", "c"]);
    instance.dispose();
  });

  it("ignores arrows on the axis perpendicular to the drag orientation", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS, orientation: "horizontal" });
    instance.api.setLayout(
      ITEMS.map((id, index) => ({
        id,
        rect: { x: index * 100, y: 0, width: 100, height: 40 },
      })),
    );
    instance.api.keyDown({ key: " ", id: "a", atTime: 1000 });
    const effect = instance.api.keyDown({ key: "ArrowDown", atTime: 1016 });
    expect(effect.preventDefault).toBe(false);
    expect(instance.get().delta).toEqual({ x: 0, y: 0 });
    expect(instance.get().overId).toBeUndefined();
    instance.dispose();
  });

  it("follows activation option updates instead of capturing the first value", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS });
    instance.api.setLayout(layout());
    instance.update({ activationDistance: 20 });

    down(instance);
    move(instance, 58, 1016);
    expect(instance.get().phase).toBe("pending");
    move(instance, 70, 1032);
    expect(instance.get().phase).toBe("dragging");
    instance.dispose();
  });

  it("recomputes collision when the adapter reports fresh measurements mid-drag", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS });
    instance.api.setLayout(layout());
    down(instance);
    move(instance, 62, 1016);
    move(instance, 170, 1032);
    expect(instance.get().overId).toBe("b");

    // The whole list scrolled 90px under the same pointer: the dragged row's
    // centre is now past c's midpoint when the rows are measured afresh.
    instance.api.setLayout(
      ITEMS.map((id, index) => ({
        id,
        rect: { x: 0, y: index * 100 - 90, width: 200, height: 100 },
      })),
    );
    expect(instance.get().overId).toBe("c");
    expect(instance.api.order()).toEqual(["b", "c", "a"]);
    expect(instance.get().compensation).toEqual({ x: 0, y: 90 });
    expect(String(part(instance, "item", 0).attrs["style"])).toContain("translate3d(0px, 210px, 0)");
    instance.dispose();
  });

  it("announces lift, position moves and drop as pure state", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS });
    instance.api.setLayout(layout());
    down(instance);
    move(instance, 62, 1016);
    expect(instance.get().input).toBe("pointer");
    expect(instance.get().announcement).toBe("a lifted.");
    expect(instance.get().announcementToken).toBe(1);

    move(instance, 170, 1032);
    expect(instance.get().announcement).toBe("a moved to position 2 of 3.");
    expect(instance.get().announcementToken).toBe(2);

    instance.api.pointerUp({ pointerId: 1, clientX: 20, clientY: 170, atTime: 1048 });
    expect(instance.get().announcement).toBe("a dropped at position 2 of 3.");
    expect(instance.get().announcementToken).toBe(3);
    expect(instance.get().input).toBeUndefined();
    instance.dispose();
  });

  it("lets the host replace or suppress announcement copy", () => {
    const instance = sortableStrictPrimitive({
      items: ITEMS,
      announcements: {
        lift: () => undefined,
        move: (detail) => `custom ${detail.position}/${detail.count}`,
      },
    });
    instance.api.setLayout(layout());
    down(instance);
    move(instance, 62, 1016);
    expect(instance.get().announcement).toBeUndefined();
    expect(instance.get().announcementToken).toBe(0);

    move(instance, 170, 1032);
    expect(instance.get().announcement).toBe("custom 2/3");
    expect(instance.get().announcementToken).toBe(1);
    instance.dispose();
  });

  it("exposes the announcer as a composable live-region part", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS });
    const announcer = part(instance, "announcer");
    expect(announcer.attrs["aria-live"]).toBe("polite");
    expect(announcer.attrs["aria-atomic"]).toBe("true");
    expect(announcer.state).toMatchObject({ message: undefined, token: 0 });
    instance.dispose();
  });

  it("tracks keyboard as the input channel for a keyboard drag", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS });
    instance.api.setLayout(layout());
    instance.api.keyDown({ key: " ", id: "a", atTime: 1000 });
    expect(instance.get().input).toBe("keyboard");
    instance.api.keyDown({ key: "Enter", atTime: 1016 });
    expect(instance.get().input).toBeUndefined();
    instance.dispose();
  });

  it("announces a cancellation without reporting a sort change", () => {
    const onSortChange = vi.fn();
    const instance = sortableStrictPrimitive({ items: ITEMS, onSortChange });
    instance.api.setLayout(layout());
    instance.api.keyDown({ key: " ", id: "a", atTime: 1000 });
    instance.api.keyDown({ key: "ArrowDown", atTime: 1016 });
    instance.api.keyDown({ key: "Escape", atTime: 1032 });
    expect(instance.get().announcement).toBe("Dragging cancelled. a returned to its original position.");
    expect(instance.get().phase).toBe("idle");
    expect(onSortChange).not.toHaveBeenCalled();
    instance.dispose();
  });
});


describe("sortableStrictPrimitive handle-only activation", () => {
  it("ignores a row press unless the adapter marks it as a handle press", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS, handleOnly: true });
    instance.api.setLayout(layout());

    const rowPress = instance.api.pointerDown({
      id: "a",
      pointerId: 1,
      clientX: 20,
      clientY: 50,
      atTime: 1000,
      handle: false,
    });
    expect(rowPress).toMatchObject({ preventDefault: false, capturePointer: false, releasePointer: false });
    expect(instance.get().phase).toBe("idle");

    const handlePress = instance.api.pointerDown({
      id: "a",
      pointerId: 1,
      clientX: 20,
      clientY: 50,
      atTime: 1016,
      handle: true,
    });
    expect(handlePress).toMatchObject({ capturePointer: true, focusItem: "a" });
    move(instance, 62, 1032);
    expect(instance.get().phase).toBe("dragging");
    instance.dispose();
  });

  it("exposes a repeated handle part without a DOM dependency", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS, handleOnly: true });
    const handle = part(instance, "handle", 1);
    expect(handle.attrs["data-part"]).toBe("handle");
    expect(handle.attrs["data-handle-for"]).toBe("b");
    expect(handle.state).toMatchObject({ id: "b", index: 1 });
    expect(instance.part("handle", { index: 3 })).toBeUndefined();
    instance.dispose();
  });
});


describe("sortableStrictPrimitive modifiers", () => {
  it("applies a pure modifier chain before collision, ordering and transforms", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS, modifiers: [axisLock("y")] });
    instance.api.setLayout(layout());
    down(instance);
    move(instance, 62, 1016);
    instance.api.pointerMove({ pointerId: 1, clientX: 100, clientY: 170, atTime: 1032 });

    expect(instance.get().delta).toEqual({ x: 80, y: 0 });
    expect(instance.get().overId).toBe("a");
    expect(instance.api.order()).toEqual(["a", "b", "c"]);
    expect(String(part(instance, "item", 0).attrs["style"])).toContain("translate3d(80px, 0px, 0)");
    instance.dispose();
  });

  it("snaps the constrained position rather than the raw pointer delta", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS, modifiers: [snapToGrid(50)] });
    instance.api.setLayout(layout());
    down(instance);
    move(instance, 62, 1016);
    expect(instance.get().delta.y).toBe(0);

    move(instance, 100, 1032);
    expect(instance.get().delta.y).toBe(50);
    instance.dispose();
  });

  it("feeds adapter-supplied viewport facts to viewport-aware modifiers", () => {
    const instance = sortableStrictPrimitive({
      items: ITEMS,
      modifiers: [(state) => ({ x: state.viewport.width, y: state.point.y - state.delta.y })],
    });
    instance.api.setViewport({ width: 33, height: 20 });
    instance.api.setLayout(layout());
    down(instance);
    move(instance, 62, 1016);
    instance.api.pointerMove({ pointerId: 1, clientX: 100, clientY: 100, atTime: 1032 });

    expect(instance.get().delta).toEqual({ x: 33, y: 0 });
    instance.dispose();
  });
});


describe("sortableStrictPrimitive drop glide", () => {
  it("moves the active row to its measured landing slot while settling", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS, settleDurationMs: 80 });
    instance.api.setLayout(layout());
    down(instance);
    move(instance, 62, 1016);
    move(instance, 170, 1032);
    expect(instance.get().delta.y).toBe(120);

    const release = instance.api.pointerUp({ pointerId: 1, clientX: 20, clientY: 170, atTime: 1048 });
    expect(release.settleAfterMs).toBe(80);
    expect(instance.get().phase).toBe("settling");
    expect(instance.get().delta).toEqual({ x: 0, y: 100 });
    const style = String(part(instance, "item", 0).attrs["style"]);
    expect(style).toContain("translate3d(0px, 100px, 0)");
    expect(style).toContain("transition: transform 80ms ease");

    instance.api.settle();
    expect(instance.get().phase).toBe("idle");
    // Unadopted, the committed arrangement is held past the settle.
    expect(String(part(instance, "item", 0).attrs["style"])).toContain("translate3d(0px, 100px, 0)");
    instance.dispose();
  });
});


describe("sortableStrictPrimitive motion policy", () => {
  it("animates displaced rows without animating the pointer-following active row", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS, gapDurationMs: 90 });
    instance.api.setLayout(layout());
    down(instance);
    move(instance, 62, 1016);
    move(instance, 170, 1032);

    expect(String(part(instance, "item", 0).attrs["style"])).not.toContain("transition");
    expect(String(part(instance, "item", 1).attrs["style"])).toContain("transition: transform 90ms ease-out");
    instance.dispose();
  });

  it("suppresses gap and glide transitions when the adapter reports reduced motion", () => {
    const instance = sortableStrictPrimitive({ items: ITEMS, settleDurationMs: 80, reducedMotion: true });
    instance.api.setLayout(layout());
    down(instance);
    move(instance, 62, 1016);
    move(instance, 170, 1032);
    instance.api.pointerUp({ pointerId: 1, clientX: 20, clientY: 170, atTime: 1048 });

    expect(String(part(instance, "item", 0).attrs["style"])).not.toContain("transition");
    expect(String(part(instance, "item", 1).attrs["style"] ?? "")).not.toContain("transition");
    instance.dispose();
  });
});

describe("sortableStrictPrimitive multi-select", () => {
  const GROUP_ITEMS = ["a", "b", "c", "d", "e"] as const;
  const groupLayout = (): PrimitiveSortableStrictMeasurement[] =>
    GROUP_ITEMS.map((id, index) => ({
      id,
      rect: { x: 0, y: index * 100, width: 200, height: 100 },
    }));

  it("moves the frozen selected block with the primary and commits it once", () => {
    const onSortChange = vi.fn();
    const instance = sortableStrictPrimitive({
      items: GROUP_ITEMS,
      multiSelect: true,
      selectedIds: ["b", "d"],
      onSortChange,
    });
    instance.api.setLayout(groupLayout());

    instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 150, atTime: 1000 });
    instance.api.pointerMove({ pointerId: 1, clientX: 20, clientY: 162, atTime: 1016 });
    instance.api.pointerMove({ pointerId: 1, clientX: 20, clientY: 270, atTime: 1032 });

    expect(instance.get().activeId).toBe("b");
    expect(instance.get().draggingIds).toEqual(["b", "d"]);
    expect(instance.get().overId).toBe("c");
    expect(instance.api.order()).toEqual(["a", "c", "b", "d", "e"]);

    // Input indexes never change during a drag. The cargo row receives exactly
    // the primary's delta, while the displaced unselected row uses the gap.
    expect(String(part(instance, "item", 1).attrs["style"])).toContain("translate3d(0px, 120px, 0)");
    expect(String(part(instance, "item", 3).attrs["style"])).toContain("translate3d(0px, 120px, 0)");
    expect(String(part(instance, "item", 2).attrs["style"])).toContain("translate3d(0px, -100px, 0)");
    expect(part(instance, "item", 1).attrs["data-active"]).toBe("");
    expect(part(instance, "item", 1).attrs["data-dragging"]).toBe("");
    expect(part(instance, "item", 3).attrs["data-dragging"]).toBe("");
    expect(part(instance, "item", 3).attrs["data-active"]).toBeUndefined();

    instance.api.pointerUp({ pointerId: 1, clientX: 20, clientY: 270, atTime: 1048 });
    expect(onSortChange).toHaveBeenCalledTimes(1);
    expect(onSortChange).toHaveBeenCalledWith(["a", "c", "b", "d", "e"]);
    expect(instance.get().draggingIds).toEqual([]);
    instance.dispose();
  });

  it("collapses host selection when a press starts outside it", () => {
    const onSelectionChange = vi.fn();
    const instance = sortableStrictPrimitive({
      items: GROUP_ITEMS,
      multiSelect: true,
      selectedIds: ["b", "d"],
      onSelectionChange,
    });
    instance.api.setLayout(groupLayout());

    instance.api.pointerDown({ id: "c", pointerId: 1, clientX: 20, clientY: 250, atTime: 1000 });
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith(["c"]);
    expect(instance.get().draggingIds).toEqual(["c"]);
    instance.dispose();
  });

  it("keeps the press-time cargo even if host selection changes mid-drag", () => {
    const instance = sortableStrictPrimitive({
      items: GROUP_ITEMS,
      multiSelect: true,
      selectedIds: ["b", "d"],
    });
    instance.api.setLayout(groupLayout());
    instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 150, atTime: 1000 });
    instance.api.pointerMove({ pointerId: 1, clientX: 20, clientY: 162, atTime: 1016 });

    instance.update({ selectedIds: [] });
    instance.api.pointerMove({ pointerId: 1, clientX: 20, clientY: 270, atTime: 1032 });

    expect(instance.get().draggingIds).toEqual(["b", "d"]);
    expect(String(part(instance, "item", 3).attrs["style"])).toContain("translate3d(0px, 120px, 0)");
    instance.dispose();
  });

  it("uses the same frozen group for keyboard drags", () => {
    const onSortChange = vi.fn();
    const instance = sortableStrictPrimitive({
      items: GROUP_ITEMS,
      multiSelect: true,
      selectedIds: ["b", "d"],
      onSortChange,
    });
    instance.api.setLayout(groupLayout());

    instance.api.keyDown({ key: " ", id: "d", atTime: 1000 });
    expect(instance.get().draggingIds).toEqual(["b", "d"]);
    instance.api.keyDown({ key: "ArrowUp", atTime: 1016 });

    expect(instance.get().overId).toBe("c");
    expect(instance.api.order()).toEqual(["a", "b", "d", "c", "e"]);
    expect(part(instance, "item", 1).attrs["data-dragging"]).toBe("");
    expect(part(instance, "item", 3).attrs["data-active"]).toBe("");

    instance.api.keyDown({ key: "Enter", atTime: 1032 });
    expect(onSortChange).toHaveBeenCalledWith(["a", "b", "d", "c", "e"]);
    instance.dispose();
  });

  it("keeps multi-select off as an exact single-row drag", () => {
    const onSelectionChange = vi.fn();
    const instance = sortableStrictPrimitive({
      items: GROUP_ITEMS,
      selectedIds: ["b", "d"],
      onSelectionChange,
    });
    instance.api.setLayout(groupLayout());
    instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 150, atTime: 1000 });
    expect(onSelectionChange).not.toHaveBeenCalled();
    expect(instance.get().draggingIds).toEqual(["b"]);
    instance.dispose();
  });
});

describe("sortableStrictPrimitive press hygiene", () => {
  it("does not leave frozen dragging state behind for an unmeasured row", () => {
    const onSelectionChange = vi.fn();
    const instance = sortableStrictPrimitive({
      items: ITEMS,
      multiSelect: true,
      selectedIds: ["b"],
      onSelectionChange,
    });

    const effect = instance.api.pointerDown({
      id: "a",
      pointerId: 1,
      clientX: 20,
      clientY: 20,
      atTime: 1000,
    });
    expect(effect).toMatchObject({ preventDefault: false, capturePointer: false });
    expect(instance.get().draggingIds).toEqual([]);
    expect(onSelectionChange).not.toHaveBeenCalled();

    instance.api.keyDown({ key: " ", id: "a", atTime: 1016 });
    expect(instance.get().draggingIds).toEqual([]);
    expect(onSelectionChange).not.toHaveBeenCalled();
    instance.dispose();
  });

  it("ignores a second pointer press instead of replacing the frozen cargo", () => {
    const instance = sortableStrictPrimitive({
      items: ["a", "b", "c", "d"],
      multiSelect: true,
      selectedIds: ["b", "d"],
    });
    instance.api.setLayout(
      ["a", "b", "c", "d"].map((id, index) => ({
        id,
        rect: { x: 0, y: index * 100, width: 200, height: 100 },
      })),
    );
    instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 150, atTime: 1000 });
    instance.api.pointerMove({ pointerId: 1, clientX: 20, clientY: 162, atTime: 1016 });
    expect(instance.get().draggingIds).toEqual(["b", "d"]);

    const second = instance.api.pointerDown({ id: "c", pointerId: 2, clientX: 20, clientY: 250, atTime: 1032 });
    expect(second).toMatchObject({ preventDefault: false, capturePointer: false });
    expect(instance.get().activeId).toBe("b");
    expect(instance.get().draggingIds).toEqual(["b", "d"]);
    instance.dispose();
  });
});

describe("sortableStrictPrimitive measurable cargo", () => {
  it("drops selected rows the adapter has not measured instead of moving invisible cargo", () => {
    const instance = sortableStrictPrimitive({
      items: ["a", "b", "c", "d"],
      multiSelect: true,
      selectedIds: ["b", "d"],
    });
    instance.api.setLayout(["a", "b", "c"].map((id, index) => ({
      id,
      rect: { x: 0, y: index * 100, width: 200, height: 100 },
    })));
    instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 150, atTime: 1000 });
    expect(instance.get().draggingIds).toEqual(["b"]);
    instance.dispose();
  });
});
