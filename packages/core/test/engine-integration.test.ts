/** @vitest-environment jsdom */
// The one test that proves the two halves are one engine.
//
// Everything below the drag layer is tested against fakes, and everything above the
// motion layer is tested against a manual clock. What neither suite can see is the seam:
// a drag resolves an order, the order becomes a plan, the plan moves elements *through
// tracks*, and the elements end up somewhere the user can see. That seam is what this
// file exercises — with real DOM elements, a real controller, a real stage, and the
// manual frame loop, in jsdom.

import { describe, expect, it } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import { createDragController, createDragSpace, sortablePlan } from "@bevelo/dnd";
import { createStage } from "@bevelo/motion";

const ROW_HEIGHT = 100;

/** Three rows, 100 px each, in a vertical list. jsdom has no layout, so the rects are declared. */
const ROWS: Readonly<Record<string, { x: number; y: number; width: number; height: number }>> = {
  a: { x: 0, y: 0, width: 200, height: ROW_HEIGHT },
  b: { x: 0, y: 100, width: 200, height: ROW_HEIGHT },
  c: { x: 0, y: 200, width: 200, height: ROW_HEIGHT },
};

interface PointerInit { clientX?: number; clientY?: number; timeStamp?: number }

/** jsdom 26 has no PointerEvent, so the fields the tracker reads are defined onto a MouseEvent. */
function pointerEvent(type: string, init: PointerInit = {}): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  for (const [property, value] of [
    ["pointerId", 1],
    ["isPrimary", true],
    ["pointerType", "mouse"],
    ["timeStamp", init.timeStamp ?? 1000],
  ] as const) {
    Object.defineProperty(event, property, { configurable: true, value });
  }
  return event as unknown as PointerEvent;
}

/** jsdom measures nothing and computes no transform, so the fixture is the layout. */
function layOut(element: Element, id: keyof typeof ROWS): void {
  const box = ROWS[id];
  if (box === undefined) throw new Error("no rect for " + id);
  element.getBoundingClientRect = () => ({
    ...box,
    top: box.y,
    left: box.x,
    right: box.x + box.width,
    bottom: box.y + box.height,
    toJSON: () => box,
  }) as DOMRect;
}

describe("a drag moves the list, and the list moves through tracks", () => {
  it("turns a pointer drag into an order, a plan, and animated transforms", () => {
    const document = globalThis.document;
    const frame = createManualFrameLoop();
    const space = createDragSpace(document);

    // 1. The DOM: three rows in a list.
    const list = document.createElement("ul");
    const elements = new Map<string, HTMLElement>();
    for (const id of ["a", "b", "c"] as const) {
      const row = document.createElement("li");
      row.textContent = id;
      layOut(row, id);
      list.append(row);
      elements.set(id, row);
    }
    document.body.append(list);

    // 2. The drag layer: register, attach, and let it own the pointer.
    const events: string[] = [];
    const controller = createDragController({
      space,
      frame,
      activation: { distance: 2 },
      onEvent: (event) => events.push(event.type),
    });
    for (const id of ["a", "b", "c"] as const) {
      const element = elements.get(id);
      if (element === undefined) throw new Error("missing row " + id);
      space.registerDraggable({ id, element });
      space.registerDroppable({ id, element });
      controller.attach({ id, element });
    }

    // 3. Motion: one stage per row, driving y through the engine.
    const targets = new Map<string, number>([["a", 0], ["b", 0], ["c", 0]]);
    const stages = new Map<string, ReturnType<typeof createStage>>();
    for (const id of ["a", "b", "c"] as const) {
      const element = elements.get(id);
      if (element === undefined) throw new Error("missing row " + id);
      const stage = createStage(element, {
        frame,
        policy: { type: "tween", durationMs: 100, ease: "linear" },
      });
      stage.track({ name: "y", role: "transform", intent: () => targets.get(id) ?? 0 });
      stages.set(id, stage);
    }
    frame.advance(16);

    // 4. Drag row A down past row B.
    const rowA = elements.get("a");
    if (rowA === undefined) throw new Error("missing row a");
    rowA.dispatchEvent(pointerEvent("pointerdown", { clientY: 50 }));
    document.dispatchEvent(pointerEvent("pointermove", { clientY: 62, timeStamp: 1016 }));
    document.dispatchEvent(pointerEvent("pointermove", { clientY: 170, timeStamp: 1032 }));

    expect(controller.snapshot.phase).toBe("dragging");
    expect(controller.snapshot.activeId).toBe("a");
    expect(controller.snapshot.overId).toBe("b");

    // 5. The plan: the active row is absent (it follows the pointer), the displaced row
    //    has moved up by one slot. That is the whole spatial contract, as data.
    const plan = controller.plan();
    expect(plan.has("a")).toBe(false);
    expect(plan.get("b")).toEqual({ x: 0, y: -ROW_HEIGHT });

    // 6. The plan becomes tracks: the displaced row springs to its new slot while the
    //    active row is untouched (the pointer owns it, not the engine).
    targets.set("b", -ROW_HEIGHT);
    stages.get("b")?.request();

    frame.advance(16);
    const midway = elements.get("b")?.style.transform ?? "";
    // Mid-tween: it has started moving but has not arrived.
    expect(midway).toContain("translate3d(");
    expect(midway).not.toContain("-100px");

    frame.advance(200);
    expect(elements.get("b")?.style.transform).toContain("-100px");
    // The active row stays on its own track value: the pointer owns its transform, and the
    // plan deliberately has no entry for it, so the engine wrote the neutral one and no more.
    expect(elements.get("a")?.style.transform).toBe("translate3d(0px, 0px, 0px)");

    // 7. Release: the order is reported, and settling is the host's call.
    document.dispatchEvent(pointerEvent("pointerup", { clientY: 170, timeStamp: 1100 }));
    expect(events).toContain("start");
    expect(events).toContain("over");
    expect(events).toContain("end");
    expect(controller.snapshot.order).toEqual(["b", "a", "c"]);

    for (const stage of stages.values()) stage.dispose();
    controller.dispose();
    space.dispose();
    list.remove();
  });

  it("keeps the plan and the order in agreement, whichever way the drag goes", () => {
    const plan = sortablePlan({
      items: [
        { id: "a", rect: ROWS.a ?? { x: 0, y: 0, width: 200, height: ROW_HEIGHT } },
        { id: "b", rect: ROWS.b ?? { x: 0, y: 100, width: 200, height: ROW_HEIGHT } },
        { id: "c", rect: ROWS.c ?? { x: 0, y: 200, width: 200, height: ROW_HEIGHT } },
      ],
      activeId: "c",
      overId: "a",
      orientation: "vertical",
    });
    // Dragging the last row to the top: the two above it take one slot down each.
    expect(plan.get("a")).toEqual({ x: 0, y: ROW_HEIGHT });
    expect(plan.get("b")).toEqual({ x: 0, y: ROW_HEIGHT });
    expect(plan.has("c")).toBe(false);
  });
});
