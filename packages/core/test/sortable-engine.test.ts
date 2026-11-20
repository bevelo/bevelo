/** @vitest-environment jsdom */
// The dedup proof: the same behaviours the hand-written sortable had, driven by the
// engine instead. Every frame is delivered by a manual loop, so "mid-drag" is a fact the
// test controls rather than a race.
//
// jsdom has no layout and no PointerEvent. The fixture supplies both: rows of a declared
// size, and pointer events whose fields the tracker reads. Those are the only stubs —
// the component, the controller, the space, the stage and the frame loop are real.

import { afterEach, describe, expect, it } from "vite-plus/test";
import type { FrameLoop, ManualFrameLoop } from "@ui-kit/runtime";
import { createManualFrameLoop } from "@ui-kit/runtime";
import type { SortableEngineApi } from "../src/components/sortable-engine";
import { sortableEngine } from "../src/components/sortable-engine";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof sortableEngine>;
type MountOptions = Parameters<typeof sortableEngine>[0];

const ITEMS = ["a", "b", "c"] as const;
const ROW = 100;

interface PointerInit {
  readonly clientX?: number;
  readonly clientY?: number;
  readonly pointerId?: number;
  readonly timeStamp?: number;
}

/** The fields the runtime tracker reads, defined onto a MouseEvent (jsdom 26 has no PointerEvent). */
function pointerEvent(type: string, init: PointerInit = {}): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  for (const [property, value] of [
    ["pointerId", init.pointerId ?? 1],
    ["isPrimary", true],
    ["pointerType", "mouse"],
    ["timeStamp", init.timeStamp ?? 1000],
  ] as const) {
    Object.defineProperty(event, property, { configurable: true, value });
  }
  return event as unknown as PointerEvent;
}

const instances: Instance[] = [];
const loops: ManualFrameLoop[] = [];

function mount(options: MountOptions = {}): { instance: Instance; frame: ManualFrameLoop } {
  const frame = createManualFrameLoop();
  loops.push(frame);
  const instance = sortableEngine({ items: ITEMS, frame, ...options });
  document.body.append(instance.element);
  instances.push(instance);
  // Effects are microtasks; the first flush is what creates the stages and the controller.
  flush();
  return { instance, frame };
}

/**
 * jsdom lays nothing out, so a test declares the geometry. The stub is set after mount and
 * before the first drag, because the engine measures lazily (at activation, or at a
 * keyboard lift) rather than at mount.
 */
function stubLayout(instance: Instance, orientation: "vertical" | "horizontal" = "vertical"): void {
  // The index comes from the DOM, not from the fixture: after the host adopts an order
  // the rendered order is the layout, and a stale index would measure a move that is not
  // there.
  for (const [index, id] of itemsOf(instance).entries()) {
    const element = item(instance, id);
    const x = orientation === "vertical" ? 0 : index * ROW;
    const y = orientation === "vertical" ? index * ROW : 0;
    const width = orientation === "vertical" ? 200 : ROW;
    const height = orientation === "vertical" ? ROW : 200;
    element.getBoundingClientRect = () =>
      ({
        x,
        y,
        top: y,
        left: x,
        width,
        height,
        right: x + width,
        bottom: y + height,
        toJSON: () => ({}),
      }) as DOMRect;
  }
}

function item(instance: Instance, id: string): HTMLElement {
  const element = instance.element.querySelector<HTMLElement>(`[data-id="${id}"]`);
  if (element === null) throw new Error(`the list has no item "${id}"`);
  return element;
}

function handleOf(instance: Instance, id: string): HTMLElement {
  const element = item(instance, id).querySelector<HTMLElement>('[data-part="handle"]');
  if (element === null) throw new Error(`the item "${id}" has no handle`);
  return element;
}

/** The rendered rows, in DOM order: the instructions element is not a row. */
function itemsOf(instance: Instance): string[] {
  return [...instance.element.querySelectorAll("[data-id]")].map(
    (child) => child.getAttribute("data-id") ?? "",
  );
}

function instructions(instance: Instance): HTMLElement {
  const element = instance.element.querySelector<HTMLElement>('[data-part="instructions"]');
  if (element === null) throw new Error("the list has no keyboard instructions");
  return element;
}

function tabbable(instance: Instance): Element[] {
  return [...instance.element.querySelectorAll('[tabindex="0"]')];
}

function translateOf(element: Element): { x: number; y: number } | undefined {
  const match = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px, (-?[\d.]+)px\)/.exec(
    (element as HTMLElement).style.transform,
  );
  if (match === null) return undefined;
  return { x: Number(match[1]), y: Number(match[2]) };
}

function key(target: Element, name: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
}

/** Presses the row at its centre, travels past the activation distance, and holds. */
function press(instance: Instance, id: string, orientation: "vertical" | "horizontal" = "vertical"): void {
  const at = orientation === "vertical" ? { clientX: 20, clientY: 50 } : { clientX: 50, clientY: 20 };
  item(instance, id).dispatchEvent(pointerEvent("pointerdown", at));
  flush();
}

function travel(
  instance: Instance,
  toIndex: number,
  orientation: "vertical" | "horizontal" = "vertical",
): void {
  // Activation distance is 4px, so the first 12px sample turns the press into a drag.
  // The second lands the active row's centre past the target row's centre.
  if (orientation === "vertical") {
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 20, clientY: 62, timeStamp: 1016 }));
    document.dispatchEvent(
      pointerEvent("pointermove", { clientX: 20, clientY: 50 + toIndex * ROW + 20, timeStamp: 1032 }),
    );
  } else {
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 62, clientY: 20, timeStamp: 1016 }));
    document.dispatchEvent(
      pointerEvent("pointermove", { clientX: 50 + toIndex * ROW + 20, clientY: 20, timeStamp: 1032 }),
    );
  }
  flush();
}

function release(clientY = 170): void {
  document.dispatchEvent(pointerEvent("pointerup", { clientX: 20, clientY }));
  flush();
}

/**
 * A drop commits when the landing glide finishes, not at pointerup: the dragged
 * row animates to its prospective slot for `gapDurationMs` (180 by default)
 * before the host is told to adopt the order. Tests that assert the commit
 * await the glide; tests about the drag itself never reach it.
 */
function afterDrop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 260));
}

afterEach(() => {
  for (const instance of instances.splice(0)) instance.dispose();
  for (const frame of loops.splice(0)) frame.dispose();
  document.body.innerHTML = "";
});

describe("sortable engine rendering", () => {
  it("renders the host's order as a labelled list with the sortable aria wiring", () => {
    const { instance } = mount({ label: "Sections" });
    const root = instance.element;
    expect(root.getAttribute("role")).toBe("list");
    expect(root.getAttribute("aria-label")).toBe("Sections");
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(root.hasAttribute("data-disabled")).toBe(false);
    expect(root.firstElementChild).toBe(instructions(instance));
    expect(itemsOf(instance)).toEqual(["a", "b", "c"]);
    expect(instance.api.order()).toEqual(["a", "b", "c"]);
    const first = item(instance, "a");
    expect(first.getAttribute("role")).toBe("listitem");
    expect(first.getAttribute("aria-roledescription")).toBe("sortable item");
    expect(first.textContent).toBe("a");
    // APG: the list and every row describe the keyboard contract.
    const describedBy = instructions(instance).getAttribute("id");
    expect(root.getAttribute("aria-describedby")).toBe(describedBy);
    for (const id of ITEMS) {
      expect(item(instance, id).getAttribute("aria-describedby")).toBe(describedBy);
    }
    expect(instructions(instance).textContent).toContain("Space");
    expect(tabbable(instance)).toHaveLength(1);
    expect(tabbable(instance)[0]?.getAttribute("data-id")).toBe("a");
  });

  it("moves the roving tab stop with the arrows and ignores the cross axis", () => {
    const { instance } = mount();
    key(item(instance, "a"), "ArrowDown");
    flush();
    expect(tabbable(instance)[0]?.getAttribute("data-id")).toBe("b");
    expect(document.activeElement).toBe(item(instance, "b"));
    key(item(instance, "b"), "ArrowUp");
    flush();
    expect(tabbable(instance)[0]?.getAttribute("data-id")).toBe("a");
    key(item(instance, "a"), "ArrowRight");
    flush();
    expect(tabbable(instance)[0]?.getAttribute("data-id")).toBe("a");
  });
});

describe("sortable engine pointer drag", () => {
  it("reorders past the activation distance and reports the order once", async () => {
    const calls: string[][] = [];
    let current: Instance | undefined;
    const { instance, frame } = mount({
      onSortChange: (ids) => {
        calls.push(ids);
        current?.update({ items: ids, frame });
      },
    });
    current = instance;
    stubLayout(instance);
    press(instance, "a");
    travel(instance, 1);

    expect(instance.element.getAttribute("data-state")).toBe("dragging");
    expect(item(instance, "a").getAttribute("data-dragging")).toBe("");
    expect(item(instance, "b").getAttribute("data-over")).toBe("");
    expect(instance.api.activeId).toBe("a");
    expect(instance.api.overId).toBe("b");
    expect(instance.api.order()).toEqual(["b", "a", "c"]);

    release();
    await afterDrop();
    expect(calls).toEqual([["b", "a", "c"]]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    expect(item(instance, "a").hasAttribute("data-dragging")).toBe(false);
    // The host adopted the order, so the DOM follows it.
    expect(itemsOf(instance)).toEqual(["b", "a", "c"]);
    expect(instance.api.order()).toEqual(["b", "a", "c"]);
    expect(tabbable(instance)).toHaveLength(1);
  });

  it("measures the adopted order before the next drag", async () => {
    const calls: string[][] = [];
    let current: Instance | undefined;
    // update() refills defaults, so the host passes the callback it still wants.
    const adopt = (ids: string[]): void => {
      calls.push(ids);
      current?.update({ items: ids, onSortChange: adopt });
    };
    const { instance } = mount({ onSortChange: adopt });
    current = instance;
    stubLayout(instance);
    press(instance, "a");
    travel(instance, 1);
    release();
    await afterDrop();
    expect(itemsOf(instance)).toEqual(["b", "a", "c"]);

    // The host reordered the DOM, which is a layout change no scroll reports: the next
    // drag has to collide against the rows as they are now, not as they were.
    stubLayout(instance);
    press(instance, "b");
    travel(instance, 1);
    expect(instance.api.overId).toBe("a");
    expect(instance.api.order()).toEqual(["a", "b", "c"]);
    release();
    await afterDrop();
    expect(calls).toEqual([
      ["b", "a", "c"],
      ["a", "b", "c"],
    ]);
    expect(itemsOf(instance)).toEqual(["a", "b", "c"]);
  });

  it("shows the prospective order by animating the displaced row through its stage", () => {
    const { instance, frame } = mount();
    stubLayout(instance);
    press(instance, "a");
    travel(instance, 1);

    // Direct manipulation: the pressed row is under the pointer, written in the same tick.
    // The delta is measured from the press (50), so the whole 120px of travel shows.
    expect(translateOf(item(instance, "a"))).toEqual({ x: 0, y: 120 });
    // The displaced row is not written yet, and the next frame starts its segment.
    expect(translateOf(item(instance, "b"))).toBeUndefined();

    frame.advance(32);
    const midway = translateOf(item(instance, "b"));
    expect(midway?.x).toBe(0);
    expect(midway?.y).toBeLessThan(0);
    expect(midway?.y).toBeGreaterThan(-ROW);

    frame.advance(400);
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -ROW });
  });

  it("keeps the rendered order when the drag is released outside the list", () => {
    const calls: string[][] = [];
    const { instance } = mount({ onSortChange: (ids) => calls.push(ids) });
    stubLayout(instance);
    item(instance, "a").dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 50 }));
    flush();
    document.dispatchEvent(pointerEvent("pointermove", { clientX: 20, clientY: 62, timeStamp: 1016 }));
    flush();
    document.dispatchEvent(pointerEvent("pointerup", { clientX: -120, clientY: -120 }));
    flush();

    expect(calls).toEqual([]);
    expect(itemsOf(instance)).toEqual(["a", "b", "c"]);
    expect(instance.api.order()).toEqual(["a", "b", "c"]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
  });

  it("does not reorder until the host adopts the order", () => {
    const { instance } = mount();
    stubLayout(instance);
    press(instance, "a");
    travel(instance, 1);
    release();
    // Controlled: the rendered order is still the one props gave.
    expect(itemsOf(instance)).toEqual(["a", "b", "c"]);
    expect(instance.api.order()).toEqual(["a", "b", "c"]);
  });

  it("keeps the dropped arrangement until the host renders the committed order", async () => {
    const reported: string[][] = [];
    const adopt = (ids: string[]): void => {
      reported.push(ids);
    };
    const { instance, frame } = mount({ onSortChange: adopt });
    stubLayout(instance);
    press(instance, "a");
    travel(instance, 1);
    // Let the displaced row's stage write its offset before the drop.
    frame.advance(400);
    release();
    await afterDrop();
    expect(reported).toEqual([["b", "a", "c"]]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    // The host has not rendered the order yet: clearing the offsets now would
    // paint the old layout for a frame — the collapse the drop used to flash.
    expect(translateOf(item(instance, "b"))).toBeDefined();
    instance.update({ items: ["b", "a", "c"], onSortChange: adopt });
    flush();
    // The reset lands in the same flush as the DOM reorder.
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: 0 });
    expect(translateOf(item(instance, "a"))).toEqual({ x: 0, y: 0 });
    expect(itemsOf(instance)).toEqual(["b", "a", "c"]);
  });

  it("returns the rows home when the host never adopts the committed order", async () => {
    const { instance, frame } = mount({ onSortChange: () => {} });
    stubLayout(instance);
    press(instance, "a");
    travel(instance, 1);
    frame.advance(400);
    release();
    await afterDrop();
    // Held while the host's answer is still possible.
    expect(translateOf(item(instance, "b"))).toBeDefined();
    // Past the patience budget the rows go back to the slots the host renders.
    frame.advance(1000);
    flush();
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: 0 });
    expect(translateOf(item(instance, "a"))).toEqual({ x: 0, y: 0 });
  });

  it("drags along the horizontal axis with the plan on x", async () => {
    const calls: string[][] = [];
    const { instance, frame } = mount({
      orientation: "horizontal",
      onSortChange: (ids) => calls.push(ids),
    });
    stubLayout(instance, "horizontal");
    press(instance, "a", "horizontal");
    travel(instance, 1, "horizontal");
    expect(instance.api.overId).toBe("b");
    expect(instance.api.order()).toEqual(["b", "a", "c"]);
    frame.advance(400);
    expect(translateOf(item(instance, "b"))).toEqual({ x: -ROW, y: 0 });
    // The release is a move too: letting go where the drag ended keeps the order.
    document.dispatchEvent(pointerEvent("pointerup", { clientX: 170, clientY: 20 }));
    flush();
    await afterDrop();
    expect(calls).toEqual([["b", "a", "c"]]);
  });

  it("refuses to drag while disabled", () => {
    const calls: string[][] = [];
    const { instance } = mount({ disabled: true, onSortChange: (ids) => calls.push(ids) });
    stubLayout(instance);
    expect(instance.element.getAttribute("data-disabled")).toBe("");
    expect(tabbable(instance)).toHaveLength(0);
    press(instance, "a");
    travel(instance, 2);
    release();
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    expect(calls).toEqual([]);
    expect(itemsOf(instance)).toEqual(["a", "b", "c"]);
  });

  it("drags from the handle only when a handle is asked for", async () => {
    const calls: string[][] = [];
    const { instance } = mount({ handle: true, onSortChange: (ids) => calls.push(ids) });
    stubLayout(instance);

    // The row body is not a drag surface when a handle exists.
    item(instance, "a").dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 50 }));
    flush();
    travel(instance, 1);
    release();
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    expect(calls).toEqual([]);

    handleOf(instance, "a").dispatchEvent(pointerEvent("pointerdown", { clientX: 20, clientY: 50 }));
    flush();
    travel(instance, 1);
    expect(instance.api.overId).toBe("b");
    release();
    await afterDrop();
    expect(calls).toEqual([["b", "a", "c"]]);
  });

  it("writes the gap instantly when gaps are not animated", () => {
    const { instance } = mount({ animateGaps: false });
    stubLayout(instance);
    press(instance, "a");
    travel(instance, 1);
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -ROW });
    expect(translateOf(item(instance, "a"))).toEqual({ x: 0, y: 120 });
  });
});

describe("sortable engine keyboard drag", () => {
  it("lifts, moves a row by one slot, announces it and drops with the new order", () => {
    const messages: string[] = [];
    const calls: string[][] = [];
    let current: Instance | undefined;
    const { instance, frame } = mount({
      reducedMotion: true,
      announce: (message) => messages.push(message),
      onSortChange: (ids) => {
        calls.push(ids);
        current?.update({ items: ids, frame });
      },
    });
    current = instance;
    stubLayout(instance);

    key(item(instance, "a"), " ");
    flush();
    expect(instance.element.getAttribute("data-state")).toBe("dragging");
    expect(item(instance, "a").getAttribute("data-dragging")).toBe("");

    key(item(instance, "a"), "ArrowDown");
    flush();
    frame.advance(16);
    expect(instance.api.overId).toBe("b");
    expect(instance.api.order()).toEqual(["b", "a", "c"]);
    expect(messages.some((message) => message.includes("moved to position 2 of 3"))).toBe(true);
    // A keyboard move has no pointer to follow, so every row is drawn in its target slot.
    expect(translateOf(item(instance, "a"))).toEqual({ x: 0, y: ROW });
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -ROW });

    key(item(instance, "a"), " ");
    flush();
    expect(calls).toEqual([["b", "a", "c"]]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    expect(itemsOf(instance)).toEqual(["b", "a", "c"]);
    expect(document.activeElement).toBe(item(instance, "a"));
  });

  it("cancels a keyboard drag with Escape without reordering", () => {
    const calls: string[][] = [];
    const { instance } = mount({ reducedMotion: true, onSortChange: (ids) => calls.push(ids) });
    stubLayout(instance);
    key(item(instance, "a"), " ");
    flush();
    key(item(instance, "a"), "ArrowDown");
    flush();
    key(item(instance, "a"), "Escape");
    flush();
    expect(calls).toEqual([]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    expect(instance.api.order()).toEqual(["a", "b", "c"]);
    // Cancelling is immediate: every row is back in its rendered slot, no frame needed.
    expect(translateOf(item(instance, "a"))).toEqual({ x: 0, y: 0 });
  });

  it("refuses to lift while disabled", () => {
    const calls: string[][] = [];
    const { instance } = mount({ disabled: true, onSortChange: (ids) => calls.push(ids) });
    stubLayout(instance);
    key(item(instance, "a"), " ");
    key(item(instance, "a"), "ArrowDown");
    flush();
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    expect(calls).toEqual([]);
  });
});
