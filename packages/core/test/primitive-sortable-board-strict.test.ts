// @vitest-environment node

import { describe, expect, it, vi } from "vite-plus/test";
import { sortableBoardStrictPrimitive } from "../src/primitives/sortable-board-strict";

const INPUT = [
  { id: "left", items: ["a", "b"] },
  { id: "right", items: ["c"] },
] as const;

function layout() {
  return [
    {
      id: "left",
      rect: { x: 0, y: 0, width: 200, height: 200 },
      items: [
        { id: "a", rect: { x: 0, y: 0, width: 160, height: 40 } },
        { id: "b", rect: { x: 0, y: 50, width: 160, height: 40 } },
      ],
    },
    {
      id: "right",
      rect: { x: 250, y: 0, width: 200, height: 200 },
      items: [{ id: "c", rect: { x: 250, y: 0, width: 160, height: 40 } }],
    },
  ];
}

describe("sortableBoardStrictPrimitive", () => {
  it("projects a cross-container move as pure board state", () => {
    const instance = sortableBoardStrictPrimitive({ containers: INPUT });
    instance.api.setLayout(layout());
    const press = instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 60, atTime: 1000 });
    expect(press).toMatchObject({ capturePointer: true, focusItem: "b" });

    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1016 });
    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1024 });
    expect(instance.get().phase).toBe("dragging");
    expect(instance.get().overContainerId).toBe("right");
    expect(instance.get().overIndex).toBe(1);
    expect(instance.api.containers()).toEqual([
      { id: "left", items: ["a"] },
      { id: "right", items: ["c", "b"] },
    ]);
    instance.dispose();
  });

  it("commits a changed board once on drop", () => {
    const onBoardChange = vi.fn();
    const instance = sortableBoardStrictPrimitive({ containers: INPUT, onBoardChange });
    instance.api.setLayout(layout());
    instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 60, atTime: 1000 });
    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1016 });
    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1024 });
    const release = instance.api.pointerUp({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1032 });

    expect(release.releasePointer).toBe(true);
    expect(onBoardChange).toHaveBeenCalledTimes(1);
    expect(onBoardChange).toHaveBeenCalledWith([
      { id: "left", items: ["a"] },
      { id: "right", items: ["c", "b"] },
    ]);
    expect(instance.get().phase).toBe("idle");
    instance.dispose();
  });

  it("exposes scoped container and item parts without a document", () => {
    const instance = sortableBoardStrictPrimitive({ containers: INPUT, id: "board" });
    const container = instance.part("container", { scope: "left" });
    const item = instance.part("item", { scope: "left", index: 1 });
    expect(container?.attrs["data-container-id"]).toBe("left");
    expect(item?.attrs["data-id"]).toBe("b");
    expect(item?.state).toMatchObject({ id: "b", containerId: "left", index: 1 });
    instance.dispose();
  });
  it("keeps a press below the activation distance as a pending click", () => {
    const onBoardChange = vi.fn();
    const instance = sortableBoardStrictPrimitive({ containers: INPUT, onBoardChange });
    instance.api.setLayout(layout());
    instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 60, atTime: 1000 });
    instance.api.pointerMove({ pointerId: 1, clientX: 22, clientY: 61, atTime: 1016 });
    expect(instance.get().phase).toBe("pending");
    instance.api.pointerUp({ pointerId: 1, clientX: 22, clientY: 61, atTime: 1032 });
    expect(instance.get().phase).toBe("idle");
    expect(onBoardChange).not.toHaveBeenCalled();
    instance.dispose();
  });

  it("projects a same-container move and describes displaced row transforms", () => {
    const instance = sortableBoardStrictPrimitive({ containers: INPUT });
    instance.api.setLayout(layout());
    instance.api.pointerDown({ id: "a", pointerId: 1, clientX: 20, clientY: 20, atTime: 1000 });
    instance.api.pointerMove({ pointerId: 1, clientX: 20, clientY: 80, atTime: 1016 });
    instance.api.pointerMove({ pointerId: 1, clientX: 20, clientY: 80, atTime: 1024 });

    expect(instance.api.containers()[0]?.items).toEqual(["b", "a"]);
    const displaced = instance.part("item", { scope: "left", index: 1 });
    expect(displaced?.attrs["data-id"]).toBe("b");
    expect(String(displaced?.attrs.style)).toContain("translate3d(0px, -50px, 0)");
    instance.dispose();
  });

  it("keeps the last insertion target while the pointer is outside every container", () => {
    const instance = sortableBoardStrictPrimitive({ containers: INPUT });
    instance.api.setLayout(layout());
    instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 60, atTime: 1000 });
    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1016 });
    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1024 });
    expect(instance.get().overContainerId).toBe("right");
    instance.api.pointerMove({ pointerId: 1, clientX: 500, clientY: 300, atTime: 1032 });
    expect(instance.get().overContainerId).toBe("right");
    expect(instance.api.containers()[1]?.items).toEqual(["c", "b"]);
    instance.dispose();
  });

  it("runs a keyboard drag through the same board state machine", () => {
    const onBoardChange = vi.fn();
    const instance = sortableBoardStrictPrimitive({ containers: INPUT, onBoardChange });
    instance.api.setLayout(layout());
    const lift = instance.api.keyDown({ key: " ", id: "b", atTime: 1000 });
    expect(lift.preventDefault).toBe(true);
    expect(instance.get().phase).toBe("dragging");
    instance.api.keyDown({ key: "ArrowRight", atTime: 1016 });
    expect(instance.get().overContainerId).toBe("right");
    expect(instance.api.containers()).toEqual([
      { id: "left", items: ["a"] },
      { id: "right", items: ["c", "b"] },
    ]);
    instance.api.keyDown({ key: "ArrowUp", atTime: 1032 });
    expect(instance.api.containers()[1]?.items).toEqual(["b", "c"]);
    instance.api.keyDown({ key: " ", atTime: 1080 });
    expect(onBoardChange).toHaveBeenCalledTimes(1);
    expect(onBoardChange.mock.calls[0]?.[0]).toEqual([
      { id: "left", items: ["a"] },
      { id: "right", items: ["b", "c"] },
    ]);
    expect(instance.get().phase).toBe("idle");
    instance.dispose();
  });

  it("cancels back to the input board without committing", () => {
    const onBoardChange = vi.fn();
    const instance = sortableBoardStrictPrimitive({ containers: INPUT, onBoardChange });
    instance.api.setLayout(layout());
    instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 60, atTime: 1000 });
    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1016 });
    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1024 });
    expect(instance.api.containers()[1]?.items).toEqual(["c", "b"]);
    instance.api.keyDown({ key: "Escape", atTime: 1032 });
    expect(instance.get().phase).toBe("idle");
    expect(instance.api.containers()).toEqual(INPUT);
    expect(onBoardChange).not.toHaveBeenCalled();
    instance.dispose();
  });

  it("defers a timed drop commit to the adapter-owned settle tick", () => {
    const onBoardChange = vi.fn();
    const instance = sortableBoardStrictPrimitive({
      containers: INPUT,
      onBoardChange,
      settleDurationMs: 80,
    });
    instance.api.setLayout(layout());
    instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 60, atTime: 1000 });
    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1016 });
    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1024 });
    const release = instance.api.pointerUp({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1032 });
    expect(release.settleAfterMs).toBe(80);
    expect(instance.get().phase).toBe("settling");
    expect(onBoardChange).not.toHaveBeenCalled();
    instance.api.settle();
    expect(onBoardChange).toHaveBeenCalledTimes(1);
    expect(instance.get().phase).toBe("idle");
    instance.dispose();
  });

  it("uses the adapter's handle fact as pure activation policy", () => {
    const instance = sortableBoardStrictPrimitive({ containers: INPUT, handleOnly: true });
    instance.api.setLayout(layout());
    expect(instance.api.pointerDown({
      id: "b",
      pointerId: 1,
      clientX: 20,
      clientY: 60,
      atTime: 1000,
      handle: false,
    }).capturePointer).toBe(false);
    expect(instance.api.pointerDown({
      id: "b",
      pointerId: 1,
      clientX: 20,
      clientY: 60,
      atTime: 1000,
      handle: true,
    }).capturePointer).toBe(true);
    instance.dispose();
  });

  it("announces lift, move, drop and cancellation through tokened plain text", () => {
    const instance = sortableBoardStrictPrimitive({ containers: INPUT });
    instance.api.setLayout(layout());
    instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 60, atTime: 1000 });
    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1016 });
    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 20, atTime: 1024 });
    const afterMove = instance.get();
    expect(afterMove.announcement).toContain("b");
    expect(afterMove.announcementToken).toBeGreaterThan(0);
    instance.api.keyDown({ key: "Escape", atTime: 1032 });
    expect(instance.get().announcement).toContain("cancelled");
    instance.dispose();
  });


  it("commits locally when uncontrolled and still reports the change", () => {
    const onBoardChange = vi.fn();
    const instance = sortableBoardStrictPrimitive({ defaultContainers: INPUT, onBoardChange });
    instance.api.setLayout(layout());
    instance.api.keyDown({ key: "Enter", id: "a", atTime: 1000 });
    instance.api.keyDown({ key: "ArrowDown", atTime: 1016 });
    instance.api.keyDown({ key: "Enter", atTime: 1032 });
    expect(onBoardChange).toHaveBeenCalledTimes(1);
    expect(instance.api.value()[0]?.items).toEqual(["b", "a"]);
    expect(instance.part("item", { scope: "left", index: 0 })?.attrs["data-id"]).toBe("b");
    instance.dispose();
  });

  it("keeps a controlled board until the host sends the next one", () => {
    const instance = sortableBoardStrictPrimitive({ containers: INPUT, onBoardChange: () => {} });
    instance.api.setLayout(layout());
    instance.api.keyDown({ key: "Enter", id: "a", atTime: 1000 });
    instance.api.keyDown({ key: "ArrowDown", atTime: 1016 });
    instance.api.keyDown({ key: "Enter", atTime: 1032 });
    expect(instance.api.value()).toEqual(INPUT);
    instance.dispose();
  });

  it("moves across an empty container and renders its empty part", () => {
    const board = [
      { id: "left", items: ["a"] },
      { id: "middle", items: [] },
      { id: "right", items: ["c"] },
    ];
    const instance = sortableBoardStrictPrimitive({ defaultContainers: board });
    instance.api.setLayout([
      { id: "left", rect: { x: 0, y: 0, width: 200, height: 200 }, items: [{ id: "a", rect: { x: 0, y: 0, width: 160, height: 40 } }] },
      { id: "middle", rect: { x: 250, y: 0, width: 200, height: 200 }, items: [] },
      { id: "right", rect: { x: 500, y: 0, width: 200, height: 200 }, items: [{ id: "c", rect: { x: 500, y: 0, width: 160, height: 40 } }] },
    ]);
    expect(instance.part("empty", { scope: "middle" })?.attrs["data-part"]).toBe("empty");
    expect(instance.part("empty", { scope: "left" })).toBeUndefined();
    instance.api.keyDown({ key: " ", id: "a", atTime: 1000 });
    instance.api.keyDown({ key: "ArrowRight", atTime: 1016 });
    expect(instance.get().overContainerId).toBe("middle");
    expect(instance.get().delta).toEqual({ x: 250, y: 0 });
    expect(instance.part("container", { scope: "left" })?.attrs["data-empty"]).toBe("");
    instance.api.keyDown({ key: "ArrowLeft", rtl: true, atTime: 1032 });
    expect(instance.get().overContainerId).toBe("right");
    instance.api.keyDown({ key: "Tab", atTime: 1048 });
    expect(instance.get().phase).toBe("idle");
    expect(instance.api.value()).toEqual(board);
    instance.dispose();
  });

  it("lands a forward same-container move on the target slot", () => {
    const instance = sortableBoardStrictPrimitive({
      containers: [{ id: "left", items: ["a", "b", "c"] }],
      settleDurationMs: 200,
    });
    instance.api.setLayout([{
      id: "left",
      rect: { x: 0, y: 0, width: 200, height: 300 },
      items: [
        { id: "a", rect: { x: 0, y: 0, width: 160, height: 40 } },
        { id: "b", rect: { x: 0, y: 50, width: 160, height: 40 } },
        { id: "c", rect: { x: 0, y: 100, width: 160, height: 80 } },
      ],
    }]);
    instance.api.keyDown({ key: " ", id: "a", atTime: 1000 });
    instance.api.keyDown({ key: "End", atTime: 1016 });
    const effects = instance.api.keyDown({ key: " ", atTime: 1032 });
    expect(effects.settleAfterMs).toBe(200);
    expect(instance.get().phase).toBe("settling");
    expect(instance.get().delta).toEqual({ x: 0, y: 140 });
    instance.dispose();
  });

  it("projects into the whole column when only a window of rows is measured", () => {
    const long = Array.from({ length: 1000 }, (_, index) => "row-" + String(index));
    const onBoardChange = vi.fn();
    const instance = sortableBoardStrictPrimitive({
      containers: [{ id: "left", items: ["a"] }, { id: "long", items: long }],
      onBoardChange,
    });
    const window = long.slice(500, 505).map((id, offset) => ({
      id,
      rect: { x: 300, y: offset * 50, width: 160, height: 40 },
    }));
    instance.api.setLayout([
      { id: "left", rect: { x: 0, y: 0, width: 200, height: 300 }, items: [{ id: "a", rect: { x: 0, y: 0, width: 160, height: 40 } }] },
      { id: "long", rect: { x: 300, y: 0, width: 200, height: 300 }, items: window },
    ]);
    instance.api.pointerDown({ id: "a", pointerId: 1, clientX: 20, clientY: 20, atTime: 1000 });
    instance.api.pointerMove({ pointerId: 1, clientX: 380, clientY: 60, atTime: 1016 });
    instance.api.pointerMove({ pointerId: 1, clientX: 380, clientY: 60, atTime: 1032 });
    const projected = instance.api.containers()[1]?.items ?? [];
    expect(projected).toHaveLength(1001);
    expect(projected.indexOf("a")).toBe(501);
    expect(instance.part("item", { scope: "long", index: 502 })?.attrs["style"]).toContain("translate3d(0px, 50px, 0)");
    expect(instance.part("item", { scope: "long", index: 500 })?.attrs["style"]).toContain("translate3d(0px, 0px, 0)");
    instance.api.pointerUp({ pointerId: 1, clientX: 380, clientY: 60, atTime: 1048 });
    expect(onBoardChange.mock.calls[0]?.[0]?.[1]?.items.indexOf("a")).toBe(501);
    instance.dispose();
  });
});

describe("sortableBoardStrictPrimitive multi-select", () => {
  const BOARD = [
    { id: "left", items: ["a", "b", "c"] },
    { id: "right", items: ["d", "e"] },
  ] as const;

  function multiLayout() {
    return [
      {
        id: "left",
        rect: { x: 0, y: 0, width: 200, height: 220 },
        items: [
          { id: "a", rect: { x: 0, y: 0, width: 160, height: 40 } },
          { id: "b", rect: { x: 0, y: 50, width: 160, height: 40 } },
          { id: "c", rect: { x: 0, y: 100, width: 160, height: 40 } },
        ],
      },
      {
        id: "right",
        rect: { x: 250, y: 0, width: 200, height: 220 },
        items: [
          { id: "d", rect: { x: 250, y: 0, width: 160, height: 40 } },
          { id: "e", rect: { x: 250, y: 50, width: 160, height: 40 } },
        ],
      },
    ];
  }

  it("projects and commits frozen cargo across containers as one block", () => {
    const onBoardChange = vi.fn();
    const instance = sortableBoardStrictPrimitive({
      containers: BOARD,
      multiSelect: true,
      selectedIds: ["b", "d"],
      dragOverlay: false,
      onBoardChange,
    });
    instance.api.setLayout(multiLayout());
    instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 70, atTime: 1000 });
    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 80, atTime: 1016 });
    instance.api.pointerMove({ pointerId: 1, clientX: 300, clientY: 80, atTime: 1032 });

    expect(instance.get().activeId).toBe("b");
    expect(instance.get().draggingIds).toEqual(["b", "d"]);
    expect(instance.get().overContainerId).toBe("right");
    expect(instance.api.containers()).toEqual([
      { id: "left", items: ["a", "c"] },
      { id: "right", items: ["e", "b", "d"] },
    ]);

    const primary = instance.part("item", { scope: "left", index: 1 });
    const cargo = instance.part("item", { scope: "right", index: 0 });
    expect(primary?.attrs["data-active"]).toBe("");
    expect(primary?.attrs["data-dragging"]).toBe("");
    expect(cargo?.attrs["data-dragging"]).toBe("");
    expect(cargo?.attrs["data-active"]).toBeUndefined();
    expect(cargo?.attrs.style).toBeDefined();
    expect(cargo?.attrs.style).toBe(primary?.attrs.style);
    // c closes b's vacated slot; e closes d's vacated slot. Counting only the
    // primary would send e downward even though its final slot is upward.
    expect(String(instance.part("item", { scope: "left", index: 2 })?.attrs.style)).toContain("translate3d(0px, -50px, 0)");
    expect(String(instance.part("item", { scope: "right", index: 1 })?.attrs.style)).toContain("translate3d(0px, -50px, 0)");

    instance.api.pointerUp({ pointerId: 1, clientX: 300, clientY: 80, atTime: 1048 });
    expect(onBoardChange).toHaveBeenCalledTimes(1);
    expect(onBoardChange).toHaveBeenCalledWith([
      { id: "left", items: ["a", "c"] },
      { id: "right", items: ["e", "b", "d"] },
    ]);
    expect(instance.get().draggingIds).toEqual([]);
    instance.dispose();
  });

  it("collapses host selection when a board press starts outside it", () => {
    const onSelectionChange = vi.fn();
    const instance = sortableBoardStrictPrimitive({
      containers: BOARD,
      multiSelect: true,
      selectedIds: ["b", "d"],
      onSelectionChange,
    });
    instance.api.setLayout(multiLayout());
    instance.api.pointerDown({ id: "c", pointerId: 1, clientX: 20, clientY: 120, atTime: 1000 });
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith(["c"]);
    expect(instance.get().draggingIds).toEqual(["c"]);
    instance.dispose();
  });

  it("anchors keyboard movement at the primary even when it is not the first cargo row", () => {
    const onBoardChange = vi.fn();
    const board = [{ id: "left", items: ["a", "b", "c", "d", "e"] }];
    const instance = sortableBoardStrictPrimitive({
      containers: board,
      multiSelect: true,
      selectedIds: ["b", "d"],
      onBoardChange,
    });
    instance.api.setLayout([{
      id: "left",
      rect: { x: 0, y: 0, width: 200, height: 300 },
      items: ["a", "b", "c", "d", "e"].map((id, index) => ({
        id,
        rect: { x: 0, y: index * 50, width: 160, height: 40 },
      })),
    }]);

    instance.api.keyDown({ key: " ", id: "d", atTime: 1000 });
    expect(instance.get().draggingIds).toEqual(["b", "d"]);
    instance.api.keyDown({ key: "ArrowUp", atTime: 1016 });
    expect(instance.api.containers()).toEqual([
      { id: "left", items: ["a", "b", "d", "c", "e"] },
    ]);
    instance.api.keyDown({ key: "Enter", atTime: 1032 });
    expect(onBoardChange).toHaveBeenCalledWith([
      { id: "left", items: ["a", "b", "d", "c", "e"] },
    ]);
    instance.dispose();
  });

  it("freezes cargo even if host selection changes mid-drag", () => {
    const instance = sortableBoardStrictPrimitive({
      containers: BOARD,
      multiSelect: true,
      selectedIds: ["b", "d"],
    });
    instance.api.setLayout(multiLayout());
    instance.api.keyDown({ key: " ", id: "b", atTime: 1000 });
    instance.update({ selectedIds: [] });
    expect(instance.get().draggingIds).toEqual(["b", "d"]);
    instance.api.keyDown({ key: "ArrowRight", atTime: 1016 });
    expect(instance.api.containers()[1]?.items).toEqual(["e", "b", "d"]);
    instance.dispose();
  });
});

describe("sortableBoardStrictPrimitive measurable cargo", () => {
  it("drops selected rows the adapter has not measured instead of moving invisible cargo", () => {
    const instance = sortableBoardStrictPrimitive({
      containers: [
        { id: "left", items: ["a", "b"] },
        { id: "right", items: ["d"] },
      ],
      multiSelect: true,
      selectedIds: ["b", "d"],
    });
    instance.api.setLayout([{
      id: "left",
      rect: { x: 0, y: 0, width: 200, height: 200 },
      items: [
        { id: "a", rect: { x: 0, y: 0, width: 160, height: 40 } },
        { id: "b", rect: { x: 0, y: 50, width: 160, height: 40 } },
      ],
    }]);
    instance.api.pointerDown({ id: "b", pointerId: 1, clientX: 20, clientY: 70, atTime: 1000 });
    expect(instance.get().draggingIds).toEqual(["b"]);
    instance.dispose();
  });
});

describe("sortableBoardStrictPrimitive exact layout projection", () => {
  it("packs a variable-height multi-row block into its final same-container slots", () => {
    const instance = sortableBoardStrictPrimitive({
      containers: [{ id: "left", items: ["a", "b", "c", "d"] }],
      multiSelect: true,
      selectedIds: ["b", "c"],
    });
    instance.api.setLayout([{
      id: "left",
      rect: { x: 0, y: 0, width: 200, height: 220 },
      items: [
        { id: "a", rect: { x: 0, y: 0, width: 160, height: 20 } },
        { id: "b", rect: { x: 0, y: 30, width: 160, height: 50 } },
        { id: "c", rect: { x: 0, y: 90, width: 160, height: 30 } },
        { id: "d", rect: { x: 0, y: 130, width: 160, height: 40 } },
      ],
    }]);

    instance.api.keyDown({ key: " ", id: "b", atTime: 1000 });
    instance.api.keyDown({ key: "ArrowDown", atTime: 1016 });
    expect(instance.api.containers()).toEqual([
      { id: "left", items: ["a", "d", "b", "c"] },
    ]);
    // Final packing is a(y0,h20), d(y30,h40), b(y80,h50), c(y140,h30).
    // The primary started at y30, so its exact landing travel is 50, not the
    // trailing edge of whichever row happened to occupy the target index before.
    expect(instance.get().delta).toEqual({ x: 0, y: 50 });
    expect(String(instance.part("item", { scope: "left", index: 3 })?.attrs.style)).toContain("translate3d(0px, -100px, 0)");
    instance.dispose();
  });

  it("packs variable-height cargo into a target container using that container's spacing", () => {
    const instance = sortableBoardStrictPrimitive({
      containers: [
        { id: "left", items: ["a", "b"] },
        { id: "right", items: ["c", "d"] },
      ],
      multiSelect: true,
      selectedIds: ["b", "d"],
    });
    instance.api.setLayout([
      {
        id: "left",
        rect: { x: 0, y: 0, width: 200, height: 160 },
        items: [
          { id: "a", rect: { x: 0, y: 0, width: 160, height: 20 } },
          { id: "b", rect: { x: 0, y: 28, width: 160, height: 60 } },
        ],
      },
      {
        id: "right",
        rect: { x: 250, y: 0, width: 200, height: 220 },
        items: [
          { id: "c", rect: { x: 250, y: 0, width: 160, height: 30 } },
          { id: "d", rect: { x: 250, y: 42, width: 160, height: 20 } },
        ],
      },
    ]);

    instance.api.keyDown({ key: " ", id: "b", atTime: 1000 });
    instance.api.keyDown({ key: "ArrowRight", atTime: 1016 });
    expect(instance.api.containers()).toEqual([
      { id: "left", items: ["a"] },
      { id: "right", items: ["c", "b", "d"] },
    ]);
    // Right's gap is 12: c ends at y30, so b lands at y42. b started at y28.
    expect(instance.get().delta).toEqual({ x: 250, y: 14 });
    instance.dispose();
  });

  it("falls back instead of inventing exact geometry for an unmeasured virtual row", () => {
    const instance = sortableBoardStrictPrimitive({
      containers: [{ id: "left", items: ["a", "b", "c", "d"] }],
      multiSelect: true,
      selectedIds: ["b", "c"],
    });
    instance.api.setLayout([{
      id: "left",
      rect: { x: 0, y: 0, width: 200, height: 220 },
      items: [
        { id: "a", rect: { x: 0, y: 0, width: 160, height: 20 } },
        { id: "b", rect: { x: 0, y: 30, width: 160, height: 50 } },
        { id: "c", rect: { x: 0, y: 90, width: 160, height: 30 } },
      ],
    }]);

    instance.api.keyDown({ key: " ", id: "b", atTime: 1000 });
    instance.api.keyDown({ key: "ArrowDown", atTime: 1016 });
    // d is virtual and unmeasured, so the exact pack is unknowable. The
    // neighbour fallback remains deterministic rather than treating d as zero.
    expect(instance.get().delta).toEqual({ x: 0, y: 40 });

    // When the virtualized host reveals d and the adapter reports its fact, the
    // same keyboard drag is reprojected exactly without a new input frame.
    instance.api.setLayout([{
      id: "left",
      rect: { x: 0, y: 0, width: 200, height: 220 },
      items: [
        { id: "a", rect: { x: 0, y: 0, width: 160, height: 20 } },
        { id: "b", rect: { x: 0, y: 30, width: 160, height: 50 } },
        { id: "c", rect: { x: 0, y: 90, width: 160, height: 30 } },
        { id: "d", rect: { x: 0, y: 130, width: 160, height: 40 } },
      ],
    }]);
    expect(instance.get().delta).toEqual({ x: 0, y: 50 });
    instance.dispose();
  });
});
