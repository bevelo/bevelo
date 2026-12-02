import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { motion } from "../src/compat";
import type { PanGestureInfo } from "@bevelo/motion";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

function define(target: object, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, configurable: true });
}

function pointerEvent(
  type: string,
  init: {
    readonly clientX?: number;
    readonly clientY?: number;
    readonly timeStamp?: number;
    readonly pointerType?: string;
    readonly isPrimary?: boolean;
    readonly pointerId?: number;
    readonly button?: number;
  } = {},
): PointerEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: init.button ?? 0,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  define(event, "pointerId", init.pointerId ?? 1);
  define(event, "isPrimary", init.isPrimary ?? true);
  define(event, "pointerType", init.pointerType ?? "mouse");
  define(event, "timeStamp", init.timeStamp ?? 1000);
  return event as unknown as PointerEvent;
}

function press(el: Element, at = { x: 10, y: 10 }): void {
  act(() => {
    el.dispatchEvent(pointerEvent("pointerdown", { clientX: at.x, clientY: at.y }));
  });
}

function release(target: Element | Document, at = { x: 10, y: 10 }): void {
  act(() => {
    target.dispatchEvent(pointerEvent("pointerup", { clientX: at.x, clientY: at.y }));
  });
}

describe("gesture events", () => {
  it("onTap fires on a press released inside the element", () => {
    const taps: number[] = [];
    const starts: number[] = [];
    const host = mount(
      createElement(motion.button, {
        onTapStart: () => starts.push(1),
        onTap: () => taps.push(1),
      }),
    );
    const el = host.firstElementChild as HTMLElement;
    press(el);
    release(el);
    expect(starts).toHaveLength(1);
    expect(taps).toHaveLength(1);
  });

  it("onTap does not fire when the press is cancelled", () => {
    const taps: number[] = [];
    const cancels: number[] = [];
    const host = mount(
      createElement(motion.button, {
        onTap: () => taps.push(1),
        onTapCancel: () => cancels.push(1),
      }),
    );
    const el = host.firstElementChild as HTMLElement;
    press(el);
    act(() => {
      document.dispatchEvent(pointerEvent("pointercancel", { clientX: 10, clientY: 10 }));
    });
    expect(taps).toHaveLength(0);
    expect(cancels).toHaveLength(1);
  });

  it("a release outside the element is not a tap", () => {
    const taps: number[] = [];
    const host = mount(createElement(motion.button, { onTap: () => taps.push(1) }));
    const el = host.firstElementChild as HTMLElement;
    press(el);
    release(document.body, { x: 500, y: 500 });
    expect(taps).toHaveLength(0);
  });

  it("globalTapTarget makes an outside release a tap", () => {
    const taps: number[] = [];
    const host = mount(
      createElement(motion.button, { onTap: () => taps.push(1), globalTapTarget: true }),
    );
    const el = host.firstElementChild as HTMLElement;
    press(el);
    release(document.body, { x: 500, y: 500 });
    expect(taps).toHaveLength(1);
  });

  it("movement past the threshold turns the press into a pan, not a tap", () => {
    const pans: PanGestureInfo[] = [];
    const starts: number[] = [];
    const ends: number[] = [];
    const taps: number[] = [];
    const cancels: number[] = [];
    const host = mount(
      createElement(motion.div, {
        onPanStart: (_e: Event, info: PanGestureInfo) => { pans.push(info); starts.push(1); },
        onPan: (_e: Event, info: PanGestureInfo) => { pans.push(info); },
        onPanEnd: () => ends.push(1),
        onTap: () => taps.push(1),
        onTapCancel: () => cancels.push(1),
      }),
    );
    const el = host.firstElementChild as HTMLElement;
    press(el, { x: 10, y: 10 });
    act(() => {
      document.dispatchEvent(
        pointerEvent("pointermove", { clientX: 30, clientY: 10, timeStamp: 1100 }),
      );
    });
    act(() => {
      document.dispatchEvent(
        pointerEvent("pointermove", { clientX: 50, clientY: 10, timeStamp: 1200 }),
      );
    });
    release(el, { x: 50, y: 10 });
    expect(starts).toHaveLength(1);
    expect(pans.length).toBeGreaterThanOrEqual(2);
    expect(ends).toHaveLength(1);
    // The last pan's offset is travel from pointerdown; delta is since pan start.
    const last = pans[pans.length - 1]!;
    expect(last.offset.x).toBe(40);
    expect(last.delta.x).toBe(20);
    expect(taps).toHaveLength(0);
    expect(cancels).toHaveLength(1);
  });

  it("onHoverStart/onHoverEnd fire on pointer enter and leave", () => {
    const starts: number[] = [];
    const ends: number[] = [];
    const host = mount(
      createElement(motion.div, {
        onHoverStart: () => starts.push(1),
        onHoverEnd: () => ends.push(1),
      }),
    );
    const el = host.firstElementChild as HTMLElement;
    act(() => {
      el.dispatchEvent(pointerEvent("pointerenter", { clientX: 5, clientY: 5 }));
    });
    act(() => {
      el.dispatchEvent(pointerEvent("pointerleave", { clientX: 5, clientY: 5 }));
    });
    expect(starts).toHaveLength(1);
    expect(ends).toHaveLength(1);
  });

  it("onPanSessionStart fires when the press begins", () => {
    const sessions: number[] = [];
    const host = mount(createElement(motion.div, { onPanSessionStart: () => sessions.push(1) }));
    const el = host.firstElementChild as HTMLElement;
    press(el);
    release(el);
    expect(sessions).toHaveLength(1);
  });

  it("a scroll during a press cancels the tap", () => {
    const taps: number[] = [];
    const cancels: number[] = [];
    const host = mount(
      createElement(motion.button, {
        onTap: () => taps.push(1),
        onTapCancel: () => cancels.push(1),
      }),
    );
    const el = host.firstElementChild as HTMLElement;
    press(el);
    act(() => {
      document.dispatchEvent(new Event("scroll"));
    });
    release(el);
    expect(taps).toHaveLength(0);
    expect(cancels).toHaveLength(1);
  });

  it("whileHover accepts a variant name and animates to it", () => {
    const host = mount(
      createElement(motion.div, {
        initial: { scale: 1 },
        whileHover: "raised",
        variants: { raised: { scale: 1.5 } },
        transition: { type: "tween", duration: 0.05 },
      }),
    );
    const el = host.firstElementChild as HTMLElement;
    act(() => {
      el.dispatchEvent(pointerEvent("pointerenter", { clientX: 5, clientY: 5 }));
    });
    // The hover state re-segments the track; after enough frames the scale lands.
    expect(el.style.transform).toContain("scale(");
  });
});
