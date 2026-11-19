import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createMove } from "../src/interactions";

afterEach(() => {
  document.body.innerHTML = "";
});

function box(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

function pointer(target: Element | Document, type: string, init: PointerEventInit = {}): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX: 0,
    clientY: 0,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

describe("createMove", () => {
  it("writes --move-dx/--move-dy while dragging and commits the total on release", () => {
    const commits: Array<{ x: number; y: number }> = [];
    const moves: Array<{ x: number; y: number }> = [];
    const el = box();
    const move = createMove({
      move: (d) => moves.push(d),
      commit: (d) => commits.push(d),
    });
    move.bind(el);

    pointer(el, "pointerdown", { clientX: 10, clientY: 10 });
    expect(move.dragging()).toBe(true);
    expect(move.delta()).toEqual({ x: 0, y: 0 });

    pointer(document, "pointermove", { clientX: 25, clientY: 40 });
    expect(move.delta()).toEqual({ x: 15, y: 30 });
    expect(el.style.getPropertyValue("--move-dx")).toBe("15px");
    expect(el.style.getPropertyValue("--move-dy")).toBe("30px");

    pointer(document, "pointermove", { clientX: 30, clientY: 45 });
    pointer(document, "pointerup", { clientX: 30, clientY: 45 });
    expect(commits).toEqual([{ x: 20, y: 35 }]);
    expect(move.dragging()).toBe(false);
    expect(move.delta()).toEqual({ x: 0, y: 0 });
    // The draft vars are restored: the element carries no residue.
    expect(el.style.getPropertyValue("--move-dx")).toBe("");
    expect(el.style.getPropertyValue("--move-dy")).toBe("");
  });

  it("cancel commits nothing and restores prior custom property values", () => {
    const commits: unknown[] = [];
    const el = box();
    el.style.setProperty("--move-dx", "3px");
    const move = createMove({ commit: (d) => commits.push(d) });
    move.bind(el);

    pointer(el, "pointerdown", { clientX: 0, clientY: 0 });
    pointer(document, "pointermove", { clientX: 8, clientY: 8 });
    pointer(document, "pointercancel");
    expect(commits).toHaveLength(0);
    expect(el.style.getPropertyValue("--move-dx")).toBe("3px");
    move.dispose();
  });

  it("honours axis constraints read per move", () => {
    let axis: "x" | "y" | undefined;
    const el = box();
    const move = createMove({ constraints: () => (axis === undefined ? {} : { axis }) });
    move.bind(el);

    pointer(el, "pointerdown", { clientX: 0, clientY: 0 });
    axis = "x";
    pointer(document, "pointermove", { clientX: 10, clientY: 50 });
    expect(move.delta()).toEqual({ x: 10, y: 0 });
    pointer(document, "pointerup");
    move.dispose();
  });

  it("targets() spreads the draft across a multi-selection", () => {
    const a = box();
    const b = box();
    const move = createMove();
    move.bind(a, { targets: () => [a, b] });

    pointer(a, "pointerdown", { clientX: 0, clientY: 0 });
    pointer(document, "pointermove", { clientX: 4, clientY: 6 });
    expect(a.style.getPropertyValue("--move-dx")).toBe("4px");
    expect(b.style.getPropertyValue("--move-dx")).toBe("4px");
    expect(b.style.getPropertyValue("--move-dy")).toBe("6px");
    pointer(document, "pointerup");
    move.dispose();
  });

  it("refuses disabled and non-primary presses; dispose ends a live drag", () => {
    const el = box();
    let disabled = true;
    const move = createMove({ disabled: () => disabled });
    move.bind(el);
    pointer(el, "pointerdown", { clientX: 0, clientY: 0 });
    expect(move.dragging()).toBe(false);

    disabled = false;
    pointer(el, "pointerdown", { clientX: 0, clientY: 0, isPrimary: false });
    expect(move.dragging()).toBe(false);

    pointer(el, "pointerdown", { clientX: 0, clientY: 0 });
    expect(move.dragging()).toBe(true);
    move.dispose();
    expect(move.dragging()).toBe(false);
    expect(el.style.getPropertyValue("--move-dx")).toBe("");
  });
});
