import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { useMotionValue, useTransform } from "../src/compat";
import type { MotionValueFacade } from "../src/compat";

let root: Root | undefined;
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.innerHTML = ""; });

function mount(node: React.ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}

describe("motion value facade", () => {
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
