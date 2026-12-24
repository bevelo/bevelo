import { afterEach, describe, expect, it } from "vite-plus/test";
import { createColumnResize } from "../src/column-resize";
import type { ColumnResizeOptions } from "../src/column-resize";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.innerHTML = "";
});

function setup(options: Partial<ColumnResizeOptions> = {}, dir = "ltr") {
  const surface = document.createElement("div");
  const column = document.createElement("div");
  const handle = document.createElement("span");
  surface.dir = dir;
  surface.append(column);
  column.append(handle);
  document.body.append(surface);
  const input: number[] = [];
  const commit: number[] = [];
  const session = createColumnResize({
    width: 200,
    min: 44,
    max: 400,
    surface: () => surface,
    onInput: (width) => input.push(width),
    onCommit: (width) => commit.push(width),
    ...options,
  });
  const detach = session.attach({ handle, column });
  cleanups.push(() => {
    detach();
    session.dispose();
  });
  return { surface, column, handle, session, input, commit };
}

function key(el: HTMLElement, type: "keydown" | "keyup", keyName: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent(type, { key: keyName, bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(event);
  return event;
}

function rect(el: HTMLElement, value: { x: number; y: number; width: number; height: number }): void {
  el.getBoundingClientRect = () =>
    ({
      ...value,
      left: value.x,
      top: value.y,
      right: value.x + value.width,
      bottom: value.y + value.height,
      toJSON: () => ({}),
    }) as DOMRect;
}

function pointer(target: EventTarget, type: string, x: number, init: PointerEventInit = {}): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      buttons: type === "pointermove" ? 1 : 0,
      pointerId: 1,
      pointerType: "mouse",
      isPrimary: true,
      clientX: x,
      clientY: 10,
      ...init,
      ...(type === "pointerdown" && init.button === undefined ? { button: 0 } : {}),
    }),
  );
}

describe("createColumnResize", () => {
  it("writes the separator range and steps it with arrow keys", () => {
    const { handle, input, commit } = setup();

    expect(handle.getAttribute("role")).toBe("separator");
    expect(handle.getAttribute("aria-orientation")).toBe("vertical");
    expect(handle.getAttribute("aria-valuemin")).toBe("44");
    expect(handle.getAttribute("aria-valuemax")).toBe("400");
    expect(handle.getAttribute("aria-valuenow")).toBe("200");

    const down = key(handle, "keydown", "ArrowRight");
    expect(down.defaultPrevented).toBe(true);
    expect(input).toEqual([210]);
    expect(handle.getAttribute("aria-valuenow")).toBe("210");
    expect(commit).toEqual([]);

    key(handle, "keyup", "ArrowRight");
    expect(commit).toEqual([210]);
    expect(handle.getAttribute("data-active")).toBeNull();
  });

  it("does not end a keyboard gesture when Shift is released first", () => {
    const { handle, input, commit } = setup();

    key(handle, "keydown", "Shift", { shiftKey: true });
    key(handle, "keydown", "ArrowRight", { shiftKey: true });
    key(handle, "keyup", "Shift");
    expect(commit).toEqual([]);
    key(handle, "keydown", "ArrowRight");
    key(handle, "keyup", "ArrowRight");

    expect(input).toEqual([250, 260]);
    expect(commit).toEqual([260]);
  });

  it("uses the large step and clamps at the maximum", () => {
    const { handle, input, commit } = setup({ width: 380 });

    key(handle, "keydown", "ArrowRight", { shiftKey: true });
    expect(input).toEqual([400]);
    key(handle, "keydown", "ArrowRight", { shiftKey: true });
    expect(input).toEqual([400]);
    key(handle, "keyup", "ArrowRight");
    expect(commit).toEqual([400]);
  });

  it("inverts horizontal keys at the inline end in rtl", () => {
    const { handle, input } = setup({}, "rtl");

    key(handle, "keydown", "ArrowLeft");
    expect(input).toEqual([210]);
    key(handle, "keyup", "ArrowLeft");
    key(handle, "keydown", "ArrowRight");
    expect(input).toEqual([210, 200]);
  });

  it("commits a pointer drag once and removes its preview", () => {
    const { surface, column, handle, input, commit } = setup();
    rect(surface, { x: 0, y: 0, width: 600, height: 200 });
    rect(column, { x: 100, y: 0, width: 200, height: 32 });
    rect(handle, { x: 292, y: 0, width: 10, height: 32 });

    pointer(handle, "pointerdown", 295);
    expect(document.querySelector("[data-column-resize-preview]")).not.toBeNull();
    pointer(document, "pointermove", 355);
    expect(input).toEqual([260]);
    expect(handle.getAttribute("aria-valuenow")).toBe("260");
    expect(commit).toEqual([]);
    expect(document.querySelector("[data-column-resize-preview]")?.getAttribute("style")).toContain("translate3d(360px");

    pointer(document, "pointerup", 355, { button: 0 });
    expect(commit).toEqual([260]);
    expect(document.querySelector("[data-column-resize-preview]")).toBeNull();
    expect(surface.hasAttribute("data-column-resizing")).toBe(false);
    expect(column.hasAttribute("data-column-resizing")).toBe(false);
  });

  it("restores the start width when Escape cancels a drag", () => {
    const { column, handle, input, commit } = setup();
    rect(column, { x: 100, y: 0, width: 200, height: 32 });
    rect(handle, { x: 292, y: 0, width: 10, height: 32 });

    pointer(handle, "pointerdown", 295);
    pointer(document, "pointermove", 355);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));

    expect(input).toEqual([260, 200]);
    expect(commit).toEqual([]);
    expect(handle.getAttribute("aria-valuenow")).toBe("200");
    expect(document.querySelector("[data-column-resize-preview]")).toBeNull();
  });

  it("clamps the preview to the width limit instead of following past it", () => {
    const { column, handle, input } = setup({ max: 240 });
    rect(column, { x: 100, y: 0, width: 200, height: 32 });
    rect(handle, { x: 292, y: 0, width: 10, height: 32 });

    pointer(handle, "pointerdown", 295);
    pointer(document, "pointermove", 395);

    expect(input).toEqual([240]);
    expect(document.querySelector("[data-column-resize-preview]")?.getAttribute("style")).toContain("translate3d(340px");
    pointer(document, "pointerup", 395, { button: 0 });
  });

  it("disables input and removes the separator from the tab path", () => {
    const { handle, input, session } = setup();
    session.update({ width: 200, min: 44, max: 400, disabled: true });

    expect(handle.tabIndex).toBe(-1);
    key(handle, "keydown", "ArrowRight");
    expect(input).toEqual([]);
  });
});
