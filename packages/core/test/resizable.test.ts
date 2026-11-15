// The resizable group's contract is a percentage list that always sums to 100,
// so every test asserts the sizes through the api and a DOM fact together:
// aria-valuenow on the separator, the flex basis of a panel, or the report the
// host received. Pointer geometry is stubbed because jsdom lays nothing out.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { resizable } from "../src/components/resizable";
import type { ResizablePanel } from "../src/components/resizable";
import { flush } from "../src/signal";

type Instance = ReturnType<typeof resizable>;
type Options = NonNullable<Parameters<typeof resizable>[0]>;

const instances: Instance[] = [];

const EVEN: readonly ResizablePanel[] = [
  { id: "a", defaultSize: 50 },
  { id: "b", defaultSize: 50 },
];

function mount(options: Options = {}): Instance {
  const instance = resizable({ panels: EVEN, ...options });
  document.body.append(instance.element);
  instances.push(instance);
  return instance;
}

function panelsOf(instance: Instance): HTMLElement[] {
  return [...instance.element.querySelectorAll<HTMLElement>("[data-panel]")];
}

function panel(instance: Instance, index: number): HTMLElement {
  const element = panelsOf(instance)[index];
  if (element === undefined) throw new Error("the group has no panel " + index);
  return element;
}

function separatorsOf(instance: Instance): HTMLElement[] {
  return [...instance.element.querySelectorAll<HTMLElement>("[data-separator]")];
}

function separator(instance: Instance, index: number): HTMLElement {
  const element = separatorsOf(instance)[index];
  if (element === undefined) throw new Error("the group has no separator " + index);
  return element;
}

/** jsdom has no layout: the group declares the length a pointer is measured over. */
function layout(instance: Instance, extent: number): void {
  const horizontal = instance.element.getAttribute("data-direction") === "horizontal";
  Object.defineProperty(instance.element, horizontal ? "clientWidth" : "clientHeight", {
    value: extent,
    configurable: true,
    writable: true,
  });
}

function pointer(target: Element, type: string, at: { clientX: number; clientY: number }): void {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, ...at }),
  );
}

function key(target: Element, name: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
}

function press(instance: Instance, index: number, name: string, init: KeyboardEventInit = {}): void {
  key(separator(instance, index), name, init);
  flush();
}

const sum = (sizes: readonly number[]): number =>
  sizes.reduce((total, value) => total + value, 0);

function drag(instance: Instance, index: number, from: number, to: number): void {
  const target = separator(instance, index);
  const horizontal = instance.element.getAttribute("data-direction") === "horizontal";
  const at = (value: number) => ({ clientX: horizontal ? value : 0, clientY: horizontal ? 0 : value });
  pointer(target, "pointerdown", at(from));
  flush();
  pointer(target, "pointermove", at(to));
  flush();
}

afterEach(() => {
  for (const instance of instances.splice(0)) {
    instance.dispose();
  }
  document.body.innerHTML = "";
});

describe("resizable rendering", () => {
  it("renders one panel per entry with one separator between them", () => {
    const instance = mount({ label: "Inspector" });
    const root = instance.element;
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-label")).toBe("Inspector");
    expect(root.getAttribute("data-direction")).toBe("horizontal");
    expect(root.getAttribute("data-state")).toBe("idle");
    expect(panelsOf(instance)).toHaveLength(2);
    expect(separatorsOf(instance)).toHaveLength(1);
    expect(instance.api.sizes()).toEqual([50, 50]);

    expect(panel(instance, 0).getAttribute("data-id")).toBe("a");
    expect(panel(instance, 0).getAttribute("data-size")).toBe("50");
    expect(panel(instance, 1).getAttribute("style")).toContain("flex: 0 0 50%");
  });

  it("leaves the group unnamed when no label is given", () => {
    const instance = mount();
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
  });

  it("describes the separator as the ARIA window splitter it is", () => {
    const instance = mount();
    const element = separator(instance, 0);
    expect(element.getAttribute("role")).toBe("separator");
    // Panels side by side are divided by a vertical separator.
    expect(element.getAttribute("aria-orientation")).toBe("vertical");
    expect(element.getAttribute("aria-valuenow")).toBe("50");
    expect(element.getAttribute("aria-valuemin")).toBe("0");
    expect(element.getAttribute("aria-valuemax")).toBe("100");
    expect(element.getAttribute("data-index")).toBe("0");
    expect(element.getAttribute("tabindex")).toBe("0");
  });

  it("turns the axes with the direction", () => {
    const instance = mount({ direction: "vertical" });
    expect(instance.element.getAttribute("data-direction")).toBe("vertical");
    expect(separator(instance, 0).getAttribute("aria-orientation")).toBe("horizontal");
    expect(separator(instance, 0).getAttribute("style")).toContain("row-resize");
  });

  it("renders the children into their panels by index", () => {
    const instance = mount({ children: ["Left panel", "Right panel"] });
    expect(panel(instance, 0).textContent).toBe("Left panel");
    expect(panel(instance, 1).textContent).toBe("Right panel");
  });

  it("normalises defaultSize values into a 100 total", () => {
    const instance = mount({ panels: [{ id: "a", defaultSize: 1 }, { id: "b", defaultSize: 3 }] });
    expect(instance.api.sizes()).toEqual([25, 75]);
    expect(panel(instance, 1).getAttribute("data-size")).toBe("75");
  });
});

describe("resizable keyboard", () => {
  it("moves the adjacent pair by ten percent and reports the new sizes", () => {
    const reports: number[][] = [];
    const instance = mount({ onResize: (sizes) => reports.push(sizes) });
    press(instance, 0, "ArrowRight");
    expect(instance.api.sizes()).toEqual([60, 40]);
    expect(reports).toEqual([[60, 40]]);
    expect(separator(instance, 0).getAttribute("aria-valuenow")).toBe("60");
    expect(panel(instance, 0).getAttribute("data-size")).toBe("60");
  });

  it("takes a one percent step with Shift", () => {
    const instance = mount();
    press(instance, 0, "ArrowRight", { shiftKey: true });
    expect(instance.api.sizes()).toEqual([51, 49]);
    press(instance, 0, "ArrowLeft", { shiftKey: true });
    expect(instance.api.sizes()).toEqual([50, 50]);
  });

  it("moves the pair the other way with the opposite arrow", () => {
    const instance = mount();
    press(instance, 0, "ArrowLeft");
    expect(instance.api.sizes()).toEqual([40, 60]);
  });

  it("jumps to the panel's limits with Home and End", () => {
    const instance = mount({
      panels: [
        { id: "a", defaultSize: 50, min: 20, max: 70 },
        { id: "b", defaultSize: 50 },
      ],
    });
    press(instance, 0, "End");
    expect(instance.api.sizes()).toEqual([70, 30]);
    press(instance, 0, "Home");
    expect(instance.api.sizes()).toEqual([20, 80]);
    expect(separator(instance, 0).getAttribute("aria-valuemin")).toBe("20");
    expect(separator(instance, 0).getAttribute("aria-valuemax")).toBe("70");
  });

  it("stops at a limit and reports nothing further", () => {
    const reports: number[][] = [];
    const instance = mount({
      onResize: (sizes) => reports.push(sizes),
      panels: [
        { id: "a", defaultSize: 50, min: 20, max: 70 },
        { id: "b", defaultSize: 50 },
      ],
    });
    press(instance, 0, "ArrowLeft");
    press(instance, 0, "ArrowLeft");
    press(instance, 0, "ArrowLeft");
    expect(instance.api.sizes()).toEqual([20, 80]);
    expect(reports).toHaveLength(3);
    press(instance, 0, "ArrowLeft");
    expect(instance.api.sizes()).toEqual([20, 80]);
    // A move clamped to where the pair already is is not a change.
    expect(reports).toHaveLength(3);
  });

  it("ignores the arrows across the layout's axis", () => {
    const instance = mount();
    press(instance, 0, "ArrowDown");
    expect(instance.api.sizes()).toEqual([50, 50]);
  });
});

describe("resizable pointer drag", () => {
  it("resizes proportionally and reports once, when the gesture ends", () => {
    const reports: number[][] = [];
    const instance = mount({ onResize: (sizes) => reports.push(sizes) });
    layout(instance, 400);

    drag(instance, 0, 200, 240);
    // 40px of a 400px group is ten percent, applied live.
    expect(instance.api.sizes()).toEqual([60, 40]);
    expect(instance.element.getAttribute("data-state")).toBe("dragging");
    expect(panel(instance, 0).getAttribute("data-size")).toBe("60");
    // Nothing is reported mid-drag: the host hears a committed layout once.
    expect(reports).toEqual([]);

    pointer(separator(instance, 0), "pointerup", { clientX: 240, clientY: 0 });
    flush();
    expect(reports).toEqual([[60, 40]]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
  });

  it("clamps a drag at the panels' limits", () => {
    const instance = mount({
      panels: [
        { id: "a", defaultSize: 50, max: 70 },
        { id: "b", defaultSize: 50 },
      ],
    });
    layout(instance, 400);
    drag(instance, 0, 200, 4000);
    expect(instance.api.sizes()).toEqual([70, 30]);
  });

  it("reports nothing when a press never moved", () => {
    const reports: number[][] = [];
    const instance = mount({ onResize: (sizes) => reports.push(sizes) });
    layout(instance, 400);
    drag(instance, 0, 200, 200);
    pointer(separator(instance, 0), "pointerup", { clientX: 200, clientY: 0 });
    flush();
    expect(reports).toEqual([]);
    expect(instance.api.sizes()).toEqual([50, 50]);
  });

  it("drags along the vertical axis", () => {
    const instance = mount({ direction: "vertical" });
    layout(instance, 400);
    drag(instance, 0, 200, 240);
    expect(instance.api.sizes()).toEqual([60, 40]);
  });

  it("resizes only the pair around the dragged separator", () => {
    const instance = mount({
      panels: [
        { id: "a", defaultSize: 40 },
        { id: "b", defaultSize: 30 },
        { id: "c", defaultSize: 30 },
      ],
    });
    layout(instance, 400);
    expect(separatorsOf(instance)).toHaveLength(2);
    drag(instance, 1, 200, 240);
    expect(instance.api.sizes()).toEqual([40, 40, 20]);
    expect(panel(instance, 0).getAttribute("data-size")).toBe("40");
  });
});

describe("resizable limits and the 100 total", () => {
  it("redistributes a clamped seed across the panels that still have room", () => {
    const instance = mount({
      panels: [
        { id: "a", defaultSize: 60, max: 30 },
        { id: "b", defaultSize: 20 },
        { id: "c", defaultSize: 20, max: 25 },
      ],
    });
    // "a" is capped 30 points below its share; "b" has room and absorbs them.
    expect(instance.api.sizes()).toEqual([30, 50, 20]);
    expect(panel(instance, 0).getAttribute("data-size")).toBe("30");
    expect(sum(instance.api.sizes())).toBeCloseTo(100, 6);
    const rendered = panelsOf(instance).map((element) => Number(element.getAttribute("data-size")));
    expect(sum(rendered)).toBeCloseTo(100, 6);
  });

  it("keeps the host's shares when the limits cannot add up to 100", () => {
    const reports: number[][] = [];
    const instance = mount({
      panels: [
        { id: "a", defaultSize: 50, max: 40 },
        { id: "b", defaultSize: 50, max: 40 },
      ],
      onResize: (sizes) => reports.push(sizes),
    });
    // Two panels capped at 40% cannot fill the group; applying both caps would
    // leave a visible hole, so the shares stand.
    expect(instance.api.sizes()).toEqual([50, 50]);
    expect(sum(instance.api.sizes())).toBeCloseTo(100, 6);

    // And no gesture can move either of them: the pair has no reachable split.
    layout(instance, 400);
    press(instance, 0, "ArrowRight");
    press(instance, 0, "End");
    drag(instance, 0, 200, 4000);
    pointer(separator(instance, 0), "pointerup", { clientX: 4000, clientY: 0 });
    flush();
    expect(instance.api.sizes()).toEqual([50, 50]);
    expect(reports).toEqual([]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
  });

  it("reports a sum of 100 for a gesture that clamps at a limit", () => {
    const reports: number[][] = [];
    const instance = mount({
      panels: [
        { id: "a", defaultSize: 50, max: 70 },
        { id: "b", defaultSize: 50 },
      ],
      onResize: (sizes) => reports.push(sizes),
    });
    layout(instance, 400);
    drag(instance, 0, 200, 4000);
    pointer(separator(instance, 0), "pointerup", { clientX: 4000, clientY: 0 });
    flush();
    expect(reports).toHaveLength(1);
    expect(sum(reports[0] ?? [])).toBeCloseTo(100, 6);
    expect(instance.api.sizes()).toEqual([70, 30]);
  });
});

describe("resizable separator ARIA range", () => {
  it("reports the interval the pair can reach, not one panel's range", () => {
    const instance = mount({
      panels: [
        { id: "a", defaultSize: 20, min: 10, max: 70 },
        { id: "b", defaultSize: 80, min: 60 },
      ],
    });
    // "b" needs 60, so "a" can never pass 40 even though its own max is 70.
    expect(instance.api.sizes()).toEqual([20, 80]);
    const element = separator(instance, 0);
    expect(element.getAttribute("aria-valuenow")).toBe("20");
    expect(element.getAttribute("aria-valuemin")).toBe("10");
    expect(element.getAttribute("aria-valuemax")).toBe("40");
  });

  it("stops at the reachable edge rather than the panel's own max", () => {
    const reports: number[][] = [];
    const instance = mount({
      panels: [
        { id: "a", defaultSize: 20, min: 10, max: 70 },
        { id: "b", defaultSize: 80, min: 60 },
      ],
      onResize: (sizes) => reports.push(sizes),
    });
    press(instance, 0, "End");
    expect(instance.api.sizes()).toEqual([40, 60]);
    expect(reports).toHaveLength(1);
    // Already at the reachable edge, so a second press reports nothing.
    press(instance, 0, "End");
    expect(reports).toHaveLength(1);
    press(instance, 0, "Home");
    expect(instance.api.sizes()).toEqual([10, 90]);
  });

  it("collapses the range onto the current value when nothing is reachable", () => {
    const instance = mount({
      panels: [
        { id: "a", defaultSize: 50, max: 40 },
        { id: "b", defaultSize: 50, max: 40 },
      ],
    });
    const element = separator(instance, 0);
    expect(element.getAttribute("aria-valuenow")).toBe("50");
    // A range whose min and max cannot hold the value would be invalid ARIA.
    expect(element.getAttribute("aria-valuemin")).toBe("50");
    expect(element.getAttribute("aria-valuemax")).toBe("50");
  });
});

describe("resizable props and api", () => {
  it("re-seeds the sizes when the panel list is replaced", () => {
    const instance = mount();
    instance.update({
      panels: [
        { id: "a", defaultSize: 30 },
        { id: "b", defaultSize: 70 },
      ],
    });
    flush();
    expect(instance.api.sizes()).toEqual([30, 70]);
    expect(panel(instance, 0).getAttribute("data-id")).toBe("a");
    expect(panel(instance, 1).getAttribute("data-size")).toBe("70");
  });

  it("keeps the total at 100 through a series of moves", () => {
    const instance = mount();
    press(instance, 0, "ArrowRight");
    press(instance, 0, "End");
    press(instance, 0, "ArrowLeft", { shiftKey: true });
    const sizes = instance.api.sizes();
    expect(sizes.reduce((sum, value) => sum + value, 0)).toBeCloseTo(100, 6);
  });

  it("hands onResize a fresh array the caller may keep", () => {
    let received: number[] = [];
    const instance = mount({ onResize: (sizes) => (received = sizes) });
    press(instance, 0, "ArrowRight");
    received.push(999);
    expect(instance.api.sizes()).toEqual([60, 40]);
  });

  it("refuses every move while disabled", () => {
    const reports: number[][] = [];
    const instance = mount({ disabled: true, onResize: (sizes) => reports.push(sizes) });
    layout(instance, 400);
    expect(instance.element.getAttribute("data-disabled")).toBe("");
    expect(separator(instance, 0).hasAttribute("tabindex")).toBe(false);
    expect(separator(instance, 0).getAttribute("aria-valuenow")).toBe("50");

    press(instance, 0, "ArrowRight");
    drag(instance, 0, 200, 240);
    pointer(separator(instance, 0), "pointerup", { clientX: 240, clientY: 0 });
    flush();
    expect(instance.api.sizes()).toEqual([50, 50]);
    expect(reports).toEqual([]);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
  });
});


