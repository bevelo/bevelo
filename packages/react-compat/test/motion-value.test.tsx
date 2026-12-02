import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { animate, motion, useMotionValue, useSpring, useTransform } from "../src/motion";
import type { MotionValueFacade } from "../src/motion";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function createFacadeForTest(initial: number): MotionValueFacade<number> {
  let holder: MotionValueFacade<number> | undefined;
  function Harness(): React.ReactElement {
    holder = useMotionValue(initial);
    return createElement("div");
  }
  mount(createElement(Harness));
  if (holder === undefined) throw new Error("MotionValue was not created");
  return holder;
}

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

describe("motion value facade", () => {
  it("subscribes to the named change event", () => {
    const value = createFacadeForTest(0);
    const seen: number[] = [];
    const stop = value.on("change", (next) => seen.push(next));
    value.set(3);
    stop();
    expect(seen).toEqual([3]);
  });

  it("updates a MotionValue rendered as a text child", () => {
    let value: MotionValueFacade<number> | undefined;
    function Harness(): React.ReactElement {
      value = useMotionValue(0);
      return createElement(motion.h1, { children: value });
    }
    const host = mount(createElement(Harness));
    expect(host.textContent).toBe("0");
    act(() => { value!.set(42); });
    expect(host.textContent).toBe("42");
  });

  it("animates a MotionValue imperatively", async () => {
    let value: MotionValueFacade<number> | undefined;
    function Harness(): React.ReactElement {
      value = useMotionValue(0);
      return createElement("div");
    }
    mount(createElement(Harness));
    await animate(value!, 50, { duration: 0.02 }).finished;
    expect(value!.get()).toBe(50);
  });

  it("supports primitive and percentage springs", async () => {
    let primitive: MotionValueFacade<number> | undefined;
    let source: MotionValueFacade<number> | undefined;
    let percentage: MotionValueFacade<string> | undefined;
    function Harness(): React.ReactElement {
      primitive = useSpring(20);
      source = useMotionValue(0);
      percentage = useSpring(useTransform(source, (value) => value + "%"));
      return createElement("div");
    }
    mount(createElement(Harness));
    expect(primitive!.get()).toBe(20);
    act(() => { source!.set(40); });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(percentage!.get()).toMatch(/%$/);
    expect(Number.parseFloat(percentage!.get())).toBeGreaterThan(0);
  });
  it("animates to a target over time instead of jumping", async () => {
    let value: MotionValueFacade<number> | undefined;
    function Harness(): React.ReactElement {
      value = useMotionValue(0);
      return createElement("div");
    }
    mount(createElement(Harness));
    const seen: number[] = [];
    const stop = value!.on((v) => seen.push(v));
    await new Promise<void>((resolve) => value!.animate(100, { duration: 0.05 }).then(() => resolve()));
    stop();
    // Travel produced intermediate frames, not one jump to 100.
    expect(seen.length).toBeGreaterThan(1);
    expect(value!.get()).toBe(100);
  });

  it("useTransform follows a source value", () => {
    let source: MotionValueFacade<number> | undefined;
    let doubled: MotionValueFacade<number> | undefined;
    function Harness(): React.ReactElement {
      source = useMotionValue(2);
      doubled = useTransform(source, (v) => v * 2);
      return createElement("div");
    }
    mount(createElement(Harness));
    act(() => { source!.set(5); });
    expect(doubled!.get()).toBe(10);
  });

  it("stop leaves the value where it was", async () => {
    let value: MotionValueFacade<number> | undefined;
    function Harness(): React.ReactElement {
      value = useMotionValue(0);
      return createElement("div");
    }
    mount(createElement(Harness));
    const playback = value!.animate(1000, { duration: 0.5 });
    playback.stop();
    // Stopped at once, so nothing travelled.
    expect(value!.get()).toBe(0);
  });
});
