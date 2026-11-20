import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import type { Scheduler } from "@ui-kit/motion";
import { createManualScheduler } from "@ui-kit/motion";
import type { SortableItem } from "../src/components/sortable";
import { sortable } from "../src/components/sortable";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof sortable>;

const ITEMS: readonly SortableItem[] = [
  { id: "a", label: "Alpha" },
  { id: "b", label: "Beta" },
  { id: "c", label: "Gamma" },
];

/** Effects run on a microtask; a test wants the DOM after the write, so it flushes. */
const settle = () => flush();

let restoreMatchMedia: (() => void) | undefined;

/**
 * The component asks the platform whether the user asked for reduced motion, so
 * that is the seam a test controls. The default is reduced: closing a gap is
 * then synchronous, which keeps the drag assertions free of frame timing.
 */
function setReducedMotion(reduced: boolean): void {
  const original = globalThis.matchMedia;
  globalThis.matchMedia = ((query: string) => ({
    matches: reduced && query.includes("prefers-reduced-motion"),
  })) as unknown as typeof globalThis.matchMedia;
  restoreMatchMedia = () => {
    globalThis.matchMedia = original;
  };
}

beforeEach(() => {
  setReducedMotion(true);
});

afterEach(() => {
  restoreMatchMedia?.();
  restoreMatchMedia = undefined;
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof sortable>[0] = {}): Instance {
  const instance = sortable({ items: ITEMS, ...options });
  document.body.append(instance.element);
  return instance;
}

/**
 * jsdom lays nothing out, so a test declares the geometry: rows of 40px. Every
 * collision decision in the component reads these rects.
 */
function stubLayout(
  instance: Instance,
  orientation: "vertical" | "horizontal" = "vertical",
  size = 40,
): void {
  const items = instance.props().items;
  items.forEach((item, index) => {
    const element = instance.element.querySelector<HTMLElement>(`[data-id="${item.id}"]`);
    if (element === null) return;
    const tall = orientation === "vertical";
    const x = tall ? 0 : index * size;
    const y = tall ? index * size : 0;
    const width = tall ? 100 : size;
    const height = tall ? size : 100;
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
  });
}

function item(instance: Instance, id: string): HTMLElement {
  const element = instance.element.querySelector<HTMLElement>(`[data-id="${id}"]`);
  if (element === null) throw new Error(`the list has no item "${id}"`);
  return element;
}

function pointer(
  target: Element,
  type: string,
  at: { clientX: number; clientY: number; button?: number },
  pointerId = 1,
): void {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, ...at }),
  );
}

function key(target: Element, name: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }),
  );
}

function tabbable(instance: Instance): Element[] {
  return [...instance.element.querySelectorAll('[tabindex="0"]')];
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

function translateOf(element: Element): { x: number; y: number } | undefined {
  const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(
    (element as HTMLElement).style.transform,
  );
  if (match === null) return undefined;
  return { x: Number(match[1]), y: Number(match[2]) };
}

function reorder(ids: readonly string[]): SortableItem[] {
  return ids.map((id) => ITEMS.find((entry) => entry.id === id) ?? { id, label: id });
}

/** Presses `fromId`, drags it past `toId` and stops before releasing. */
function dragPast(instance: Instance, fromId: string, toId: string): HTMLElement {
  const element = item(instance, fromId);
  const toIndex = instance.props().items.findIndex((entry) => entry.id === toId);
  pointer(element, "pointerdown", { clientX: 20, clientY: 20 });
  settle();
  // Ten pixels of travel crosses the activation distance, so the press is a drag.
  pointer(element, "pointermove", { clientX: 20, clientY: 30 });
  settle();
  // The pointer moves to the middle of the target row, so the active rect's
  // centre lands on the target's centre.
  pointer(element, "pointermove", { clientX: 20, clientY: 30 + toIndex * 40 });
  settle();
  return element;
}

describe("sortable rendering", () => {
  it("renders a labelled list with one row per item", () => {
    const instance = mount({ label: "Sections" });
    const root = instance.element;
    expect(root.getAttribute("role")).toBe("list");
    expect(root.getAttribute("aria-label")).toBe("Sections");
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(root.hasAttribute("data-disabled")).toBe(false);
    // The instructions element is the list's first child; the rest are rows.
    expect(root.children).toHaveLength(4);
    expect(root.firstElementChild).toBe(instructions(instance));
    expect(instance.api.order()).toEqual(["a", "b", "c"]);
    expect(itemsOf(instance)).toEqual(["a", "b", "c"]);
    const first = item(instance, "a");
    expect(first.getAttribute("role")).toBe("listitem");
    expect(first.textContent).toBe("Alpha");
    expect(first.hasAttribute("data-dragging")).toBe(false);
    expect(first.hasAttribute("data-over")).toBe(false);
  });

  it("leaves the list unnamed when no label is given", () => {
    const instance = mount();
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
  });

  it("publishes the keyboard instructions and describes the list and its rows with them", () => {
    const instance = mount();
    const element = instructions(instance);
    expect(element.textContent).toContain("Space");
    expect(element.textContent).toContain("Escape");
    const id = element.getAttribute("id");
    expect(id).toBeTruthy();
    // APG: both the container and each row reference the instructions, because
    // focus can land on either.
    expect(instance.element.getAttribute("aria-describedby")).toBe(id);
    for (const entry of instance.props().items) {
      expect(item(instance, entry.id).getAttribute("aria-describedby")).toBe(id);
    }
    expect(element.style.display).not.toBe("none");
    expect(element.getAttribute("style")).toContain("position: absolute");
  });

  it("lets the host word the instructions", () => {
    const instance = mount({ keyboardInstructions: "Space lifts a section." });
    expect(instructions(instance).textContent).toBe("Space lifts a section.");
  });

  it("gives exactly one item the roving tab stop", () => {
    const instance = mount();
    expect(tabbable(instance)).toHaveLength(1);
    expect(tabbable(instance)[0]?.getAttribute("data-id")).toBe("a");
    expect(item(instance, "b").getAttribute("tabindex")).toBe("-1");
  });

  it("moves the roving tab stop with the arrows", () => {
    const instance = mount();
    key(item(instance, "a"), "ArrowDown");
    settle();
    expect(tabbable(instance)).toHaveLength(1);
    expect(tabbable(instance)[0]?.getAttribute("data-id")).toBe("b");
    expect(document.activeElement).toBe(item(instance, "b"));
    key(item(instance, "b"), "ArrowUp");
    settle();
    expect(tabbable(instance)[0]?.getAttribute("data-id")).toBe("a");
  });

  it("keeps the arrows on the list's axis", () => {
    const instance = mount({ orientation: "horizontal" });
    key(item(instance, "a"), "ArrowDown");
    settle();
    expect(tabbable(instance)[0]?.getAttribute("data-id")).toBe("a");
    key(item(instance, "a"), "ArrowRight");
    settle();
    expect(tabbable(instance)[0]?.getAttribute("data-id")).toBe("b");
  });

  it("renders no tab stop and survives an empty list", () => {
    const instance = mount({ items: [] });
    expect(tabbable(instance)).toHaveLength(0);
    expect(instance.api.order()).toEqual([]);
    key(instance.element, " ");
    pointer(instance.element, "pointerdown", { clientX: 0, clientY: 0 });
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("idle");
  });

  it("follows a new items prop", () => {
    const instance = mount();
    instance.update({ items: reorder(["c", "b", "a"]) });
    settle();
    expect(itemsOf(instance)).toEqual(["c", "b", "a"]);
    expect(tabbable(instance)).toHaveLength(1);
  });
});

describe("sortable pointer drag", () => {
  it("reorders on drop and calls onReorder once", () => {
    const calls: string[][] = [];
    const instance = mount({ onReorder: (ids) => calls.push(ids) });
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");

    expect(element.getAttribute("data-dragging")).toBe("");
    expect(item(instance, "b").getAttribute("data-over")).toBe("");
    expect(instance.api.overId).toBe("b");
    expect(instance.api.order()).toEqual(["b", "a", "c"]);

    pointer(element, "pointerup", { clientX: 20, clientY: 70 });
    settle();
    expect(calls).toEqual([["b", "a", "c"]]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    expect(element.hasAttribute("data-dragging")).toBe(false);
  });

  it("does not drop on an auxiliary button's or another pointer's release", () => {
    const calls: string[][] = [];
    const instance = mount({ onReorder: (ids) => calls.push(ids) });
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");
    // A right/middle/side-button release fires pointerup on the same pointer
    // while the drag button is still held; a second finger's lift carries its
    // own pointerId. Neither is the drop the user did not make.
    pointer(element, "pointerup", { clientX: 20, clientY: 70, button: 2 });
    pointer(element, "pointerup", { clientX: 20, clientY: 70 }, 2);
    pointer(element, "pointercancel", { clientX: 20, clientY: 70 }, 2);
    settle();
    expect(calls).toEqual([]);
    expect(instance.element.getAttribute("data-state")).toBe("dragging");
    expect(instance.api.order()).toEqual(["b", "a", "c"]);

    pointer(element, "pointerup", { clientX: 20, clientY: 70 });
    settle();
    expect(calls).toEqual([["b", "a", "c"]]);
  });

  it("does not reorder until the host adopts the order", () => {
    const instance = mount();
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");
    pointer(element, "pointerup", { clientX: 20, clientY: 70 });
    settle();
    // Controlled: the rendered order is still the one props gave.
    expect(itemsOf(instance)).toEqual(["a", "b", "c"]);
    expect(instance.api.order()).toEqual(["a", "b", "c"]);
    expect(item(instance, "a").style.transform).toBe("");
  });

  it("reorders the DOM when the host adopts the new order", () => {
    let instance: Instance | undefined;
    instance = mount({
      onReorder: (ids) => instance?.update({ items: reorder(ids) }),
    });
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");
    pointer(element, "pointerup", { clientX: 20, clientY: 70 });
    settle();
    expect(itemsOf(instance)).toEqual(["b", "a", "c"]);
    expect(instance.api.order()).toEqual(["b", "a", "c"]);
    expect(tabbable(instance)).toHaveLength(1);
  });

  it("keeps the dropped arrangement until the host renders the committed order", () => {
    const clock = countedClock();
    const reported: string[][] = [];
    const instance = mount({
      scheduler: clock.scheduler,
      onReorder: (ids) => reported.push(ids),
    });
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");
    pointer(element, "pointerup", { clientX: 20, clientY: 70 });
    settle();
    expect(reported).toEqual([["b", "a", "c"]]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    // The host has not rendered the order yet: clearing the offsets now would
    // paint the old layout for a frame — the collapse the drop used to flash.
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -40 });
    instance.update({ items: reorder(["b", "a", "c"]) });
    settle();
    // The reset lands in the same flush as the DOM reorder, so no frame ever
    // shows the old order without its offsets.
    expect(translateOf(item(instance, "b"))).toBeUndefined();
    expect(translateOf(item(instance, "a"))).toBeUndefined();
  });

  it("returns the rows home when the host never adopts the committed order", () => {
    const clock = countedClock();
    const instance = mount({
      scheduler: clock.scheduler,
      onReorder: () => {},
    });
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");
    pointer(element, "pointerup", { clientX: 20, clientY: 70 });
    settle();
    // Held while the host's answer is still possible.
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -40 });
    // Past the patience budget the rows go back to the slots the host renders.
    clock.advance(1000);
    settle();
    expect(translateOf(item(instance, "b"))).toBeUndefined();
    expect(translateOf(item(instance, "a"))).toBeUndefined();
  });

  it("keeps the arrangement when the commit lands from the landing glide", () => {
    const clock = countedClock();
    const reported: string[][] = [];
    const instance = mount({
      scheduler: clock.scheduler,
      reducedMotion: false,
      gapDurationMs: 180,
      onReorder: (ids) => reported.push(ids),
    });
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");
    pointer(element, "pointerup", { clientX: 20, clientY: 70 });
    // The glide is still in flight; its completion is what commits the order.
    clock.advance(200);
    settle();
    expect(reported).toEqual([["b", "a", "c"]]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    // The commit's own state flush must not clear the offsets: the host has
    // not rendered the order, and clearing now would paint the old layout for
    // the whole render the host still owes. This is the path a real pointer
    // drop takes — reduced motion commits synchronously and never showed it.
    expect(translateOf(item(instance, "b"))).toBeDefined();
    expect(translateOf(item(instance, "a"))).toBeDefined();
    instance.update({ items: reorder(["b", "a", "c"]) });
    settle();
    expect(translateOf(item(instance, "b"))).toBeUndefined();
    expect(translateOf(item(instance, "a"))).toBeUndefined();
  });

  it("shows the prospective order by moving each row to its slot", () => {
    const instance = mount();
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");
    // The dragged row follows the pointer — delta is measured from the press,
    // so the 10px the activating sample crossed belongs to the drag; its
    // neighbours close the gap.
    expect(translateOf(element)).toEqual({ x: 0, y: 50 });
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -40 });
    expect(translateOf(item(instance, "c"))).toBeUndefined();
  });

  it("keeps the dragged row under the pointer while it moves", () => {
    const instance = mount();
    stubLayout(instance);
    const element = item(instance, "a");
    pointer(element, "pointerdown", { clientX: 20, clientY: 20 });
    settle();
    pointer(element, "pointermove", { clientX: 20, clientY: 30 });
    settle();
    pointer(element, "pointermove", { clientX: 30, clientY: 50 });
    settle();
    expect(translateOf(element)).toEqual({ x: 10, y: 30 });
  });

  it("a two-pixel move does not start a drag", () => {
    const calls: string[][] = [];
    const instance = mount({ onReorder: (ids) => calls.push(ids) });
    stubLayout(instance);
    const element = item(instance, "a");
    pointer(element, "pointerdown", { clientX: 20, clientY: 20 });
    settle();
    pointer(element, "pointermove", { clientX: 20, clientY: 22 });
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("pending");
    expect(element.hasAttribute("data-dragging")).toBe(false);
    pointer(element, "pointerup", { clientX: 20, clientY: 22 });
    settle();
    expect(calls).toEqual([]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
  });

  it("a press that never moves changes nothing", () => {
    const calls: string[][] = [];
    const instance = mount({ onReorder: (ids) => calls.push(ids) });
    stubLayout(instance);
    pointer(item(instance, "a"), "pointerdown", { clientX: 20, clientY: 20 });
    settle();
    pointer(item(instance, "a"), "pointerup", { clientX: 20, clientY: 20 });
    settle();
    expect(calls).toEqual([]);
    expect(itemsOf(instance)).toEqual(["a", "b", "c"]);
    expect(instance.api.order()).toEqual(["a", "b", "c"]);
  });

  it("cancels on Escape without reordering", () => {
    const calls: string[][] = [];
    const instance = mount({ onReorder: (ids) => calls.push(ids) });
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");
    key(element, "Escape");
    settle();
    expect(calls).toEqual([]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    expect(instance.api.order()).toEqual(["a", "b", "c"]);
    expect(itemsOf(instance)).toEqual(["a", "b", "c"]);
    expect(element.style.transform).toBe("");
    expect(item(instance, "b").style.transform).toBe("");
  });

  it("cancels a pointercancel without reordering", () => {
    const calls: string[][] = [];
    const instance = mount({ onReorder: (ids) => calls.push(ids) });
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");
    pointer(element, "pointercancel", { clientX: 20, clientY: 70 });
    settle();
    expect(calls).toEqual([]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
  });

  it("cancels from the api", () => {
    const calls: string[][] = [];
    const instance = mount({ onReorder: (ids) => calls.push(ids) });
    stubLayout(instance);
    dragPast(instance, "a", "b");
    instance.api.cancel();
    settle();
    expect(calls).toEqual([]);
    expect(instance.api.activeId).toBeUndefined();
  });

  it("refuses to drag while disabled", () => {
    const calls: string[][] = [];
    const instance = mount({ onReorder: (ids) => calls.push(ids), disabled: true });
    stubLayout(instance);
    const element = item(instance, "a");
    expect(instance.element.getAttribute("data-disabled")).toBe("");
    expect(tabbable(instance)).toHaveLength(0);
    pointer(element, "pointerdown", { clientX: 20, clientY: 20 });
    pointer(element, "pointermove", { clientX: 20, clientY: 30 });
    pointer(element, "pointermove", { clientX: 20, clientY: 70 });
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    pointer(element, "pointerup", { clientX: 20, clientY: 70 });
    settle();
    expect(calls).toEqual([]);
  });

  it("drags along the horizontal axis", () => {
    const calls: string[][] = [];
    const instance = mount({ orientation: "horizontal", onReorder: (ids) => calls.push(ids) });
    stubLayout(instance, "horizontal");
    const element = item(instance, "a");
    pointer(element, "pointerdown", { clientX: 20, clientY: 50 });
    settle();
    pointer(element, "pointermove", { clientX: 30, clientY: 50 });
    settle();
    pointer(element, "pointermove", { clientX: 70, clientY: 50 });
    settle();
    expect(instance.api.overId).toBe("b");
    expect(translateOf(item(instance, "b"))).toEqual({ x: -40, y: 0 });
    pointer(element, "pointerup", { clientX: 70, clientY: 50 });
    settle();
    expect(calls).toEqual([["b", "a", "c"]]);
  });

  it("hands onReorder a fresh array the caller may keep", () => {
    let received: string[] = [];
    const instance = mount({ onReorder: (ids) => (received = ids) });
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");
    pointer(element, "pointerup", { clientX: 20, clientY: 70 });
    settle();
    received.push("mutated");
    expect(instance.api.order()).toEqual(["a", "b", "c"]);
  });
});

describe("sortable keyboard drag", () => {
  it("lifts with Space, moves with an arrow and drops with Space", () => {
    const calls: string[][] = [];
    const instance = mount({ onReorder: (ids) => calls.push(ids) });
    stubLayout(instance);
    key(item(instance, "a"), " ");
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("dragging");
    expect(item(instance, "a").getAttribute("data-dragging")).toBe("");

    key(item(instance, "a"), "ArrowDown");
    settle();
    expect(instance.api.overId).toBe("b");
    expect(instance.api.order()).toEqual(["b", "a", "c"]);

    key(item(instance, "a"), " ");
    settle();
    expect(calls).toEqual([["b", "a", "c"]]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
  });

  it("moves a lifted row by one measured slot per arrow press", () => {
    const instance = mount();
    // 60px rows: a fixed 20px step would only travel a third of the way, so
    // the assertion below pins the step to the measured slot.
    stubLayout(instance, "vertical", 60);
    key(item(instance, "a"), " ");
    settle();
    key(item(instance, "a"), "ArrowDown");
    settle();
    expect(instance.api.overId).toBe("b");
    expect(instance.api.order()).toEqual(["b", "a", "c"]);
    expect(translateOf(item(instance, "a"))).toEqual({ x: 0, y: 60 });
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -60 });
  });

  it("moves the lifted row to its slot", () => {
    const instance = mount();
    stubLayout(instance);
    key(item(instance, "a"), "Enter");
    settle();
    key(item(instance, "a"), "ArrowDown");
    settle();
    // A keyboard drag has no pointer to follow, so every row, including the
    // lifted one, is drawn in the slot the order gives it.
    expect(translateOf(item(instance, "a"))).toEqual({ x: 0, y: 40 });
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -40 });
  });

  it("drops with Enter", () => {
    const calls: string[][] = [];
    const instance = mount({ onReorder: (ids) => calls.push(ids) });
    stubLayout(instance);
    key(item(instance, "a"), " ");
    settle();
    key(item(instance, "a"), "ArrowDown");
    settle();
    key(item(instance, "a"), "Enter");
    settle();
    expect(calls).toEqual([["b", "a", "c"]]);
  });

  it("cancels with Escape and calls nothing", () => {
    const calls: string[][] = [];
    const instance = mount({ onReorder: (ids) => calls.push(ids) });
    stubLayout(instance);
    key(item(instance, "a"), " ");
    settle();
    key(item(instance, "a"), "ArrowDown");
    settle();
    key(item(instance, "a"), "Escape");
    settle();
    expect(calls).toEqual([]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    expect(instance.api.order()).toEqual(["a", "b", "c"]);
    expect(item(instance, "a").style.transform).toBe("");
  });

  it("refuses to lift while disabled", () => {
    const calls: string[][] = [];
    const instance = mount({ onReorder: (ids) => calls.push(ids), disabled: true });
    stubLayout(instance);
    key(item(instance, "a"), " ");
    key(item(instance, "a"), "ArrowDown");
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    expect(calls).toEqual([]);
  });
});

describe("sortable motion", () => {
  it("applies the gap immediately when motion is reduced", () => {
    const instance = mount();
    stubLayout(instance);
    dragPast(instance, "a", "b");
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -40 });
  });

  it("eases the gap instead of snapping when motion is allowed", async () => {
    setReducedMotion(false);
    const instance = mount();
    stubLayout(instance);
    dragPast(instance, "a", "b");
    // The animation owns the value now: it starts from the slot the row is in.
    expect(translateOf(item(instance, "b"))).toBeUndefined();

    await waitFor(() => translateOf(item(instance, "b"))?.y === -40);
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -40 });
    instance.dispose();
  });
});

/**
 * A manual clock that also counts frame requests. The count is how a test proves
 * "this wrote its final value without asking for a frame", which is the whole
 * reduced-motion and animateGaps:false contract.
 */
function countedClock(): {
  readonly scheduler: Scheduler;
  readonly advance: (ms: number) => void;
  readonly frames: () => number;
} {
  const manual = createManualScheduler();
  let frames = 0;
  const scheduler: Scheduler = {
    now: () => manual.now(),
    request(callback) {
      frames += 1;
      return manual.request(callback);
    },
    cancel: (handle) => manual.cancel(handle),
  };
  return { scheduler, advance: (ms) => manual.advance(ms), frames: () => frames };
}

describe("sortable gap animation", () => {
  it("animates a displaced row to its slot over gapDurationMs", () => {
    const clock = countedClock();
    const instance = mount({
      scheduler: clock.scheduler,
      reducedMotion: false,
      gapDurationMs: 180,
    });
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");

    // The motion is scheduled, not written: the row is still where the host drew it.
    expect(translateOf(item(instance, "b"))).toBeUndefined();
    expect(clock.frames()).toBeGreaterThan(0);

    clock.advance(90);
    const midway = translateOf(item(instance, "b"));
    expect(midway?.x).toBe(0);
    expect(midway?.y).toBeLessThan(0);
    expect(midway?.y).toBeGreaterThan(-40);

    clock.advance(90);
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -40 });
    // Dropping returns every row to its rendered slot — after the dragged
    // row's landing glide commits the order.
    pointer(element, "pointerup", { clientX: 20, clientY: 70 });
    clock.advance(200);
    settle();
    expect(item(instance, "b").style.transform).toBe("");
  });

  it("restarts a running gap from the visible offset instead of jumping", () => {
    const clock = countedClock();
    const instance = mount({
      scheduler: clock.scheduler,
      reducedMotion: false,
      gapDurationMs: 180,
    });
    stubLayout(instance);
    dragPast(instance, "a", "b");
    // Beta is on its way to -40; interrupt it while it is visibly mid-gap.
    clock.advance(80);
    const midway = translateOf(item(instance, "b"));
    expect(midway?.y).toBeLessThan(0);
    expect(midway?.y).toBeGreaterThan(-40);

    // Alpha moves on over Gamma: the order changes again while Beta is moving.
    pointer(item(instance, "a"), "pointermove", { clientX: 20, clientY: 110 });
    settle();
    // Superseding must start from the frame Beta is showing, not snap to its
    // previous target (-40) and not restart from its origin.
    expect(translateOf(item(instance, "b"))?.y).toBeCloseTo(midway?.y ?? 0, 5);
    clock.advance(180);
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -40 });
  });

  it("starts a reversed gap from the visible offset, not the old target", () => {
    const clock = countedClock();
    const instance = mount({
      scheduler: clock.scheduler,
      reducedMotion: false,
      gapDurationMs: 180,
    });
    stubLayout(instance);
    const active = item(instance, "b");
    pointer(active, "pointerdown", { clientX: 20, clientY: 60 });
    settle();
    pointer(active, "pointermove", { clientX: 20, clientY: 50 });
    settle();
    // Delta -50: Beta is over Alpha, so Alpha opens the gap at +40.
    pointer(active, "pointermove", { clientX: 20, clientY: 10 });
    settle();
    expect(instance.api.order()).toEqual(["b", "a", "c"]);
    clock.advance(80);
    const midway = translateOf(item(instance, "a"));
    expect(midway?.y).toBeGreaterThan(0);
    expect(midway?.y).toBeLessThan(40);

    // Delta +80: Beta is over Gamma, so Alpha's slot is home again and its
    // target flips to 0 mid-flight. It must continue from where it is. The
    // pointer has to carry Beta's centre past Gamma's middle — 90 lands short.
    pointer(active, "pointermove", { clientX: 20, clientY: 120 });
    settle();
    expect(instance.api.order()).toEqual(["a", "c", "b"]);
    expect(translateOf(item(instance, "a"))?.y).toBeCloseTo(midway?.y ?? 0, 5);
    clock.advance(180);
    expect(item(instance, "a").style.transform).toBe("");
  });

  it("stops a gap superseded before its first frame instead of letting it run", () => {
    const clock = countedClock();
    const instance = mount({
      scheduler: clock.scheduler,
      reducedMotion: false,
      gapDurationMs: 180,
    });
    stubLayout(instance);
    const active = item(instance, "b");
    pointer(active, "pointerdown", { clientX: 20, clientY: 60 });
    settle();
    pointer(active, "pointermove", { clientX: 20, clientY: 50 });
    settle();
    // Alpha is asked to move down a slot, but no frame has run yet, so its
    // visible offset is still the origin.
    pointer(active, "pointermove", { clientX: 20, clientY: 10 });
    settle();
    expect(item(instance, "a").style.transform).toBe("");
    // Alpha's slot is home again before its first frame. Superseding must stop
    // the motion that was heading to +40; leaving it running would move a row
    // the order says has not moved.
    pointer(active, "pointermove", { clientX: 20, clientY: 120 });
    settle();
    expect(instance.api.order()).toEqual(["a", "c", "b"]);
    clock.advance(180);
    expect(item(instance, "a").style.transform).toBe("");
  });

  it("writes the final offset immediately under reduced motion, scheduling no frames", () => {
    const clock = countedClock();
    const instance = mount({ scheduler: clock.scheduler, reducedMotion: true });
    stubLayout(instance);
    dragPast(instance, "a", "b");
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -40 });
    expect(clock.frames()).toBe(0);
  });

  it("animateGaps: false keeps the instant behaviour and schedules nothing", () => {
    const clock = countedClock();
    const calls: string[][] = [];
    const instance = mount({
      scheduler: clock.scheduler,
      reducedMotion: false,
      animateGaps: false,
      onReorder: (ids) => calls.push(ids),
    });
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -40 });
    expect(clock.frames()).toBe(0);
    pointer(element, "pointerup", { clientX: 20, clientY: 70 });
    settle();
    expect(calls).toEqual([["b", "a", "c"]]);
  });

  it("gapDurationMs decides when the gap finishes", () => {
    const clock = countedClock();
    const instance = mount({
      scheduler: clock.scheduler,
      reducedMotion: false,
      gapDurationMs: 100,
    });
    stubLayout(instance);
    dragPast(instance, "a", "b");
    clock.advance(99);
    const almost = translateOf(item(instance, "b"));
    expect(almost?.y).toBeGreaterThan(-40);
    expect(almost?.y).toBeLessThan(0);
    // The final frame lands exactly on the target, never a hair short of it.
    clock.advance(1);
    expect(translateOf(item(instance, "b"))).toEqual({ x: 0, y: -40 });
  });

  it("still reports the dropped order while gaps are animating", () => {
    const clock = countedClock();
    const calls: string[][] = [];
    const instance = mount({
      scheduler: clock.scheduler,
      reducedMotion: false,
      onReorder: (ids) => calls.push(ids),
    });
    stubLayout(instance);
    const element = dragPast(instance, "a", "b");
    clock.advance(90);
    pointer(element, "pointerup", { clientX: 20, clientY: 70 });
    // The commit waits for the landing glide; the manual clock has to carry it.
    clock.advance(200);
    settle();
    expect(calls).toEqual([["b", "a", "c"]]);
    // The host recorded the order but never rendered it, so the rows hold the
    // prospective arrangement until the patience budget ends the wait.
    expect(item(instance, "b").style.transform).not.toBe("");
    clock.advance(1000);
    settle();
    for (const id of ["a", "b", "c"]) {
      expect(item(instance, id).style.transform).toBe("");
    }
  });
});

async function waitFor(check: () => boolean, timeoutMs = 5000): Promise<void> {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error("the animation never reached its target");
    }
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
}
describe("sortable ids", () => {
  it("derives the instructions id from the id prop on two instances", () => {
    const a = mount({ id: "sections" });
    const b = mount({ id: "sections" });
    for (const instance of [a, b]) {
      const id = instructions(instance).getAttribute("id");
      expect(id).toBe("sections-instructions");
      // APG: the list and every row describe themselves with that element.
      expect(instance.element.getAttribute("aria-describedby")).toBe(id);
      for (const entry of instance.props().items) {
        expect(item(instance, entry.id).getAttribute("aria-describedby")).toBe(id);
      }
    }
  });

  it("gives each instance its own instructions id when none is passed", () => {
    const a = mount();
    const b = mount();
    const first = instructions(a).getAttribute("id");
    const second = instructions(b).getAttribute("id");
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(first).not.toBe(second);
    expect(a.element.getAttribute("aria-describedby")).toBe(first);
    expect(b.element.getAttribute("aria-describedby")).toBe(second);
  });
});
